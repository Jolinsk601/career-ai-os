import { alignProfileAbilityLevels } from "@/lib/workspace-server-fields";
import type { AbilityTag } from "@/types/ability";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type { UserProfile } from "@/types/user-profile";
import type { CareerWorkspaceSnapshot } from "@/types/user-data";

/**
 * 客户端保存工作区时去掉服务端权威字段。
 *
 * `reassessment`（含 lastAutoRunStageId / runs）由 GET status、POST reassessment
 * 在服务端写入。客户端 PUT 带上旧值、空值或缺字段，会在后端合并逻辑改回时再次覆盖。
 */
export function workspacePayloadForPut(
  workspace: CareerWorkspaceSnapshot,
): CareerWorkspaceSnapshot {
  const payload: CareerWorkspaceSnapshot = { ...workspace };
  delete payload.reassessment;
  return payload;
}

/** 复评结果指纹：lastResult 或 lastAutoRunAt 变化时需要重拉工作区。 */
export function reassessmentWorkspaceSyncKey(status: {
  lastResult: { runId: string } | null;
  auto: { lastAutoRunAt: string | null };
}): string | null {
  const runId = status.lastResult?.runId ?? "";
  const lastAutoRunAt = status.auto.lastAutoRunAt ?? "";
  if (!runId && !lastAutoRunAt) return null;
  return `${runId}|${lastAutoRunAt}`;
}

/**
 * 首页等展示用的能力标签：校准等级与画像标签取较高者（只升不降）。
 * 复评只写校准、画像可能还是旧值；不能只画画像，否则会出现面板 Lv3、标签 Lv2。
 */
export function resolveDisplayedAbilityTags(
  profile: UserProfile,
  calibration: CareerProfileCalibration | null,
): AbilityTag[] {
  const aligned = alignProfileAbilityLevels(profile, calibration);
  const tags = (aligned ?? profile).abilityTags;
  if (tags.length > 0) return tags;
  if (
    calibration &&
    calibration.profileId === profile.id &&
    calibration.currentAbilityTags.length > 0
  ) {
    return calibration.currentAbilityTags;
  }
  return tags;
}

/** 保存成功后把本地画像抬到不低于校准，与服务端合并结果对齐。 */
export function applyMergedAbilityLevels(
  profile: UserProfile | null,
  calibration: CareerProfileCalibration | null,
): UserProfile | null {
  return alignProfileAbilityLevels(profile, calibration);
}
