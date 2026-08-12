import { httpCareerCoachService } from "./http-career-coach-service";
import type { CareerCoachService } from "./career-coach-service";

/** Career Coach Agent：读取完整职业上下文并提供建议，不直接修改业务状态。 */
export const careerCoachAgent: CareerCoachService = httpCareerCoachService;
