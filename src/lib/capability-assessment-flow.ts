/**
 * 能力验证答题的主操作状态机（从页面组件中抽出，便于测试）。
 *
 * 背景：答题页只有一个主按钮。当前题没答完时它只负责“校验并提示”，
 * 答完后才推进到下一题或提交整轮验证。历史测试曾假设“提交答案”与
 * “下一题”是两个独立步骤，但组件从未实现两段式交互，因此这里以
 * 真实行为为准统一定义，避免再出现页面与测试各说一套。
 */
export type CapabilityFlowAction =
  | "submit-answer"
  | "next-question"
  | "complete-verification";

export interface CapabilityFlowState {
  isLast: boolean;
  /** 当前题是否已答完（含必填题型的最小完整性校验）。 */
  isAnswered: boolean;
}

export function resolveCapabilityFlowAction({
  isLast,
  isAnswered,
}: CapabilityFlowState): CapabilityFlowAction {
  if (!isAnswered) return "submit-answer";
  return isLast ? "complete-verification" : "next-question";
}

/** 未答完时不显示“提交验证/下一题”，避免用户误以为已经可以推进。 */
export const capabilityFlowActionLabels: Record<CapabilityFlowAction, string> = {
  "submit-answer": "检查答案",
  "next-question": "下一题",
  "complete-verification": "提交验证",
};

export function capabilityFlowIncompleteMessage(isLast: boolean): string {
  return isLast
    ? "请完成所有验证问题后提交。"
    : "请先完成当前问题后继续。";
}
