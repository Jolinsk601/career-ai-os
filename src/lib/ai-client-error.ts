/**
 * AI 接口错误的前端统一表示。
 *
 * 背景：以前接口失败时客户端会静默换成本地 mock，结果被当成真实 AI 评审，
 * 违背 PRD §11.4。现在只把错误交给页面，由页面明确提示并区分「兜底/失败」。
 */
export type AiClientErrorCode =
  | "PROVIDER_KEY_MISSING"
  | "DAILY_LIMIT_REACHED"
  | "TOKEN_BUDGET_EXCEEDED"
  | "AI_USER_KEY_RATE_LIMITED"
  | "KEY_STORAGE_UNAVAILABLE"
  | "LOGIN_REQUIRED"
  | "UNAUTHORIZED"
  | "UNKNOWN";

export class AiClientError extends Error {
  readonly code: AiClientErrorCode;
  readonly status: number;
  readonly retryAfterSeconds: number | null;

  constructor(
    message: string,
    options: {
      code?: AiClientErrorCode;
      status?: number;
      retryAfterSeconds?: number | null;
    } = {},
  ) {
    super(message);
    this.name = "AiClientError";
    this.code = options.code ?? "UNKNOWN";
    this.status = options.status ?? 0;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }
}

export function isAiClientError(error: unknown): error is AiClientError {
  return error instanceof AiClientError;
}

const knownCodes: readonly AiClientErrorCode[] = [
  "PROVIDER_KEY_MISSING",
  "DAILY_LIMIT_REACHED",
  "TOKEN_BUDGET_EXCEEDED",
  "AI_USER_KEY_RATE_LIMITED",
  "KEY_STORAGE_UNAVAILABLE",
  "LOGIN_REQUIRED",
  "UNAUTHORIZED",
];

/** 平台 Key 缺失时的用户可见原因。不要写成「暂时不可用」。 */
export const PLATFORM_KEY_MISSING_MESSAGE =
  "平台未配置 DeepSeek API Key，当前无法调用模型。";

export function httpStatusForAiCode(code: string): number {
  switch (code) {
    case "DAILY_LIMIT_REACHED":
    case "TOKEN_BUDGET_EXCEEDED":
    case "AI_USER_KEY_RATE_LIMITED":
    case "GUEST_IP_RATE_LIMITED":
      return 429;
    case "LOGIN_REQUIRED":
    case "UNAUTHORIZED":
      return 401;
    case "PROVIDER_KEY_MISSING":
    case "KEY_STORAGE_UNAVAILABLE":
      return 503;
    default:
      return 500;
  }
}

function toCode(value: unknown): AiClientErrorCode {
  return knownCodes.find((code) => code === value) ?? "UNKNOWN";
}

/** 读取错误响应体与服务端的 Retry-After，不把任何请求内容写进日志。 */
export async function readAiClientError(
  response: Response,
): Promise<AiClientError> {
  const payload = (await response.json().catch(() => ({}))) as {
    code?: string;
    error?: string;
    message?: string;
  };
  const retryAfter = Number(response.headers.get("Retry-After"));
  return new AiClientError(
    payload.message ?? payload.error ?? `AI 服务请求失败（${response.status}）。`,
    {
      code: toCode(payload.code ?? payload.error),
      status: response.status,
      retryAfterSeconds:
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
    },
  );
}

/** 把接口 JSON 译成用户能看懂的原因；已知错误码优先于笼统文案。 */
export function messageFromAiPayload(payload: unknown, status = 0): string {
  const record =
    typeof payload === "object" && payload !== null
      ? (payload as { code?: unknown; error?: unknown; message?: unknown })
      : {};
  const code = toCode(record.code ?? record.error);
  const rawError = typeof record.error === "string" ? record.error : "";
  const rawMessage = typeof record.message === "string" ? record.message : "";
  const message =
    rawMessage ||
    (code === "UNKNOWN" ? rawError : "") ||
    `AI 服务请求失败（${status || "未知状态"}）。`;
  return describeAiError(
    new AiClientError(message, { code, status }),
  ).message;
}

export interface AiErrorGuidance {
  message: string;
  /** 是否建议用户去模型设置页处理（填 Key / 换模型 / 看额度）。 */
  needsModelSettings: boolean;
  /** 是否需要先登录（例如游客上传附件）。 */
  needsLogin?: boolean;
}

function specificServerMessage(error: AiClientError): string | null {
  const message = error.message.trim();
  if (!message || message === error.code) return null;
  if (
    message.includes("暂时不可用") ||
    message === "请稍后再试。" ||
    message === "请稍后重试。" ||
    message === "操作失败，请稍后重试。"
  ) {
    return null;
  }
  return message;
}

/** 把错误翻译成面向用户的中文提示；不暴露内部细节。 */
export function describeAiError(error: unknown): AiErrorGuidance {
  if (!isAiClientError(error)) {
    // 不把 DOMException、解析错误等内部信息直接展示给用户。
    return { message: "操作失败，请稍后重试。", needsModelSettings: false };
  }

  const retryHint = error.retryAfterSeconds
    ? `（约 ${error.retryAfterSeconds} 秒后可重试）`
    : "";

  switch (error.code) {
    case "PROVIDER_KEY_MISSING":
      return {
        message: PLATFORM_KEY_MISSING_MESSAGE,
        needsModelSettings: false,
      };
    case "DAILY_LIMIT_REACHED":
      return {
        message:
          specificServerMessage(error) ??
          "今日免费 AI 额度（30次）已用完，将于明日 00:00 自动恢复",
        needsModelSettings: false,
      };
    case "TOKEN_BUDGET_EXCEEDED":
      return {
        message:
          specificServerMessage(error) ??
          "今天的平台 AI 用量额度已用完，将于明日 00:00 自动恢复。",
        needsModelSettings: false,
      };
    case "AI_USER_KEY_RATE_LIMITED":
      return {
        message: `你自己的 API Key 调用太频繁，请稍后再试${retryHint}。`,
        needsModelSettings: false,
      };
    case "KEY_STORAGE_UNAVAILABLE":
      return {
        message: "服务端主密钥未配置，无法读取已保存的密钥。",
        needsModelSettings: false,
      };
    case "LOGIN_REQUIRED":
      return {
        message: "登录后才能上传附件。请先登录，再回来提交任务。",
        needsModelSettings: false,
        needsLogin: true,
      };
    case "UNAUTHORIZED":
      return {
        message: "登录状态已失效，请重新登录后再试。",
        needsModelSettings: false,
      };
    default:
      return {
        message: `${error.message}${retryHint}`,
        needsModelSettings: false,
      };
  }
}
