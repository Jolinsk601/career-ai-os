import type { CareerGoal } from "@/types/career-goal";
import {
  getCareerCompetencyModel,
  resolveCareerCompetencyModel,
} from "@/utils/careerCompetency";

/** 对外统一的岗位名称；数据层仍使用“AI产品经理”，避免破坏模型与模板 ID。 */
export const SUPPORTED_ROLE_DISPLAY_NAME = "AI 产品经理";

type GoalIdentity = Pick<
  CareerGoal,
  "roleName" | "templateGoalId" | "goalId" | "source"
>;

/**
 * 判断目标岗位是否真的有胜任力模型，并返回该模型。
 *
 * 自定义目标（source === "custom"）的 templateGoalId 只是 Mock 推荐里挑出的
 * 能力模板，不能当作“已注册岗位模型”的凭证，否则用户输入任意岗位名都能
 * 借 AI 产品经理模板绕过限制。所以自定义目标只按岗位名称匹配。
 */
export function resolveSupportedCareerGoalModel(goal: GoalIdentity) {
  if (goal.source === "custom") {
    return getCareerCompetencyModel(goal.roleName);
  }

  return resolveCareerCompetencyModel({
    roleName: goal.roleName,
    templateGoalId: goal.templateGoalId,
    goalId: goal.goalId,
  });
}

export function isSupportedCareerGoal(goal: GoalIdentity): boolean {
  return Boolean(resolveSupportedCareerGoalModel(goal));
}

/** 仅用于展示：把数据里的“AI产品经理”统一显示为“AI 产品经理”。 */
export function formatRoleNameForDisplay(roleName: string): string {
  return roleName.replace(/AI\s*产品经理/g, SUPPORTED_ROLE_DISPLAY_NAME);
}
