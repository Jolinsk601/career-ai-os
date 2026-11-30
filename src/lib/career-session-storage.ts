import type { AbilityProgress } from "@/types/ability-progress";
import type { CareerAsset } from "@/types/career-asset";
import type { CareerCoachConversation } from "@/types/career-coach";
import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
import type { CareerGoalAnalysis } from "@/types/career-goal-analysis";
import type {
  CareerProfileCalibration,
  ResumeProfileDraft,
} from "@/types/career-profile";
import type {
  DailyTask,
  LearningMode,
  TaskCompletionStatus,
  TaskGenerationMode,
  TaskMasteryStatus,
} from "@/types/daily-task";
import type { CompletedCapability, GrowthRoadmap } from "@/types/growth-roadmap";
import type { TargetRoleProfile } from "@/types/jd-analysis";
import type {
  GrowthRecord,
  LearningPreference,
  TaskHistoryEntry,
} from "@/types/task-agent";
import type { UserProfile } from "@/types/user-profile";
import type { UnsupportedRoleRequest } from "@/types/unsupported-role-request";
import type { CareerWorkspaceSnapshot } from "@/types/user-data";
import { DEFAULT_ROADMAP_ADJUSTMENT_POLICY } from "@/config/growth-roadmap";
import { workspacePayloadForPut } from "@/lib/workspace-client-fields";
import { alignProfileAbilityLevels } from "@/lib/workspace-server-fields";
import {
  ensureUnknownReasoning,
  shouldFallbackToUnknown,
} from "@/lib/competency-assessment-status";
import type { AbilityAssessment } from "@/types/career-competency";
import type { CapabilityAssessmentSession } from "@/types/capability-assessment";

export const careerWorkspaceChangeEvent = "career-os:workspace-change";
let suppressWorkspaceChange = false;

/** 让首页/能力页在工作区被服务端刷新后立刻重读等级和 Gap。 */
export function subscribeToCareerWorkspace(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(careerWorkspaceChangeEvent, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(careerWorkspaceChangeEvent, onStoreChange);
  };
}

const storageKeys = {
  userProfile: "career-ai-os:user-profile:v1",
  selectedCareerGoal: "career-ai-os:selected-career-goal:v1",
  careerGoalAnalysis: "career-ai-os:career-goal-analysis:v1",
  careerGapAnalysis: "career-ai-os:career-gap-analysis:v1",
  growthRoadmap: "career-ai-os:growth-roadmap:v1",
  completedCapabilities: "career-ai-os:completed-capabilities:v1",
  dailyTasks: "career-ai-os:daily-tasks:v1",
  abilityProgress: "career-ai-os:ability-progress:v1",
  resumeProfileDraft: "career-ai-os:resume-profile-draft:v1",
  careerProfileCalibration: "career-ai-os:career-profile-calibration:v1",
  taskHistory: "career-ai-os:task-history:v2",
  learningPreference: "career-ai-os:learning-preference:v2",
  growthRecord: "career-ai-os:growth-record:v2",
  careerAssets: "career-ai-os:career-assets:v1",
  careerCoachConversation: "career-ai-os:career-coach-conversation:v1",
  capabilityAssessmentSession: "career-ai-os:capability-assessment-session:v1",
  /** 旧版单对象 key，仅用于一次性兼容迁移。 */
  legacyTargetRoleProfile: "career-ai-os:target-role-profile:v1",
  targetRoleProfiles: "career-ai-os:target-role-profiles:v1",
  unsupportedRoleRequests: "career-ai-os:unsupported-role-requests:v1",
} as const;

const downstreamStorageKeys = [
  storageKeys.selectedCareerGoal,
  storageKeys.careerGoalAnalysis,
  storageKeys.careerGapAnalysis,
  storageKeys.growthRoadmap,
  storageKeys.completedCapabilities,
  storageKeys.dailyTasks,
  storageKeys.abilityProgress,
  storageKeys.resumeProfileDraft,
  storageKeys.careerProfileCalibration,
  storageKeys.taskHistory,
  storageKeys.learningPreference,
  storageKeys.growthRecord,
  storageKeys.careerAssets,
  storageKeys.careerCoachConversation,
  storageKeys.capabilityAssessmentSession,
  storageKeys.legacyTargetRoleProfile,
  storageKeys.targetRoleProfiles,
] as const;

/** 跟账号（而不是目标岗位）绑定的数据；换岗位时保留，换账号时清空。 */
const profileScopedStorageKeys = [storageKeys.unsupportedRoleRequests] as const;

function removeSessionValues(keys: readonly string[]): void {
  for (const key of keys) window.sessionStorage.removeItem(key);
}

function writeSessionValue(key: string, value: unknown): void {
  window.sessionStorage.setItem(key, JSON.stringify(value));
  if (!suppressWorkspaceChange) {
    window.dispatchEvent(new Event(careerWorkspaceChangeEvent));
  }
}

/**
 * 历史数据迁移专用写入：迁移只做一次，然后参与正常的工作区同步。
 * 与 writeSessionValue 分开命名，避免以后把“读取时静默改写”当成普通保存使用。
 */
function persistMigratedValue(key: string, value: unknown): void {
  window.sessionStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new Event(careerWorkspaceChangeEvent));
}

function readSessionValue<T>(key: string): T | null {
  if (typeof window === "undefined") return null;

  try {
    const value = window.sessionStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : null;
  } catch {
    return null;
  }
}

