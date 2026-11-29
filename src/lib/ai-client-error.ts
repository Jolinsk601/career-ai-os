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

export interface AiErrorGuidance {
  message: string;
  /** 是否建议用户去模型设置页处理（填 Key / 换模型 / 看额度）。 */
  needsModelSettings: boolean;
  /** 是否需要先登录（例如游客上传附件）。 */
  needsLogin?: boolean;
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
        message:
          "当前模型没有可用的 API Key，无法进行 AI 调用。请到模型设置填写你的 Key，或改用 DeepSeek 平台额度。",
        needsModelSettings: true,
      };
    case "DAILY_LIMIT_REACHED":
      return {
        message:
          "今天的平台 AI 调用额度已用完。可以明天再试，或到模型设置填写你自己的 API Key 继续。",
        needsModelSettings: true,
      };
    case "TOKEN_BUDGET_EXCEEDED":
      return {
        message:
          "今天的平台 AI 用量额度已用完。可以明天再试，或到模型设置填写你自己的 API Key 继续。",
        needsModelSettings: true,
      };
    case "AI_USER_KEY_RATE_LIMITED":
      return {
        message: `你自己的 API Key 调用太频繁，请稍后再试${retryHint}。`,
        needsModelSettings: false,
      };
    case "KEY_STORAGE_UNAVAILABLE":
      return {
        message:
          "已保存的 API Key 暂时无法解密，请到模型设置重新填写，或改用 DeepSeek 平台额度。",
        needsModelSettings: true,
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
