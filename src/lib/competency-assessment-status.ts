import type { Evidence } from "@/types/career-competency";

const evidenceAbsenceSignals = [
  "未体现",
  "无相关经验",
  "暂无证据",
  "证据不足",
  "缺少证据",
  "没有证据",
  "无证据",
  "无法判断",
  "无法评估",
  "简历未提供",
  "材料未提供",
  "缺少相关经验",
  "缺少对应经验",
] as const;

const materialAbsencePattern =
  /(?:简历|材料)[^。；]{0,30}(?:无|未发现|未提供|未体现)[^。；]{0,30}(?:证据|经验|经历|项目|案例|内容)/;

const supportedInferencePattern =
  /(?:但|不过|然而)[^。；]*(?:间接|推断|佐证|支持|体现|证明)/;

/**
 * Prompt 遵从诊断：只识别明确的“无证据/无法评估”语义。
 * 有可追溯证据且明确说明可间接推断时，不因“缺少直接证据”被误伤。
 *
 * 该函数只用于质量监控和 Unknown 文案整理，不参与实时评估状态裁决。
 */
export function reasoningSignalsUnknown(reasoning: string): boolean {
  const normalized = reasoning.replace(/\s+/g, "").trim();
  if (
    !evidenceAbsenceSignals.some((signal) => normalized.includes(signal)) &&
    !materialAbsencePattern.test(normalized)
  ) {
    return false;
  }
  return !supportedInferencePattern.test(normalized);
}

/**
 * 兼容旧调用方的结构化兜底判断。
 *
 * 实时评估结果的 Unknown 裁决只能依据结构化 evidence；reasoning 文本
 * 中的谨慎或否定措辞不得覆盖已有证据。reasoningSignalsUnknown 仅用于
 * 诊断和质量监控，不参与状态裁决。
 */
export function shouldFallbackToUnknown(input: {
  reasoning: string;
  evidence: readonly Evidence[];
}): boolean {
  void input.reasoning;
  return input.evidence.length === 0;
}

export function ensureUnknownReasoning(reasoning: string): string {
  // 这里只整理 Unknown 的说明文本，不改变已完成评估的状态。
  if (reasoningSignalsUnknown(reasoning)) return reasoning;
  return `${reasoning.replace(/[。；\s]+$/g, "")}。当前材料证据不足，暂无法评估该能力。`;
}