/** 为首页客户端边界提供稳定的 hydration 快照。 */
export function getCareerWorkspaceSnapshot(): string {
  if (typeof window === "undefined") return "";

  return JSON.stringify([
    window.sessionStorage.getItem(storageKeys.userProfile),
    window.sessionStorage.getItem(storageKeys.selectedCareerGoal),
    window.sessionStorage.getItem(storageKeys.careerGoalAnalysis),
    window.sessionStorage.getItem(storageKeys.resumeProfileDraft),
    window.sessionStorage.getItem(storageKeys.careerProfileCalibration),
    window.sessionStorage.getItem(storageKeys.careerGapAnalysis),
    window.sessionStorage.getItem(storageKeys.growthRoadmap),
    window.sessionStorage.getItem(storageKeys.completedCapabilities),
    window.sessionStorage.getItem(storageKeys.dailyTasks),
    window.sessionStorage.getItem(storageKeys.abilityProgress),
    window.sessionStorage.getItem(storageKeys.taskHistory),
    window.sessionStorage.getItem(storageKeys.learningPreference),
    window.sessionStorage.getItem(storageKeys.growthRecord),
    window.sessionStorage.getItem(storageKeys.careerAssets),
    window.sessionStorage.getItem(storageKeys.careerCoachConversation),
    window.sessionStorage.getItem(storageKeys.capabilityAssessmentSession),
    window.sessionStorage.getItem(storageKeys.legacyTargetRoleProfile),
    window.sessionStorage.getItem(storageKeys.targetRoleProfiles),
    window.sessionStorage.getItem(storageKeys.unsupportedRoleRequests),
  ]);
}

export function exportCareerWorkspace(): CareerWorkspaceSnapshot {
  const userProfile = loadUserProfile();
  const selectedCareerGoal = loadSelectedCareerGoal();
  // reassessment 是服务端字段，导出时去掉，避免随后 PUT 带回旧值。
  return workspacePayloadForPut({
    userProfile,
    selectedCareerGoal,
    careerGoalAnalysis: loadCareerGoalAnalysis(),
    resumeProfileDraft: loadResumeProfileDraft(),
    careerProfileCalibration: loadCareerProfileCalibration(),
    careerGapAnalysis: loadCareerGapAnalysis(),
    growthRoadmap: loadGrowthRoadmap(),
    completedCapabilities: loadCompletedCapabilities(),
    dailyTasks: loadDailyTasks() ?? [],
    abilityProgress: loadAbilityProgress() ?? [],
    taskHistory: loadTaskHistory(),
    learningPreference: loadLearningPreference(),
    growthRecord: loadGrowthRecord(),
    careerAssets: loadCareerAssets(),
    careerCoachConversation:
      userProfile && selectedCareerGoal
        ? loadCareerCoachConversation(userProfile.id, selectedCareerGoal.goalId)
        : null,
    targetRoleProfiles: loadTargetRoleProfiles(),
    capabilityAssessmentSession: loadCapabilityAssessmentSession(),
    unsupportedRoleRequests: loadUnsupportedRoleRequests(),
  });
}

export function importCareerWorkspace(
  workspace: CareerWorkspaceSnapshot,
): void {
  suppressWorkspaceChange = true;
  try {
    removeSessionValues([
      storageKeys.userProfile,
      ...downstreamStorageKeys,
      ...profileScopedStorageKeys,
    ]);
    const legacyWorkspaceProfile = (
      workspace as CareerWorkspaceSnapshot & {
        targetRoleProfile?: TargetRoleProfile | null;
      }
    ).targetRoleProfile;
    const importedCareerGapAnalysis =
      workspace.careerGapAnalysis &&
      isCareerGapAnalysisContext(workspace.careerGapAnalysis.analysisContext) &&
      typeof workspace.careerGapAnalysis.createdAt === "string" &&
      typeof workspace.careerGapAnalysis.updatedAt === "string"
        ? workspace.careerGapAnalysis
        : null;
    const importedProfile =
      alignProfileAbilityLevels(
        workspace.userProfile,
        workspace.careerProfileCalibration,
      ) ?? workspace.userProfile;
    const values: Array<[string, unknown]> = [
      [storageKeys.userProfile, importedProfile],
      [storageKeys.selectedCareerGoal, workspace.selectedCareerGoal],
      [storageKeys.careerGoalAnalysis, workspace.careerGoalAnalysis ?? null],
      [storageKeys.resumeProfileDraft, workspace.resumeProfileDraft],
      [storageKeys.careerProfileCalibration, workspace.careerProfileCalibration],
      [storageKeys.careerGapAnalysis, importedCareerGapAnalysis],
      [storageKeys.growthRoadmap, workspace.growthRoadmap],
      [storageKeys.completedCapabilities, workspace.completedCapabilities ?? []],
      [storageKeys.dailyTasks, workspace.dailyTasks],
      [storageKeys.abilityProgress, workspace.abilityProgress],
      [storageKeys.taskHistory, workspace.taskHistory],
      [storageKeys.learningPreference, workspace.learningPreference],
      [storageKeys.growthRecord, workspace.growthRecord],
      [storageKeys.careerAssets, workspace.careerAssets],
      [storageKeys.careerCoachConversation, workspace.careerCoachConversation],
      [storageKeys.targetRoleProfiles, workspace.targetRoleProfiles],
      [
        storageKeys.capabilityAssessmentSession,
        workspace.capabilityAssessmentSession,
      ],
      [
        storageKeys.unsupportedRoleRequests,
        workspace.unsupportedRoleRequests ?? [],
      ],
      [storageKeys.legacyTargetRoleProfile, legacyWorkspaceProfile],
    ];
    for (const [key, value] of values) {
      if (value !== null && value !== undefined) {
        window.sessionStorage.setItem(key, JSON.stringify(value));
      }
    }
  } finally {
    suppressWorkspaceChange = false;
  }
  window.dispatchEvent(new Event(careerWorkspaceChangeEvent));
}

export function clearCareerWorkspace(): void {
  removeSessionValues([
    storageKeys.userProfile,
    ...downstreamStorageKeys,
    ...profileScopedStorageKeys,
  ]);
  window.dispatchEvent(new Event(careerWorkspaceChangeEvent));
}

