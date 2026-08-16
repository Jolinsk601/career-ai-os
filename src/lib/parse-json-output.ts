/**
 * 解析模型返回的 JSON，并兼容模型偶发附带 Markdown code fence 的情况。
 * 领域字段校验由调用方负责。
 */
function getJsonErrorPosition(error: unknown, candidate: string): number | null {
  if (!(error instanceof SyntaxError)) return null;

  const positionMatch = error.message.match(/position\s+(\d+)/i);
  if (positionMatch) return Number(positionMatch[1]);

  const lineColumnMatch = error.message.match(
    /line\s+(\d+)\s+column\s+(\d+)/i,
  );
  if (!lineColumnMatch) return null;

  const targetLine = Number(lineColumnMatch[1]);
  const targetColumn = Number(lineColumnMatch[2]);
  const lines = candidate.split("\n");
  if (
    !Number.isInteger(targetLine) ||
    !Number.isInteger(targetColumn) ||
    targetLine < 1 ||
    targetLine > lines.length
  ) {
    return null;
  }

  return (
    lines
      .slice(0, targetLine - 1)
      .reduce((length, line) => length + line.length + 1, 0) +
    Math.max(0, targetColumn - 1)
  );
}

function logJsonParseFailure(
  stage: "normalized" | "extracted",
  error: unknown,
  content: string,
  candidate: string,
): void {
  const position = getJsonErrorPosition(error, candidate);
  console.error(
    `[parseJsonOutput] JSON.parse failed ${JSON.stringify({
      stage,
      contentLength: content.length,
      contentHead: content.slice(0, 500),
      contentTail: content.slice(-200),
      parseError: error instanceof Error ? error.message : String(error),
      position,
      positionContext:
        position === null
          ? null
          : candidate.slice(
              Math.max(0, position - 50),
              Math.min(candidate.length, position + 51),
            ),
    })}`,
  );
}

export function parseJsonOutput(content: string): unknown {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error("AI 返回了空内容。");
  }

  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const normalized = fencedMatch?.[1]?.trim() ?? trimmed;

  try {
    return JSON.parse(normalized) as unknown;
  } catch (error) {
    logJsonParseFailure("normalized", error, content, normalized);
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

    const extracted = normalized.slice(start, end + 1);
    try {
      return JSON.parse(extracted) as unknown;
    } catch (error) {
      logJsonParseFailure("extracted", error, content, extracted);
      throw new Error("AI 输出不是有效 JSON。");
    }
  }
}
