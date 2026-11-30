import "server-only";

import { userDataRepository } from "@/data/repository";
import { rebindCareerGapAnalysisContext } from "@/lib/career-gap-context";
import {
  computeReassessmentBaseline,
  toReadiness,
  type BaselineBackfillItem,
  type NeedsCalibrationItem,
  type ReassessmentReadiness,
} from "@/lib/reassessment-baseline";
import type { CareerWorkspaceSnapshot } from "@/types/user-data";

/**
 * 复评基线的落库入口。
 *
 * 调用点（都必须是确定性、无需模型）：
 * - 读取工作区（GET /api/user/workspace）
 * - 保存工作区（PUT /api/user/workspace，合并服务端字段之后）
 * - 复评状态与执行复评（GET status / POST reassessment）
 *
 * 幂等：只给“缺 assessed 且画像有明确等级”的能力补记录；已有记录不动，
 * 不碰等级、不碰 reassessment 历史、不重新生成任务。
 */
export function applyBaselineToWorkspace(
  workspace: CareerWorkspaceSnapshot,
): {
  workspace: CareerWorkspaceSnapshot;
  readiness: ReassessmentReadiness;
  changed: boolean;
} {
  const result = computeReassessmentBaseline({
    profile: workspace.userProfile,
    goal: workspace.selectedCareerGoal,
    calibration: workspace.careerProfileCalibration,
    roadmap: workspace.growthRoadmap,
    tasks: workspace.dailyTasks,
  });
  if (!result.changed || !result.calibration) {
    return { workspace, readiness: toReadiness(result), changed: false };
  }
  // 补基线只新增 assessed 记录、不改等级，Gap 数值仍有效；但校准版本变了，
  // 必须重绑 Gap 的版本引用，否则任务中心会判“还没有能力 Gap”（BUG-E2E-05）。
  const goal = workspace.selectedCareerGoal;
  const activeTargetProfile = (workspace.targetRoleProfiles ?? []).find(
    (profile) => profile.isActive && (!goal || profile.goalId === goal.goalId),
  );
  const careerGapAnalysis =
    workspace.careerGapAnalysis && goal && activeTargetProfile
      ? rebindCareerGapAnalysisContext(
          workspace.careerGapAnalysis,
          goal.goalId,
          activeTargetProfile,
          result.calibration,
        )
      : workspace.careerGapAnalysis;
  return {
    workspace: {
      ...workspace,
      careerProfileCalibration: result.calibration,
      careerGapAnalysis,
    },
    readiness: toReadiness(result),
    changed: true,
  };
}

export interface EnsuredBaseline {
  workspace: CareerWorkspaceSnapshot | null;
  revision: number;
  readiness: ReassessmentReadiness;
  changed: boolean;
}

const EMPTY_READINESS: ReassessmentReadiness = {
  backfilled: [],
  needsCalibration: [],
};

/**
 * 读取 + 补基线 + 必要时保存。版本冲突时重读再算一次（最多两次），
 * 避免和用户正在保存的页面互相覆盖。
 */
export async function ensureReassessmentBaseline(
  userId: string,
): Promise<EnsuredBaseline> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const record = await userDataRepository.loadWorkspaceRecord(userId);
    if (!record) {
      return { workspace: null, revision: 0, readiness: EMPTY_READINESS, changed: false };
    }
    const applied = applyBaselineToWorkspace(record.workspace);
    if (!applied.changed) {
      return {
        workspace: record.workspace,
        revision: record.revision,
        readiness: applied.readiness,
        changed: false,
      };
    }
    const saved = await userDataRepository.saveWorkspace(
      userId,
      applied.workspace,
      record.revision,
    );
    if (saved.status === "saved") {
      return {
        workspace: applied.workspace,
        revision: saved.revision,
        readiness: applied.readiness,
        changed: true,
      };
    }
  }
  // 两次都冲突：返回最新一份，不阻断读取；下次读取还会再尝试补。
  const latest = await userDataRepository.loadWorkspaceRecord(userId);
  return {
    workspace: latest?.workspace ?? null,
    revision: latest?.revision ?? 0,
    readiness: EMPTY_READINESS,
    changed: false,
  };
}

export type { BaselineBackfillItem, NeedsCalibrationItem, ReassessmentReadiness };
