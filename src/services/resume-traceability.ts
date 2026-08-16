export type TraceabilityMatchType = "exact" | "core" | "fuzzy" | "none";

export interface TraceabilityMatch {
  matched: boolean;
  matchType: TraceabilityMatchType;
  score: number;
}

export interface TraceableItem {
  sourceReference: string;
}

export interface RejectedTraceabilityItem<T> {
  index: number;
  item: T;
  match: TraceabilityMatch;
}

export interface TraceabilityFilterResult<T> {
  accepted: T[];
  rejected: RejectedTraceabilityItem<T>[];
}

const MIN_CORE_LENGTH = 10;
const MIN_FUZZY_LENGTH = 12;
const FUZZY_MATCH_THRESHOLD = 0.7;

/**
 * 统一 PDF/OCR/Word 常见排版差异：全半角、不可见字符、空白和标点。
 * 只用于溯源比对，不改变存储和展示的原始文本。
 */
export function normalizeTraceabilityText(text: string): string {
  return text
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\p{White_Space}\p{Cf}\p{Cc}\p{P}\p{S}]+/gu, "");
}

function splitIntoSegments(text: string): string[] {
  const atomicSegments = text
    .split(/[\r\n。！？!?；;]+/u)
    .map(normalizeTraceabilityText)
    .filter((segment) => segment.length >= MIN_CORE_LENGTH);

  const segments = new Set(atomicSegments);
  for (let index = 0; index < atomicSegments.length; index += 1) {
    let combined = atomicSegments[index];
    for (
      let nextIndex = index + 1;
      nextIndex < Math.min(index + 3, atomicSegments.length);
      nextIndex += 1
    ) {
      combined += atomicSegments[nextIndex];
      if (combined.length <= 800) segments.add(combined);
    }
  }

  return [...segments];
}

function createNgrams(text: string, size = 2): Set<string> {
  const grams = new Set<string>();
  for (let index = 0; index <= text.length - size; index += 1) {
    grams.add(text.slice(index, index + size));
  }
  return grams;
}

function fuzzySimilarity(reference: string, candidate: string): number {
  const referenceGrams = createNgrams(reference);
  const candidateGrams = createNgrams(candidate);
  if (referenceGrams.size === 0 || candidateGrams.size === 0) return 0;

  let overlap = 0;
  for (const gram of referenceGrams) {
    if (candidateGrams.has(gram)) overlap += 1;
  }

  const diceScore =
    (2 * overlap) / (referenceGrams.size + candidateGrams.size);
  const shorterCoverage =
    overlap / Math.min(referenceGrams.size, candidateGrams.size);

  return diceScore * 0.6 + shorterCoverage * 0.4;
}

/**
 * 证据溯源分三层：完整精确命中、句段核心命中、有限度模糊命中。
 * 模糊匹配只在较长文本上启用，并使用较高阈值，避免把泛化描述当成证据。
 */
export function matchResumeSourceReference(
  resumeText: string,
  sourceReference: string,
): TraceabilityMatch {
  const normalizedResume = normalizeTraceabilityText(resumeText);
  const normalizedReference = normalizeTraceabilityText(sourceReference);

  if (
    normalizedReference.length >= MIN_CORE_LENGTH &&
    normalizedResume.includes(normalizedReference)
  ) {
    return { matched: true, matchType: "exact", score: 1 };
  }

  const referenceSegments = splitIntoSegments(sourceReference);
  const resumeSegments = splitIntoSegments(resumeText);

  for (const segment of referenceSegments) {
    const coverage = segment.length / Math.max(normalizedReference.length, 1);
    if (
      segment.length >= MIN_CORE_LENGTH &&
      coverage >= 0.35 &&
      normalizedResume.includes(segment)
    ) {
      return {
        matched: true,
        matchType: "core",
        score: Math.min(0.99, Math.max(0.8, coverage)),
      };
    }
  }

  if (normalizedReference.length < MIN_FUZZY_LENGTH) {
    return { matched: false, matchType: "none", score: 0 };
  }

  let bestScore = 0;
  for (const candidate of resumeSegments) {
    if (candidate.length < MIN_FUZZY_LENGTH) continue;
    const lengthRatio =
      Math.min(normalizedReference.length, candidate.length) /
      Math.max(normalizedReference.length, candidate.length);
    if (lengthRatio < 0.35) continue;

    bestScore = Math.max(
      bestScore,
      fuzzySimilarity(normalizedReference, candidate),
    );
  }

  return bestScore >= FUZZY_MATCH_THRESHOLD
    ? { matched: true, matchType: "fuzzy", score: bestScore }
    : { matched: false, matchType: "none", score: bestScore };
}

export function filterTraceableItems<T extends TraceableItem>(
  resumeText: string,
  items: T[],
): TraceabilityFilterResult<T> {
  const accepted: T[] = [];
  const rejected: RejectedTraceabilityItem<T>[] = [];

  items.forEach((item, index) => {
    const match = matchResumeSourceReference(
      resumeText,
      item.sourceReference,
    );
    if (match.matched) {
      accepted.push(item);
    } else {
      rejected.push({ index, item, match });
    }
  });

  return { accepted, rejected };
}