export function saveUserProfile(profile: UserProfile): void {
  const previousProfile = loadUserProfile();
  if (previousProfile && previousProfile.id !== profile.id) {
    removeSessionValues([
      ...downstreamStorageKeys,
      ...profileScopedStorageKeys,
    ]);
  }
  writeSessionValue(storageKeys.userProfile, profile);
}

export function loadUserProfile(): UserProfile | null {
  return readSessionValue<UserProfile>(storageKeys.userProfile);
}

export function saveSelectedCareerGoal(goal: CareerGoal): void {
  const previousGoal = loadSelectedCareerGoal();
  if (
    previousGoal?.goalId !== goal.goalId ||
    previousGoal?.profileId !== goal.profileId
  ) {
    removeSessionValues([
      storageKeys.growthRoadmap,
      storageKeys.dailyTasks,
      storageKeys.abilityProgress,
      storageKeys.careerProfileCalibration,
      storageKeys.taskHistory,
      storageKeys.learningPreference,
      storageKeys.growthRecord,
      storageKeys.careerAssets,
      storageKeys.careerCoachConversation,
      storageKeys.capabilityAssessmentSession,
      storageKeys.legacyTargetRoleProfile,
      storageKeys.targetRoleProfiles,
    ]);
  }
  writeSessionValue(storageKeys.selectedCareerGoal, goal);
}

export function loadSelectedCareerGoal(): CareerGoal | null {
  return readSessionValue<CareerGoal>(storageKeys.selectedCareerGoal);
}

export function saveCareerGoalAnalysis(analysis: CareerGoalAnalysis): void {
  writeSessionValue(storageKeys.careerGoalAnalysis, analysis);
}

export function loadCareerGoalAnalysis(): CareerGoalAnalysis | null {
  return readSessionValue<CareerGoalAnalysis>(storageKeys.careerGoalAnalysis);
}

function isTargetRoleProfile(value: unknown): value is TargetRoleProfile {
  if (typeof value !== "object" || value === null) return false;
  const profile = value as Partial<TargetRoleProfile>;
  const analysis = profile.analysis as
    | Partial<TargetRoleProfile["analysis"]>
    | undefined;
  return (
    typeof profile.id === "string" &&
    (typeof profile.profileId === "string" || profile.profileId === null) &&
    (typeof profile.goalId === "string" || profile.goalId === null) &&
    profile.source === "jd" &&
    typeof profile.isActive === "boolean" &&
    typeof profile.targetRoleName === "string" &&
    (typeof profile.companyName === "string" || profile.companyName === null) &&
    typeof profile.jdText === "string" &&
    typeof analysis === "object" &&
    analysis !== null &&
    typeof analysis.roleInfo === "object" &&
    analysis.roleInfo !== null &&
    typeof analysis.roleInfo.roleName === "string" &&
    Array.isArray(analysis.responsibilities) &&
    Array.isArray(analysis.competencies) &&
    analysis.competencies.every(
      (requirement) =>
        typeof requirement === "object" &&
        requirement !== null &&
        typeof requirement.competencyId === "string" &&
        typeof requirement.competencyName === "string" &&
        (requirement.requirementType === "required" ||
          requirement.requirementType === "bonus") &&
        typeof requirement.requiredLevel === "string" &&
        Array.isArray(requirement.evidenceCriteria) &&
        typeof requirement.reasoning === "string",
    ) &&
    Array.isArray(analysis.unmatchedRequirements) &&
    typeof profile.createdAt === "string" &&
    typeof profile.updatedAt === "string"
  );
}

/**
 * 游客数据保存在当前标签页 sessionStorage；登录用户由 UserContext 将整个
 * CareerWorkspaceSnapshot 同步到后端 SQLite，并在后续登录时恢复。
 */
export function loadTargetRoleProfiles(): TargetRoleProfile[] {
  if (typeof window === "undefined") return [];

  const rawProfiles = readSessionValue<unknown>(storageKeys.targetRoleProfiles);
  if (rawProfiles !== null) {
    if (Array.isArray(rawProfiles) && rawProfiles.every(isTargetRoleProfile)) {
      return rawProfiles;
    }
    console.warn("[TargetRoleProfiles] 新版 JD 历史数据格式异常，已按空列表处理。");
    return [];
  }

  const legacyProfile = readSessionValue<unknown>(
    storageKeys.legacyTargetRoleProfile,
  );
  if (legacyProfile === null) return [];
  if (typeof legacyProfile !== "object" || legacyProfile === null) {
    console.warn("[TargetRoleProfiles] 旧版 JD 数据迁移失败，已按空列表处理。");
    return [];
  }

  const migratedProfile = {
    ...(legacyProfile as Omit<TargetRoleProfile, "isActive">),
    isActive: true,
  };
  if (
    typeof migratedProfile.analysis === "object" &&
    migratedProfile.analysis !== null &&
    Array.isArray(migratedProfile.analysis.competencies)
  ) {
    migratedProfile.analysis = {
      ...migratedProfile.analysis,
      competencies: migratedProfile.analysis.competencies.map(
        (requirement) => ({
          ...requirement,
          competencyName:
            typeof requirement.competencyName === "string"
              ? requirement.competencyName
              : requirement.competencyId,
          requirementType:
            requirement.requirementType === "bonus" ? "bonus" : "required",
        }),
      ),
    };
  }
  if (!isTargetRoleProfile(migratedProfile)) {
    console.warn("[TargetRoleProfiles] 旧版 JD 数据结构无效，已按空列表处理。");
    return [];
  }

  window.sessionStorage.setItem(
    storageKeys.targetRoleProfiles,
    JSON.stringify([migratedProfile]),
  );
  window.sessionStorage.removeItem(storageKeys.legacyTargetRoleProfile);
  if (!suppressWorkspaceChange) {
    window.dispatchEvent(new Event(careerWorkspaceChangeEvent));
  }
  return [migratedProfile];
}

