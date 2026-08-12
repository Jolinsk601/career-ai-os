import { mockCareerProfileCalibrationService } from "./career-profile-calibration-service";
import type { CareerProfileCalibrationService } from "./career-profile-calibration-service";

/** 页面依赖稳定接口；后续接入真实简历解析与 LLM 时只替换 Provider。 */
export const careerProfileCalibrationService: CareerProfileCalibrationService =
  mockCareerProfileCalibrationService;
