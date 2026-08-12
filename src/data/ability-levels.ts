import type { AbilityLevel } from "@/types/ability";

export interface AbilityLevelDefinition {
  level: AbilityLevel;
  description: string;
}

/** 产品确认的统一能力等级说明。 */
export const abilityLevelDefinitions: readonly AbilityLevelDefinition[] = [
  { level: 1, description: "了解概念，没有实际经验" },
  { level: 2, description: "学习过，有简单实践" },
  { level: 3, description: "可以独立完成基础工作" },
  { level: 4, description: "可以负责复杂项目" },
  { level: 5, description: "专家级/体系建设能力" },
];