export function saveTargetRoleProfile(profile: TargetRoleProfile): void {
  const profiles = loadTargetRoleProfiles();
  const nextProfiles = profiles.map((item) =>
    profile.goalId !== null && item.goalId === profile.goalId
      ? { ...item, isActive: false }
      : item,
  );
  writeSessionValue(storageKeys.targetRoleProfiles, [
    ...nextProfiles,
    { ...profile, isActive: true },
  ]);
  invalidateTargetRoleDerivedData();
}

export function setActiveTargetRoleProfile(profileId: string): boolean {
  const profiles = loadTargetRoleProfiles();
  const selected = profiles.find((profile) => profile.id === profileId);
  if (!selected) return false;

  const nextProfiles = profiles
    .filter((profile) => profile.id !== selected.id)
    .map((profile) =>
      selected.goalId !== null && profile.goalId === selected.goalId
        ? { ...profile, isActive: false }
        : profile,
    );
  nextProfiles.push({
    ...selected,
    isActive: true,
    updatedAt: new Date().toISOString(),
  });
  writeSessionValue(storageKeys.targetRoleProfiles, nextProfiles);
  invalidateTargetRoleDerivedData();
  return true;
}

function invalidateTargetRoleDerivedData(): void {
  window.sessionStorage.removeItem(storageKeys.growthRoadmap);
  window.sessionStorage.removeItem(storageKeys.dailyTasks);
  window.sessionStorage.removeItem(storageKeys.capabilityAssessmentSession);
  if (!suppressWorkspaceChange) {
    window.dispatchEvent(new Event(careerWorkspaceChangeEvent));
  }
}

export function loadActiveTargetRoleProfile(
  goalId?: string | null,
): TargetRoleProfile | null {
  const profiles = loadTargetRoleProfiles();
  if (goalId !== undefined && goalId !== null) {
    return (
      profiles.find(
        (profile) => profile.goalId === goalId && profile.isActive,
      ) ?? null
    );
  }
  return [...profiles].reverse().find((profile) => profile.isActive) ?? null;
}

export function saveResumeProfileDraft(draft: ResumeProfileDraft): void {
  window.sessionStorage.removeItem(storageKeys.careerProfileCalibration);
  // 不再直接删除 growthRoadmap：是否重建由 synchronizeCareerPlan 按路线状态决定。
  // 已确认执行的路线必须保留（P0-1），否则简历一保存就会退回 planning。
  window.sessionStorage.removeItem(storageKeys.capabilityAssessmentSession);
  writeSessionValue(storageKeys.resumeProfileDraft, draft);
}

export function loadResumeProfileDraft(): ResumeProfileDraft | null {
  return readSessionValue<ResumeProfileDraft>(storageKeys.resumeProfileDraft);
}

export function saveCareerProfileCalibration(
  calibration: CareerProfileCalibration,
): void {
  // 同样不能在这里删路线：执行中的路线不能被一次重新校准静默重置为 planning。
  writeSessionValue(storageKeys.careerProfileCalibration, {
    ...calibration,
    capabilityAssessmentVersion: calibration.capabilityAssessmentVersion ?? 0,
  });
}

export function loadCareerProfileCalibration(): CareerProfileCalibration | null {
  const calibration = readSessionValue<CareerProfileCalibration>(
    storageKeys.careerProfileCalibration,
  );
  if (!calibration || !Array.isArray(calibration.abilityAssessments)) {
    return calibration;
  }

  let didMigrate = false;
  type LegacyAbilityAssessment = Omit<
    AbilityAssessment,
    "assessmentStatus" | "level"
  > & {
    assessmentStatus?: "assessed" | "unknown" | "not_capable";
    level: AbilityAssessment["level"];
  };
  const sourceAssessments = calibration.abilityAssessments as
    LegacyAbilityAssessment[];
  const abilityAssessments = sourceAssessments.map(
    (assessment): AbilityAssessment => {
      if (
        assessment.assessmentStatus === "unknown"
      ) {
        return {
          ...assessment,
          assessmentStatus: "unknown",
          level: null,
          confidence: 0,
          reasoning: ensureUnknownReasoning(assessment.reasoning),
          dimensionAssessments: [],
          evidence: [],
        };
      }
      if (
        assessment.assessmentStatus === "assessed" &&
        assessment.level &&
        assessment.level !== "Lv0"
      ) {
        return {
          ...assessment,
          assessmentStatus: "assessed",
          level: assessment.level,
        };
      }
      if (
        assessment.assessmentStatus === "not_capable" &&
        (assessment.level === "Lv0" ||
          assessment.level === "Lv1" ||
          assessment.level === "Lv2")
      ) {
        return {
          ...assessment,
          assessmentStatus: "not_capable",
          level: assessment.level,
        };
      }

      didMigrate = true;
      if (
        assessment.level === null ||
        shouldFallbackToUnknown({
          reasoning: assessment.reasoning,
          evidence: assessment.evidence,
        })
      ) {
        console.warn(
          `[CompetencyAssessment] migrated legacy assessment to unknown ${JSON.stringify({
            competencyId: assessment.competencyId,
          })}`,
        );
        return {
          ...assessment,
          assessmentStatus: "unknown",
          level: null,
          confidence: 0,
          reasoning: ensureUnknownReasoning(assessment.reasoning),
          dimensionAssessments: [],
          evidence: [],
        };
      }

      if (assessment.level === "Lv0") {
        return {
          ...assessment,
          assessmentStatus: "unknown",
          level: null,
          confidence: 0,
          reasoning: ensureUnknownReasoning(assessment.reasoning),
          dimensionAssessments: [],
          evidence: [],
        };
      }
      return {
        ...assessment,
        assessmentStatus: "assessed",
        level: assessment.level,
      };
    },
  );
  if (!didMigrate) return calibration;

  const unknownIds = new Set(
    abilityAssessments
      .filter((assessment) => assessment.assessmentStatus === "unknown")
      .map((assessment) => assessment.competencyId),
  );
  const migratedCalibration: CareerProfileCalibration = {
    ...calibration,
    abilityAssessments,
    currentAbilityTags: calibration.currentAbilityTags.filter(
      (ability) =>
        ability.competencyId === null || !unknownIds.has(ability.competencyId),
    ),
    calibratedProfile: {
      ...calibration.calibratedProfile,
      abilityTags: calibration.calibratedProfile.abilityTags.filter(
        (ability) =>
          ability.competencyId === null ||
          !unknownIds.has(ability.competencyId),
      ),
    },
  };
  window.sessionStorage.setItem(
    storageKeys.careerProfileCalibration,
    JSON.stringify(migratedCalibration),
  );
  const storedProfile = readSessionValue<UserProfile>(storageKeys.userProfile);
  if (storedProfile?.id === migratedCalibration.calibratedProfile.id) {
    window.sessionStorage.setItem(
      storageKeys.userProfile,
      JSON.stringify(migratedCalibration.calibratedProfile),
    );
  }
  window.sessionStorage.removeItem(storageKeys.growthRoadmap);
  window.sessionStorage.removeItem(storageKeys.dailyTasks);
  return migratedCalibration;
}

