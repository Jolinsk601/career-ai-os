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

export interface CareerCoachReply {
  content: string;
  scenario: CareerCoachScenario;
  suggestedActions: CareerCoachAction[];
  source: TaskGenerationSource;
}

export interface CareerCoachMessage {
  messageId: string;
  role: "user" | "assistant";
  content: string;
  scenario: CareerCoachScenario | null;
  source: TaskGenerationSource | null;
  suggestedActions: CareerCoachAction[];
  createdAt: string;
}

export interface CareerCoachConversation {
  profileId: string;
  goalId: string;
  messages: CareerCoachMessage[];
  updatedAt: string;
}
