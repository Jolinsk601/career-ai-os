import type { AbilityLevel } from "@/types/ability";

export interface AbilityLevelDefinition {
  level: AbilityLevel;
  description: string;
}

/** 产品确认的统一能力等级说明。 */
export const abilityLevelDefinitions: readonly AbilityLevelDefinition[] = [
  { level: 0, description: "认知阶段：理解概念并在指导下参与执行" },
  { level: 1, description: "执行阶段：独立完成边界明确的任务" },
  { level: 2, description: "负责阶段：完成从问题到结果验证的闭环" },
  { level: 3, description: "策略阶段：解决复杂问题并影响方向" },
  { level: 4, description: "专家阶段：建立方法论和创新体系" },
];
