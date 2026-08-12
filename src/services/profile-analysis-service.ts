import type { ProfileAnalysisInput } from "../types/career-analysis";
import type { UserProfile } from "../types/user-profile";

/**
 * Profile Analysis Agent 的稳定边界。
 * Mock 与未来 DeepSeek 实现都必须遵守该契约。
 */
export interface ProfileAnalysisService {
  analyzeUserProfile(input: ProfileAnalysisInput): Promise<UserProfile>;
}
