import { careerGapAnalysisV1Service } from "./career-gap-analysis-service";
import type { CareerGapAnalysisService } from "./career-gap-analysis-service";

/** Gap 等级与优先级始终使用确定性 V1；DeepSeek 只提供解释。 */
export const careerGapAnalysisService: CareerGapAnalysisService =
  careerGapAnalysisV1Service;
