import { mockCareerGoalRecommendationService } from "./career-goal-recommendation-service";
import type { CareerGoalRecommendationService } from "./career-goal-recommendation-service";

/** 未来接入真实模型时，仅替换此处的服务提供者。 */
export const careerGoalRecommendationService: CareerGoalRecommendationService =
  mockCareerGoalRecommendationService;
