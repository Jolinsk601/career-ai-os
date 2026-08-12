import { mockProfileAnalysisService } from "./mock-profile-analysis-service";
import type { ProfileAnalysisService } from "./profile-analysis-service";

/**
 * 调用方只依赖此实例。未来接入 DeepSeek 时，仅替换这里的实现。
 */
export const profileAnalysisService: ProfileAnalysisService =
  mockProfileAnalysisService;
