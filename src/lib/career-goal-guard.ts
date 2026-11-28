import type { CareerGoal } from "@/types/career-goal";
import type { CareerWorkspaceSnapshot } from "@/types/user-data";
import { resolveCareerCompetencyModel } from "@/utils/careerCompetency";

export type CareerGoalGuardResult =
  | { ok: true }
  | { ok: false; code: "UNSUPPORTED_CAREER_GOAL"; message: string };

/**
 * 判断一个目标岗位是否有正式胜任力模型。
 * 只接受稳定 ID 或模型登记过的岗位名，不做模糊匹配，避免“看起来像产品经理”就放行。
 */
export function hasCompetencyModel(
  goal: Pick<CareerGoal, "roleName" | "goalId"> &
    Partial<Pick<CareerGoal, "templateGoalId">>,
): boolean {
  return Boolean(
    resolveCareerCompetencyModel({
      roleName: goal.roleName,
      templateGoalId: goal.templateGoalId ?? null,
      goalId: goal.goalId,
    }),
  );
}

/**
 * 服务端岗位模型校验，配合页面侧“不支持岗位不写入正式目标”。
 *
 * 规则：
 * - 新出现的不支持岗位一律拒绝，防止绕过 UI 直接调 API 建正式目标。
 * - 若历史快照本来就是这个不支持岗位（同一 goalId），允许继续保存其它数据，
 *   避免旧账号因为历史数据无法再保存任何进度。
 */
export function validateCareerGoalTransition(
  previous: CareerWorkspaceSnapshot | null,
  next: CareerWorkspaceSnapshot,
): CareerGoalGuardResult {
  const goal = next.selectedCareerGoal;
  if (!goal || !goal.selected) return { ok: true };
  if (hasCompetencyModel(goal)) return { ok: true };

  const previousGoal = previous?.selectedCareerGoal;
  if (previousGoal && previousGoal.goalId === goal.goalId) {
    return { ok: true };
  }

  return {
    ok: false,
    code: "UNSUPPORTED_CAREER_GOAL",
    message: `当前仅开放有胜任力模型的岗位（AI产品经理）。「${goal.roleName}」不能创建正式目标、能力 Gap 或成长路线。`,
  };
}
