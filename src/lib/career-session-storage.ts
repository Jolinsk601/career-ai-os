import type { AbilityProgress } from "@/types/ability-progress";
import type { CareerAsset } from "@/types/career-asset";
import type { CareerCoachConversation } from "@/types/career-coach";
import type { CareerGapAnalysis } from "@/types/career-analysis";
import type { CareerGoal } from "@/types/career-goal";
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
import type { GrowthRoadmap } from "@/types/growth-roadmap";
import type {
  GrowthRecord,
  LearningPreference,
  TaskHistoryEntry,
} from "@/types/task-agent";
import type { UserProfile } from "@/types/user-profile";

const storageKeys = {
  userProfile: "career-ai-os:user-profile:v1",
  selectedCareerGoal: "career-ai-os:selected-career-goal:v1",
  careerGapAnalysis: "career-ai-os:career-gap-analysis:v1",
  growthRoadmap: "career-ai-os:growth-roadmap:v1",
  dailyTasks: "career-ai-os:daily-tasks:v1",
  abilityProgress: "career-ai-os:ability-progress:v1",
  resumeProfileDraft: "career-ai-os:resume-profile-draft:v1",
  careerProfileCalibration: "career-ai-os:career-profile-calibration:v1",
  taskHistory: "career-ai-os:task-history:v2",
  learningPreference: "career-ai-os:learning-preference:v2",
  growthRecord: "career-ai-os:growth-record:v2",
  careerAssets: "career-ai-os:career-assets:v1",
  careerCoachConversation: "career-ai-os:career-coach-conversation:v1",
} as const;

const downstreamStorageKeys = [
  storageKeys.selectedCareerGoal,
  storageKeys.careerGapAnalysis,
  storageKeys.growthRoadmap,
  storageKeys.dailyTasks,
  storageKeys.abilityProgress,
  storageKeys.resumeProfileDraft,
  storageKeys.careerProfileCalibration,
  storageKeys.taskHistory,
  storageKeys.learningPreference,
  storageKeys.growthRecord,
  storageKeys.careerAssets,
  storageKeys.careerCoachConversation,
] as const;

function removeSessionValues(keys: readonly string[]): void {
  for (const key of keys) window.sessionStorage.removeItem(key);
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
    window.sessionStorage.getItem(storageKeys.resumeProfileDraft),
    window.sessionStorage.getItem(storageKeys.careerProfileCalibration),
    window.sessionStorage.getItem(storageKeys.careerGapAnalysis),
    window.sessionStorage.getItem(storageKeys.growthRoadmap),
    window.sessionStorage.getItem(storageKeys.dailyTasks),
    window.sessionStorage.getItem(storageKeys.taskHistory),
    window.sessionStorage.getItem(storageKeys.learningPreference),
    window.sessionStorage.getItem(storageKeys.growthRecord),
    window.sessionStorage.getItem(storageKeys.careerAssets),
    window.sessionStorage.getItem(storageKeys.careerCoachConversation),
  ]);
}

export function saveUserProfile(profile: UserProfile): void {
  const previousProfile = loadUserProfile();
  if (previousProfile && previousProfile.id !== profile.id) {
    removeSessionValues(downstreamStorageKeys);
  }
  window.sessionStorage.setItem(storageKeys.userProfile, JSON.stringify(profile));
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
      storageKeys.careerGapAnalysis,
      storageKeys.growthRoadmap,
      storageKeys.dailyTasks,
      storageKeys.abilityProgress,
      storageKeys.careerProfileCalibration,
      storageKeys.taskHistory,
      storageKeys.learningPreference,
      storageKeys.growthRecord,
      storageKeys.careerAssets,
      storageKeys.careerCoachConversation,
    ]);
  }
  window.sessionStorage.setItem(
    storageKeys.selectedCareerGoal,
    JSON.stringify(goal),
  );
}

export function loadSelectedCareerGoal(): CareerGoal | null {
  return readSessionValue<CareerGoal>(storageKeys.selectedCareerGoal);
}

export function saveResumeProfileDraft(draft: ResumeProfileDraft): void {
  window.sessionStorage.removeItem(storageKeys.careerProfileCalibration);
  window.sessionStorage.removeItem(storageKeys.careerGapAnalysis);
  window.sessionStorage.removeItem(storageKeys.growthRoadmap);
  window.sessionStorage.removeItem(storageKeys.dailyTasks);
  window.sessionStorage.setItem(
    storageKeys.resumeProfileDraft,
    JSON.stringify(draft),
  );
}

export function loadResumeProfileDraft(): ResumeProfileDraft | null {
  return readSessionValue<ResumeProfileDraft>(storageKeys.resumeProfileDraft);
}

export function saveCareerProfileCalibration(
  calibration: CareerProfileCalibration,
): void {
  window.sessionStorage.setItem(
    storageKeys.careerProfileCalibration,
    JSON.stringify(calibration),
  );
}

export function loadCareerProfileCalibration(): CareerProfileCalibration | null {
  return readSessionValue<CareerProfileCalibration>(
    storageKeys.careerProfileCalibration,
  );
}

