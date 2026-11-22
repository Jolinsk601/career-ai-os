import type { AbilityProfile } from "./ability-profile";
import type { CareerGapAnalysis } from "./career-analysis";
import type { CareerAsset } from "./career-asset";
import type { CareerGoal } from "./career-goal";
import type { DailyTask, TaskGenerationSource } from "./daily-task";
import type { GrowthRoadmap, GrowthRoadmapStage } from "./growth-roadmap";
import type { GrowthRecord, TaskHistoryEntry } from "./task-agent";
import type { UserProfile } from "./user-profile";

export type CareerCoachScenario =
  | "career-goal"
  | "roadmap"
  | "task-adjustment"
  | "ability-explanation"
  | "general";

export interface CareerCoachContext {
  profileId: string;
  goalId: string;
  userProfile: UserProfile;
  targetRole: CareerGoal;
  targetDuration: {
    days: number;
    intensity: GrowthRoadmap["intensity"];
    assessment: string;
  };
  abilityProfile: AbilityProfile;
  gapAnalysis: CareerGapAnalysis;
  roadmap: GrowthRoadmap;
  currentStage: GrowthRoadmapStage;
  currentTasks: DailyTask[];
  taskHistory: TaskHistoryEntry[];
  growthRecord: GrowthRecord;
  careerAssets: CareerAsset[];
  generatedAt: string;
}

export interface CareerCoachAction {
  label: string;
  href: "/career-goals" | "/growth-roadmap" | "/daily-tasks" | "/ability-growth" | "/career-assets";
}

/** 这条问题属于：职业规划类 / AI 知识类 / 两者都有 */
export type CareerCoachAnswerType = "career" | "knowledge" | "mixed";

/** 知识库对知识类问题的覆盖程度 */
export type CareerCoachKnowledgeCoverage = "full" | "partial" | "none";

/** 回答引用的知识卡（只包含本次确实检索到、并且模型声明用到的） */
export interface CareerCoachKnowledgeSource {
  id: string;
  title: string;
  /** 检索相似度，0-1 */
  score: number;
}

export interface CareerCoachReply {
  content: string;
  scenario: CareerCoachScenario;
  suggestedActions: CareerCoachAction[];
  source: TaskGenerationSource;
  answerType?: CareerCoachAnswerType;
  knowledgeCoverage?: CareerCoachKnowledgeCoverage;
  knowledgeSources?: CareerCoachKnowledgeSource[];
}

export interface CareerCoachMessage {
  messageId: string;
  role: "user" | "assistant";
  content: string;
  scenario: CareerCoachScenario | null;
  source: TaskGenerationSource | null;
  suggestedActions: CareerCoachAction[];
  createdAt: string;
  answerType?: CareerCoachAnswerType;
  knowledgeCoverage?: CareerCoachKnowledgeCoverage;
  knowledgeSources?: CareerCoachKnowledgeSource[];
}

export interface CareerCoachConversation {
  profileId: string;
  goalId: string;
  messages: CareerCoachMessage[];
  updatedAt: string;
}