function isCareerGapAnalysisContext(
  value: unknown,
): value is CareerGapAnalysis["analysisContext"] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const context = value as Record<string, unknown>;
  return (
    typeof context.targetRoleProfileId === "string" &&
    typeof context.resumeVersion === "string" &&
    typeof context.calibrationVersion === "string" &&
    typeof context.capabilityAssessmentVersion === "number" &&
    Number.isInteger(context.capabilityAssessmentVersion) &&
    context.capabilityAssessmentVersion >= 0 &&
    typeof context.competencyModelVersion === "string"
  );
}

/**
 * 保存完整 Gap 结果。传入 expectedUpdatedAt 时使用乐观锁，避免较早开始
 * 的分析在较新的分析完成后又把结果覆盖回去。
 */
export function saveCareerGapAnalysis(
  analysis: CareerGapAnalysis,
  expectedUpdatedAt?: string | null,
): boolean {
  if (
    !isCareerGapAnalysisContext(analysis.analysisContext) ||
    typeof analysis.createdAt !== "string" ||
    typeof analysis.updatedAt !== "string"
  ) {
    console.warn("[CareerGap] 拒绝保存缺少版本上下文的结果。");
    return false;
  }

  if (expectedUpdatedAt !== undefined) {
    const current = loadCareerGapAnalysis();
    const currentUpdatedAt = current?.updatedAt ?? null;
    if (currentUpdatedAt !== expectedUpdatedAt) {
      console.warn("[CareerGap] 忽略过期的并发分析结果。");
      return false;
    }
  }

  writeSessionValue(storageKeys.careerGapAnalysis, analysis);
  return true;
}

export function loadCareerGapAnalysis(): CareerGapAnalysis | null {
  const analysis = readSessionValue<Partial<CareerGapAnalysis>>(
    storageKeys.careerGapAnalysis,
  );
  if (!analysis) return null;
  if (
    analysis.calculationVersion !== "v1.0-deterministic" ||
    typeof analysis.targetRoleProfileId !== "string" ||
    !Array.isArray(analysis.abilityGaps) ||
    !Array.isArray(analysis.requiredAbilities) ||
    typeof analysis.summary !== "object" ||
    analysis.summary === null ||
    !isCareerGapAnalysisContext(analysis.analysisContext) ||
    typeof analysis.createdAt !== "string" ||
    typeof analysis.updatedAt !== "string"
  ) {
    console.warn("[CareerGap] 旧版 Gap 数据已忽略，请基于当前生效 JD 重新计算。");
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(storageKeys.careerGapAnalysis);
    }
    return null;
  }
  return analysis as CareerGapAnalysis;
}

export function saveGrowthRoadmap(roadmap: GrowthRoadmap): void {
  const previousRoadmap = loadGrowthRoadmap();
  if (
    previousRoadmap?.goalId !== roadmap.goalId ||
    previousRoadmap.currentStage !== roadmap.currentStage
  ) {
    window.sessionStorage.removeItem(storageKeys.dailyTasks);
  }
  writeSessionValue(storageKeys.growthRoadmap, roadmap);
}

export function saveCompletedCapabilities(
  capabilities: readonly CompletedCapability[],
): void {
  const byId = new Map<string, CompletedCapability>();
  for (const capability of [
    ...loadCompletedCapabilities(),
    ...capabilities,
  ]) {
    const previous = byId.get(capability.competencyId);
    if (!previous || previous.level < capability.level) {
      byId.set(capability.competencyId, capability);
    }
  }
  writeSessionValue(storageKeys.completedCapabilities, [...byId.values()]);
}

export function loadCompletedCapabilities(): CompletedCapability[] {
  const capabilities = readSessionValue<CompletedCapability[]>(
    storageKeys.completedCapabilities,
  );
  return Array.isArray(capabilities)
    ? capabilities.filter(
        (item) =>
          typeof item?.competencyId === "string" &&
          typeof item.competencyName === "string" &&
          typeof item.level === "string" &&
          typeof item.completedAt === "string" &&
          typeof item.acceptanceResult === "string",
      )
    : [];
}