export function saveCareerGapAnalysis(analysis: CareerGapAnalysis): void {
  window.sessionStorage.setItem(
    storageKeys.careerGapAnalysis,
    JSON.stringify(analysis),
  );
}

export function loadCareerGapAnalysis(): CareerGapAnalysis | null {
  return readSessionValue<CareerGapAnalysis>(storageKeys.careerGapAnalysis);
}

export function saveGrowthRoadmap(roadmap: GrowthRoadmap): void {
  const previousRoadmap = loadGrowthRoadmap();
  if (
    previousRoadmap?.goalId !== roadmap.goalId ||
    previousRoadmap.currentStage !== roadmap.currentStage
  ) {
    window.sessionStorage.removeItem(storageKeys.dailyTasks);
  }
  window.sessionStorage.setItem(
    storageKeys.growthRoadmap,
    JSON.stringify(roadmap),
  );
}

export function loadGrowthRoadmap(): GrowthRoadmap | null {
  const roadmap = readSessionValue<Partial<GrowthRoadmap>>(
    storageKeys.growthRoadmap,
  );
  if (
    !roadmap ||
    typeof roadmap.goalId !== "string" ||
    typeof roadmap.targetRole !== "string" ||
    typeof roadmap.currentStage !== "string" ||
    !Array.isArray(roadmap.stages)
  ) {
    return null;
  }
  const rawStages = roadmap.stages;

  const targetDurationDays =
    typeof roadmap.targetDurationDays === "number"
      ? roadmap.targetDurationDays
      : 90;
  const stageDuration = Math.max(
    1,
    Math.floor(targetDurationDays / Math.max(1, rawStages.length)),
  );
  const stages = rawStages.map((stage, index) => {
    const startDay =
      typeof stage.startDay === "number"
        ? stage.startDay
        : index * stageDuration + 1;
    const endDay =
      typeof stage.endDay === "number"
        ? stage.endDay
        : index === rawStages.length - 1
          ? targetDurationDays
          : Math.min(targetDurationDays, (index + 1) * stageDuration);
    return {
      ...stage,
      startDay,
      endDay,
      plannedTaskCount:
        typeof stage.plannedTaskCount === "number"
          ? stage.plannedTaskCount
          : Math.min(12, Math.max(3, Math.ceil((endDay - startDay + 1) / 4))),
    };
  });

  return {
    goalId: roadmap.goalId,
    targetRole: roadmap.targetRole,
    currentStage: roadmap.currentStage,
    stages,
    targetDurationDays,
    requestedDurationDays:
      typeof roadmap.requestedDurationDays === "number"
        ? roadmap.requestedDurationDays
        : targetDurationDays,
    recommendedDurationDays:
      typeof roadmap.recommendedDurationDays === "number"
        ? roadmap.recommendedDurationDays
        : targetDurationDays,
    intensity:
      roadmap.intensity === "high-intensity" ? "high-intensity" : "standard",
    durationAssessment:
      typeof roadmap.durationAssessment === "string"
        ? roadmap.durationAssessment
        : "当前路线已按目标周期完成阶段规划。",
    currentDay:
      typeof roadmap.currentDay === "number" ? roadmap.currentDay : 1,
    estimatedDuration:
      typeof roadmap.estimatedDuration === "string"
        ? roadmap.estimatedDuration
        : `${targetDurationDays}天`,
    createdAt:
      typeof roadmap.createdAt === "string"
        ? roadmap.createdAt
        : new Date().toISOString(),
  };
}

export function saveDailyTasks(tasks: DailyTask[]): void {
  window.sessionStorage.setItem(storageKeys.dailyTasks, JSON.stringify(tasks));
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
        task.agentVersion === "v0.2.2-product-sequence"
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

  window.sessionStorage.setItem(
    storageKeys.abilityProgress,
    JSON.stringify([...progressByAbility.values()]),
  );
}

export function loadAbilityProgress(): AbilityProgress[] | null {
  return readSessionValue<AbilityProgress[]>(storageKeys.abilityProgress);
}

export function saveTaskHistory(history: TaskHistoryEntry[]): void {
  window.sessionStorage.setItem(storageKeys.taskHistory, JSON.stringify(history));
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
  window.sessionStorage.setItem(
    storageKeys.learningPreference,
    JSON.stringify(preference),
  );
}

export function loadLearningPreference(): LearningPreference | null {
  return readSessionValue<LearningPreference>(storageKeys.learningPreference);
}

export function saveGrowthRecord(record: GrowthRecord): void {
  window.sessionStorage.setItem(
    storageKeys.growthRecord,
    JSON.stringify(record),
  );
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

  window.sessionStorage.setItem(
    storageKeys.careerAssets,
    JSON.stringify(nextAssets),
  );
}

export function loadCareerAssets(): CareerAsset[] {
  return readSessionValue<CareerAsset[]>(storageKeys.careerAssets) ?? [];
}

export function saveCareerCoachConversation(
  conversation: CareerCoachConversation,
): void {
  window.sessionStorage.setItem(
    storageKeys.careerCoachConversation,
    JSON.stringify(conversation),
  );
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
