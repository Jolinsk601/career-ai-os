export interface NetworkRetryOptions {
  maxRetries: number;
  baseDelayMs: number;
  operationName: string;
  sleep?: (delayMs: number) => Promise<void>;
}

function getErrorCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return null;
  }
  return typeof error.code === "string" ? error.code : null;
}

/** 仅识别 fetch 的超时和底层网络异常，不包含 HTTP/业务错误。 */
export function isRetryableNetworkError(error: unknown): boolean {
  if (error instanceof DOMException) {
    return error.name === "AbortError" || error.name === "TimeoutError";
  }
  if (error instanceof TypeError) return true;

  const code = getErrorCode(error);
  return (
    code === "ABORT_ERR" ||
    code === "ECONNRESET" ||
    code === "ECONNREFUSED" ||
    code === "ENETUNREACH" ||
    code === "ETIMEDOUT" ||
    code === "UND_ERR_CONNECT_TIMEOUT" ||
    code === "UND_ERR_SOCKET"
  );
}

function defaultSleep(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

export async function withNetworkRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: NetworkRetryOptions,
): Promise<T> {
  const sleep = options.sleep ?? defaultSleep;

  for (let attempt = 0; attempt <= options.maxRetries; attempt += 1) {
    try {
      return await operation(attempt + 1);
    } catch (error) {
      const shouldRetry =
        isRetryableNetworkError(error) && attempt < options.maxRetries;
      if (!shouldRetry) throw error;

      const retryNumber = attempt + 1;
      const delayMs = options.baseDelayMs * 2 ** attempt;
      console.warn(
        `[${options.operationName}] 网络请求失败，重试第 ${retryNumber}/${options.maxRetries} 次，${delayMs}ms 后重试。`,
      );
      await sleep(delayMs);
    }
  }

  throw new Error(`${options.operationName} 重试流程异常结束。`);
}