export function loadGrowthRoadmap(): GrowthRoadmap | null {
  const roadmap = readSessionValue<Record<string, unknown>>(
    storageKeys.growthRoadmap,
  );
  if (
    roadmap?.roadmapVersion === "v1.0-deterministic" &&
    typeof roadmap.goalId === "string" &&
    typeof roadmap.targetRole === "string" &&
    typeof roadmap.currentStage === "string" &&
    typeof roadmap.createdAt === "string" &&
    typeof roadmap.currentDay === "number" &&
    typeof roadmap.duration === "object" &&
    roadmap.duration !== null &&
    typeof roadmap.durationAssessment === "object" &&
    roadmap.durationAssessment !== null &&
    Array.isArray(roadmap.stages) &&
    roadmap.stages.length > 0 &&
    Array.isArray(roadmap.verificationItems)
  ) {
    const migrated = {
      ...roadmap,
      schemaVersion: "v1.2-cycle-management",
      roadmapVersion: 1,
      roadmapStatus: "planning",
      stages: roadmap.stages.map((stage, index) => ({
        ...(stage as Record<string, unknown>),
        status: index === 0 ? "active" : "pending",
      })),
      completedStages: [],
      completedStageIds: [],
      completedCapabilities: [],
      adjustmentPolicy: { ...DEFAULT_ROADMAP_ADJUSTMENT_POLICY },
      adjustments: [],
      versionHistory: [],
      statusChangedAt: roadmap.createdAt,
      completedAt: null,
      completionReason: null,
    } as unknown as GrowthRoadmap;
    console.info("[GrowthRoadmap] 已将V1路线迁移为V1.2周期管理结构。");
    // 迁移结果立即写回，避免每次读取都重新迁移、把已确认的路线反复重置为 planning。
    persistMigratedValue(storageKeys.growthRoadmap, migrated);
    return migrated;
  }
  if (
    !roadmap ||
    roadmap.schemaVersion !== "v1.2-cycle-management" ||
    typeof roadmap.roadmapVersion !== "number" ||
    typeof roadmap.goalId !== "string" ||
    typeof roadmap.targetRole !== "string" ||
    typeof roadmap.currentStage !== "string" ||
    typeof roadmap.createdAt !== "string" ||
    typeof roadmap.currentDay !== "number" ||
    typeof roadmap.duration !== "object" ||
    roadmap.duration === null ||
    typeof roadmap.durationAssessment !== "object" ||
    roadmap.durationAssessment === null ||
    !Array.isArray(roadmap.stages) ||
    !Array.isArray(roadmap.completedStages) ||
    (roadmap.roadmapStatus !== "planning" &&
      roadmap.roadmapStatus !== "executing" &&
      roadmap.roadmapStatus !== "adjusting" &&
      roadmap.roadmapStatus !== "completed") ||
    !Array.isArray(roadmap.completedCapabilities) ||
    !Array.isArray(roadmap.adjustments) ||
    !Array.isArray(roadmap.versionHistory) ||
    !Array.isArray(roadmap.verificationItems)
  ) {
    if (roadmap) {
      console.warn(
        "[GrowthRoadmap] 无效路线数据已忽略，将按V1.2规则重新生成。",
      );
    }
    return null;
  }
  return roadmap as unknown as GrowthRoadmap;
}

export function saveDailyTasks(tasks: DailyTask[]): void {
  writeSessionValue(storageKeys.dailyTasks, tasks);
}

