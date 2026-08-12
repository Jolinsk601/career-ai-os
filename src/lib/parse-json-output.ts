/**
 * 解析模型返回的 JSON，并兼容模型偶发附带 Markdown code fence 的情况。
 * 领域字段校验由调用方负责。
 */
export function parseJsonOutput(content: string): unknown {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error("AI 返回了空内容。");
  }

  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const normalized = fencedMatch?.[1]?.trim() ?? trimmed;

  try {
    return JSON.parse(normalized) as unknown;
  } catch {
    const objectStart = normalized.indexOf("{");
    const arrayStart = normalized.indexOf("[");
    const starts = [objectStart, arrayStart].filter((index) => index >= 0);
    const start = starts.length > 0 ? Math.min(...starts) : -1;

    if (start < 0) {
      throw new Error("AI 输出不是有效 JSON。");
    }

    const closingToken = normalized[start] === "{" ? "}" : "]";
    const end = normalized.lastIndexOf(closingToken);
    if (end <= start) {
      throw new Error("AI 输出不是完整 JSON。");
    }

    try {
      return JSON.parse(normalized.slice(start, end + 1)) as unknown;
    } catch {
      throw new Error("AI 输出不是有效 JSON。");
    }
  }
}
