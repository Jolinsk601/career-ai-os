import type { TaskAgentContext } from "@/types/task-agent";
import type { TaskLearningLevel } from "@/types/daily-task";

export const taskLearningLevelLabels: Record<TaskLearningLevel, string> = {
  0: "基础认知",
  1: "核心概念",
  2: "基础应用",
  3: "产品应用",
  4: "项目实践",
};

/**
 * Task Agent 使用独立的 L0-L4 学习层级。
 * 画像中的 Level 1 若仍是低置信度推断，按 L0 从基础认知开始。
 */
export function getTaskLearningLevel(
  context: TaskAgentContext,
  abilityName: string,
): TaskLearningLevel {
  const ability = context.userProfile.abilityTags.find(
    (item) =>
      item.name.toLocaleLowerCase() === abilityName.toLocaleLowerCase(),
  );
  if (!ability) return 0;
  if (ability.level <= 1) return ability.confidence >= 0.6 ? 1 : 0;
  if (ability.level === 2) return 2;
  if (ability.level === 3) return 3;
  return 4;
}