export function loadDailyTasks(): DailyTask[] | null {
  const tasks = readSessionValue<Array<Partial<DailyTask>>>(storageKeys.dailyTasks);
  if (!tasks || !Array.isArray(tasks)) return null;

  return tasks.flatMap((task, index) => {
    if (
      typeof task.taskId !== "string" ||
      typeof task.goalId !== "string" ||
      typeof task.stageId !== "string" ||
      typeof task.title !== "string" ||
      typeof task.description !== "string" ||
      (task.taskType !== "learning" &&
        task.taskType !== "practice" &&
        task.taskType !== "reflection") ||
      typeof task.estimatedTime !== "string" ||
      typeof task.verification !== "string"
    ) {
      return [];
    }

    const learningModeByType: Record<DailyTask["taskType"], LearningMode> = {
      learning: "qa",
      practice: "hands-on",
      reflection: "case-study",
    };
    const generationMode: TaskGenerationMode =
      task.generationMode === "more" || task.generationMode === "replacement"
        ? task.generationMode
        : "initial";
    const legacyFeedback = task.feedback as Record<string, unknown> | null;
    const legacyText = legacyFeedback
      ? [
          legacyFeedback.userNote,
          legacyFeedback.learningNote,
          legacyFeedback.encounteredProblems,
          legacyFeedback.submittedContent,
        ]
          .filter((value): value is string => typeof value === "string")
          .filter(Boolean)
          .join("；")
      : "";
    const storedArtifacts = Array.isArray(legacyFeedback?.artifacts)
      ? legacyFeedback.artifacts.flatMap((artifact) => {
          if (
            typeof artifact !== "object" ||
            artifact === null ||
            !("artifactId" in artifact) ||
            !("artifactType" in artifact) ||
            !("name" in artifact)
          ) {
            return [];
          }
          return [artifact];
        })
      : [];
    const feedback = legacyFeedback
      ? {
          artifacts:
            storedArtifacts.length > 0
              ? storedArtifacts
              : legacyText
                ? [
                    {
                      artifactId: `legacy-text-${task.taskId}`,
                      artifactType: "text" as const,
                      name: "历史文字反馈",
                      mimeType: "text/plain",
                      size: legacyText.length,
                      content: legacyText,
                    },
                  ]
                : [],
          submittedAt:
            typeof legacyFeedback.submittedAt === "string"
              ? legacyFeedback.submittedAt
              : new Date().toISOString(),
        }
      : null;
    const storedAnalysis =
      task.feedbackAnalysis &&
      typeof task.feedbackAnalysis === "object"
        ? (task.feedbackAnalysis as unknown as Record<string, unknown>)
        : null;
    const legacyCompletionStatus = legacyFeedback?.completionStatus;
    const completionAssessment: TaskCompletionStatus =
      storedAnalysis?.completionAssessment === "completed" ||
      storedAnalysis?.completionAssessment === "partial" ||
      storedAnalysis?.completionAssessment === "not-completed"
        ? storedAnalysis.completionAssessment
        : legacyCompletionStatus === "completed" ||
            legacyCompletionStatus === "partial"
          ? legacyCompletionStatus
          : "not-completed";
    const masteryStatus: TaskMasteryStatus =
      storedAnalysis?.masteryStatus === "mastered" ||
      storedAnalysis?.masteryStatus === "needs-support"
        ? storedAnalysis.masteryStatus
        : "developing";
    const feedbackAnalysis = storedAnalysis
      ? {
          ...task.feedbackAnalysis!,
          completionAssessment,
          completionEvaluation:
            typeof storedAnalysis.completionEvaluation === "string"
              ? storedAnalysis.completionEvaluation
              : "历史反馈已迁移到 Agent 自动评估结构。",
          masteryStatus,
          knowledgeSupplement: Array.isArray(
            storedAnalysis.knowledgeSupplement,
          )
            ? storedAnalysis.knowledgeSupplement.filter(
                (value): value is string => typeof value === "string",
              )
            : [],
          abilityChangeAssessment:
            typeof storedAnalysis.abilityChangeAssessment === "string"
              ? storedAnalysis.abilityChangeAssessment
              : "历史能力变化已保留。",
        }
      : null;

    return [{
      agentVersion:
        task.agentVersion === "v0.3.0-role-agnostic"
          ? "v0.3.0-role-agnostic" as const
          : task.agentVersion === "v0.2.2-product-sequence"
            ? "v0.2.2-product-sequence" as const
            : "legacy" as const,
      taskId: task.taskId,
      profileId: typeof task.profileId === "string" ? task.profileId : "",
      goalId: task.goalId,
      stageId: task.stageId,
      title: task.title,
      description: task.description,
      learningLevel:
        task.learningLevel === 0 ||
        task.learningLevel === 1 ||
        task.learningLevel === 2 ||
        task.learningLevel === 3 ||
        task.learningLevel === 4
          ? task.learningLevel
          : /Agent|项目实践/.test(task.title)
            ? 4
            : /案例|产品拆解/.test(task.title)
              ? 3
              : /Prompt/.test(task.title)
                ? 2
                : /Transformer|如何工作/.test(task.title)
                  ? 1
                  : 0,
      objective:
        typeof task.objective === "string"
          ? task.objective
          : `补齐${task.relatedAbilities?.[0] ?? "当前阶段"}能力差距。`,
      learningContent: Array.isArray(task.learningContent)
        ? task.learningContent.filter(
            (item): item is string => typeof item === "string",
          )
        : [task.description],
      practiceOutput:
        typeof task.practiceOutput === "string"
          ? task.practiceOutput
          : task.verification,
      taskType: task.taskType,
      learningMode: task.learningMode ?? learningModeByType[task.taskType],
      relatedAbilities: Array.isArray(task.relatedAbilities)
        ? task.relatedAbilities.filter((item): item is string => typeof item === "string")
        : [],
      relatedGaps: Array.isArray(task.relatedGaps)
        ? task.relatedGaps.filter((item): item is string => typeof item === "string")
        : [],
      recommendationReason:
        typeof task.recommendationReason === "string"
          ? task.recommendationReason
          : "基于当前成长阶段生成的基础任务。",
      estimatedTime: task.estimatedTime,
      status:
        task.status === "completed" ||
        task.status === "in-progress" ||
        task.status === "replaced"
          ? task.status
          : "pending",
      verification: task.verification,
      generationSource: task.generationSource === "deepseek" ? "deepseek" : "mock",
      generationMode,
      createdAt:
        typeof task.createdAt === "string"
          ? task.createdAt
          : new Date(Date.now() + index).toISOString(),
      feedback,
      feedbackAnalysis,
      completionNote:
        typeof task.completionNote === "string" ? task.completionNote : null,
    }];
  });
}

export function saveAbilityProgress(
  newProgresses: readonly AbilityProgress[],
): void {
  const progressKey = (progress: AbilityProgress) =>
    `${progress.profileId ?? "legacy"}:${progress.goalId ?? "legacy"}:${progress.abilityId}`;
  const progressByAbility = new Map(
    (loadAbilityProgress() ?? []).map((progress) => [
      progressKey(progress),
      progress,
    ]),
  );

  for (const progress of newProgresses) {
    const key = progressKey(progress);
    const existing = progressByAbility.get(key);
    progressByAbility.set(key, {
      ...progress,
      previousLevel: existing?.previousLevel ?? progress.previousLevel,
      evidence:
        existing && !existing.evidence.includes(progress.evidence)
          ? `${existing.evidence}；${progress.evidence}`
          : progress.evidence,
    });
  }

  writeSessionValue(storageKeys.abilityProgress, [...progressByAbility.values()]);
}

export function loadAbilityProgress(): AbilityProgress[] | null {
  return readSessionValue<AbilityProgress[]>(storageKeys.abilityProgress);
}

export function saveTaskHistory(history: TaskHistoryEntry[]): void {
  writeSessionValue(storageKeys.taskHistory, history);
}

export function loadTaskHistory(): TaskHistoryEntry[] {
  return readSessionValue<TaskHistoryEntry[]>(storageKeys.taskHistory) ?? [];
}

export function appendTaskHistory(entry: TaskHistoryEntry): TaskHistoryEntry[] {
  const history = [...loadTaskHistory(), entry];
  saveTaskHistory(history);
  return history;
}

export function saveLearningPreference(
  preference: LearningPreference,
): void {
  writeSessionValue(storageKeys.learningPreference, preference);
}

