/**
 * AI 输出不可用（截断 / 解析失败 / 结构不合契约）。
 *
 * 这类错误必须让调用方「可重试」地失败，**不能**降级成兜底结果——
 * 兜底结果看起来像真实评审，会让用户以为 AI 看过了（BUG-REAL-01）。
 */
export class AIOutputInvalidError extends Error {
  constructor(
    message: string,
    public readonly reason: "truncated" | "unparseable" | "invalid_structure",
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "AIOutputInvalidError";
  }

  get retryable(): boolean {
    return true;
  }
}
