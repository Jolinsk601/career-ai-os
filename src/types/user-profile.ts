import type { AbilityTag } from "./ability";
import type { CareerState } from "./career-state";

export type ExperienceLevel =
  | "unknown"
  | "entry"
  | "junior"
  | "mid"
  | "senior"
  | "expert";

export type UserProfileStatus = "draft" | "analyzed";

/** 画像中与职业选择有关的偏好、节奏和现实边界。 */
export interface CareerPreference {
  interestDirections: string[];
  avoidedDirections: string[];
  incomeExpectation: string | null;
  targetPeriod: string | null;
  constraints: string[];
  /** 转型问卷「是否已有目标方向」；旧画像可能没有。 */
  targetDirectionStatus?: string | null;
}

/** 根据用户回答形成的可持续更新职业画像。 */
export interface UserProfile {
  id: string;
  /** 可选展示名；当前 Demo 未收集姓名时由界面使用“职引用户”。 */
  displayName?: string;
  careerState: CareerState;
  status: UserProfileStatus;
  headline: string;
  summary: string;
  currentRole: string | null;
  yearsOfExperience: number | null;
  experienceLevel: ExperienceLevel;
  industryExperience: string[];
  abilityTags: AbilityTag[];
  strengths: string[];
  weaknesses: string[];
  careerPreference: CareerPreference;
  /** 0-1，表示当前问答证据对画像结论的支撑程度。 */
  confidence: number;
  /** 兼容既有消费者；新代码优先读取 careerPreference。 */
  interests: string[];
  careerValues: string[];
  constraints: string[];
  sourceAnswerIds: string[];
  createdAt: string;
  updatedAt: string;
}