export function loadLearningPreference(): LearningPreference | null {
  return readSessionValue<LearningPreference>(storageKeys.learningPreference);
}

export function saveGrowthRecord(record: GrowthRecord): void {
  writeSessionValue(storageKeys.growthRecord, record);
}

export function loadGrowthRecord(): GrowthRecord | null {
  return readSessionValue<GrowthRecord>(storageKeys.growthRecord);
}

export function saveCareerAsset(asset: CareerAsset): void {
  const assets = loadCareerAssets();
  const existingIndex = assets.findIndex(
    (storedAsset) => storedAsset.assetId === asset.assetId,
  );
  const nextAssets =
    existingIndex >= 0
      ? assets.map((storedAsset, index) =>
          index === existingIndex ? asset : storedAsset,
        )
      : [...assets, asset];

  writeSessionValue(storageKeys.careerAssets, nextAssets);
}

export function loadCareerAssets(): CareerAsset[] {
  return readSessionValue<CareerAsset[]>(storageKeys.careerAssets) ?? [];
}

/**
 * 原样快照工作区在 sessionStorage 里的字节。
 * 用于“多键写入中途失败”的回滚：按原始字符串恢复，不重建数据、不丢键。
 */
export function captureCareerWorkspaceRaw(): Record<string, string | null> {
  const snapshot: Record<string, string | null> = {};
  if (typeof window === "undefined") return snapshot;
  for (const key of Object.values(storageKeys)) {
    snapshot[key] = window.sessionStorage.getItem(key);
  }
  return snapshot;
}

/**
 * 按快照恢复工作区；每个键独立尝试，某个键写失败不影响其它键，
 * 也绝不会因为一次失败把原本存在的键清空。
 */
export function restoreCareerWorkspaceRaw(
  snapshot: Record<string, string | null>,
): void {
  if (typeof window === "undefined") return;
  suppressWorkspaceChange = true;
  try {
    for (const [key, value] of Object.entries(snapshot)) {
      try {
        if (value === null) {
          window.sessionStorage.removeItem(key);
        } else {
          window.sessionStorage.setItem(key, value);
        }
      } catch {
        // 单个键恢复失败时保留原值，继续恢复其它键。
      }
    }
  } finally {
    suppressWorkspaceChange = false;
  }
  window.dispatchEvent(new Event(careerWorkspaceChangeEvent));
}

export function saveUnsupportedRoleRequest(
  request: UnsupportedRoleRequest,
): void {
  const existing = loadUnsupportedRoleRequests();
  const normalizedName = request.roleName.trim().toLocaleLowerCase();
  const next = existing.some(
    (item) => item.roleName.trim().toLocaleLowerCase() === normalizedName,
  )
    ? existing.map((item) =>
        item.roleName.trim().toLocaleLowerCase() === normalizedName
          ? { ...item, note: request.note, createdAt: request.createdAt }
          : item,
      )
    : [...existing, request];
  writeSessionValue(storageKeys.unsupportedRoleRequests, next);
}

export function loadUnsupportedRoleRequests(): UnsupportedRoleRequest[] {
  return (
    readSessionValue<UnsupportedRoleRequest[]>(
      storageKeys.unsupportedRoleRequests,
    ) ?? []
  );
}

export function saveCareerCoachConversation(
  conversation: CareerCoachConversation,
): void {
  writeSessionValue(storageKeys.careerCoachConversation, conversation);
}

export function loadCareerCoachConversation(
  profileId: string,
  goalId: string,
): CareerCoachConversation | null {
  const conversation = readSessionValue<CareerCoachConversation>(
    storageKeys.careerCoachConversation,
  );
  return conversation?.profileId === profileId &&
    conversation.goalId === goalId
    ? conversation
    : null;
}

function isCapabilityAssessmentSession(
  value: unknown,
): value is CapabilityAssessmentSession {
  if (typeof value !== "object" || value === null) return false;
  const session = value as Partial<CapabilityAssessmentSession>;
  return (
    typeof session.sessionId === "string" &&
    typeof session.targetRoleProfileId === "string" &&
    typeof session.profileId === "string" &&
    typeof session.goalId === "string" &&
    typeof session.scopeKey === "string" &&
    typeof session.questionSet === "object" &&
    session.questionSet !== null &&
    typeof session.answers === "object" &&
    session.answers !== null &&
    typeof session.currentIndex === "number" &&
    (session.status === "answering" ||
      session.status === "submitting" ||
      session.status === "analyzing" ||
      session.status === "completed") &&
    typeof session.sourceCalibrationAnalyzedAt === "string" &&
    (session.evaluation === null || typeof session.evaluation === "object") &&
    (session.completion === null || typeof session.completion === "object") &&
    (session.submittedAt === null || typeof session.submittedAt === "string") &&
    (session.completedAt === null || typeof session.completedAt === "string") &&
    typeof session.updatedAt === "string"
  );
}

export function saveCapabilityAssessmentSession(
  session: CapabilityAssessmentSession,
): void {
  writeSessionValue(storageKeys.capabilityAssessmentSession, session);
}

export function loadCapabilityAssessmentSession(): CapabilityAssessmentSession | null {
  const session = readSessionValue<unknown>(storageKeys.capabilityAssessmentSession);
  if (session === null) return null;
  if (!isCapabilityAssessmentSession(session)) {
    console.warn(
      "[CapabilityAssessment] 无效验证会话已忽略，将从新的验证题开始。",
    );
    return null;
  }
  return session;
}

export function clearCapabilityAssessmentSession(): void {
  window.sessionStorage.removeItem(storageKeys.capabilityAssessmentSession);
  if (!suppressWorkspaceChange) {
    window.dispatchEvent(new Event(careerWorkspaceChangeEvent));
  }
}
