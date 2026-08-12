import { mockCareerGapAnalysisService } from "./career-gap-analysis-service";
import type { CareerGapAnalysisService } from "./career-gap-analysis-service";

/** 未来接入真实模型时，仅替换此处的服务提供者。 */
export const careerGapAnalysisService: CareerGapAnalysisService =
  mockCareerGapAnalysisService;
