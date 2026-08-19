import { deterministicCareerGoalAnalysisService } from "./career-goal-analysis-service";
import type { CareerGoalAnalysisService } from "./career-goal-analysis-service";

/** 未来接入 DeepSeek 自然语言解释层时，仅替换此处的服务提供者。 */
export const careerGoalAnalysisService: CareerGoalAnalysisService =
  deterministicCareerGoalAnalysisService;
