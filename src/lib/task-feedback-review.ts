import type { GenerateJsonRequest } from "@/providers/ai-provider";
import { AIOutputInvalidError } from "@/services/ai-errors";
import {
  parseTaskFeedbackOutput,
  TASK_FEEDBACK_OUTPUT_SPEC,
  type TaskFeedbackParseResult,
} from "@/lib/task-feedback-output";

/**
 * 任务评审的服务端重试与校验。
 *
 * 目的：真实模型的结构化输出偶尔缺字段或超长，用户不该为此手动重交。
 * - 最多 3 次尝试（1 次正常 + 2 次带纠正提示的重试），对用户透明；
 * - 重试发生在一次 AI Gateway 调用内部，平台额度只计 1 次，token 用量累计；
 * - 全部失败仍抛 AIOutputInvalidError（路由 → 502 retryable），不写完成状态。
 */
export const MAX_TASK_FEEDBACK_ATTEMPTS = 3;

export type TaskFeedbackJsonGenerator = (
  request: GenerateJsonRequest,
) => Promise<unknown>;

export interface InvalidOutputLog {
  attempt: number;
  reason: string;
  message: string;
  rawLength: number;
  /** 脱敏后的前 200 字，便于定位字段问题。 */
  preview: string;
}

export interface TaskFeedbackReviewOptions {
  taskTitle: string;
  systemPrompt: string;
  userPrompt: string;
  generate: TaskFeedbackJsonGenerator;
  temperature?: number;
  maxTokens?: number;
  onInvalidOutput?: (info: InvalidOutputLog) => void;
  onRepaired?: (repairs: string[]) => void;
}

/** 去掉可能的密钥、邮箱、手机号与换行，截断到 200 字。 */
export function sanitizeOutputPreview(value: unknown, maxChars = 200): string {
  let text: string;
  try {
    text = typeof value === "string" ? value : JSON.stringify(value);
  } catch {
    text = String(value);
  }
  if (!text) return "";
  return text
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, "[redacted-key]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/\b1[3-9]\d{9}\b/g, "[phone]")
    .replace(/\s+/g, " ")
    .slice(0, maxChars);
}

function isRawOutputCause(
  value: unknown,
): value is { field: string; rawOutput: unknown } {
  return (
    typeof value === "object" &&
    value !== null &&
    "rawOutput" in value &&
    "field" in value
  );
}

function rawLengthOf(value: unknown): number {
  if (value === null || value === undefined) return 0;
  try {
    return typeof value === "string" ? value.length : JSON.stringify(value).length;
  } catch {
    return 0;
  }
}

function correctedUserPrompt(
  basePrompt: string,
  failure: AIOutputInvalidError,
  attempt: number,
): string {
  return [
    basePrompt,
    "",
    `【格式纠正 · 第 ${attempt} 次】上一次输出未通过校验：${failure.message}`,
    "请重新输出完整 JSON 对象，必须包含 completionEvaluation（字符串）与 completionAssessment（英文枚举），不要嵌套包装，不要输出解释文字。",
    "字段与类型示例：",
    TASK_FEEDBACK_OUTPUT_SPEC,
  ].join("\n");
}

export async function runTaskFeedbackReview({
  taskTitle,
  systemPrompt,
  userPrompt,
  generate,
  temperature = 0.15,
  maxTokens = 4_000,
  onInvalidOutput,
  onRepaired,
}: TaskFeedbackReviewOptions): Promise<TaskFeedbackParseResult> {
  let lastError: AIOutputInvalidError | null = null;

  for (let attempt = 1; attempt <= MAX_TASK_FEEDBACK_ATTEMPTS; attempt += 1) {
    try {
      const output = await generate({
        systemPrompt,
        userPrompt:
          attempt === 1 || !lastError
            ? userPrompt
            : correctedUserPrompt(userPrompt, lastError, attempt),
        temperature,
        maxTokens,
      });
      const result = parseTaskFeedbackOutput(output, taskTitle);
      if (result.repairs.length > 0) onRepaired?.(result.repairs);
      return result;
    } catch (error) {
      if (!(error instanceof AIOutputInvalidError)) throw error;
      lastError = error;
      const rawOutput = isRawOutputCause(error.cause)
        ? error.cause.rawOutput
        : null;
      onInvalidOutput?.({
        attempt,
        reason: error.reason,
        message: error.message,
        rawLength: rawLengthOf(rawOutput),
        preview: sanitizeOutputPreview(rawOutput ?? ""),
      });
    }
  }

  throw new AIOutputInvalidError(
    `AI 评审连续 ${MAX_TASK_FEEDBACK_ATTEMPTS} 次未通过格式校验，本次不计为评审通过，请稍后重试。`,
    lastError?.reason ?? "invalid_structure",
    lastError,
  );
}
