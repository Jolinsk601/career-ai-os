import type { CareerGoal } from "@/types/career-goal";
import { getCareerCompetencyModel } from "@/utils/careerCompetency";

/** 对外统一的岗位名称；数据层仍使用“AI产品经理”，避免破坏模型与模板 ID。 */
export const SUPPORTED_ROLE_DISPLAY_NAME = "AI 产品经理";

/**
 * 判断目标岗位是否真的有胜任力模型。
 *
 * V1 只认已注册的岗位名称（内部会做空格/大小写/下划线归一化）。
 * templateGoalId 只是 Mock 推荐或自定义目标借用的能力模板，不是“岗位已开放”
 * 的凭证：自定义目标“增长运营”带 ai-product-manager 模板、推荐卡“AI产品负责人”
 * 带同一模板，都不能因此变成正式目标。这与后端 career-goal-guard 的判定一致。
 */
export function resolveSupportedCareerGoalModel(goal: Pick<CareerGoal, "roleName">) {
  return getCareerCompetencyModel(goal.roleName);
}

export function isSupportedCareerGoal(
  goal: Pick<CareerGoal, "roleName">,
): boolean {
  return Boolean(resolveSupportedCareerGoalModel(goal));
}

/**
 * 正式目标里保存的岗位名；统一用注册表里的规范名称（“AI产品经理”），
 * 避免把展示用的“AI 产品经理”写进数据。
 */
export function getCanonicalSupportedRoleName(): string {
  return getCareerCompetencyModel(SUPPORTED_ROLE_DISPLAY_NAME)?.role ?? "AI产品经理";
}

/** 方向推荐下线后，正式目标只锁定 AI 产品经理。 */
export function buildLockedAiProductManagerGoal(
  profileId: string,
  now = new Date().toISOString(),
): CareerGoal {
  const roleName = getCanonicalSupportedRoleName();
  return {
    goalId: "ai-product-manager",
    templateGoalId: "ai-product-manager",
    profileId,
    roleName,
    roleCategory: "AI产品",
    description: "评估当前背景切入或进阶 AI 产品经理的可行性，并生成专属学习路线。",
    matchScore: 0,
    matchReasons: [],
    requiredAbilities: [
      "产品设计能力",
      "LLM应用能力",
      "Agent设计能力",
      "AI场景判断能力",
    ],
    userCurrentAdvantages: [],
    userGapPreview: [],
    source: "recommended",
    selected: true,
    createdAt: now,
  };
}

/**
 * 仅用于展示：把数据里的“AI产品经理 / AI产品负责人”这类写法统一成
 * “AI 产品…”，避免中英文之间缺空格。数据层名称保持不变。
 */
export function formatRoleNameForDisplay(roleName: string): string {
  return roleName.replace(/AI\s*产品/g, "AI 产品");
}
