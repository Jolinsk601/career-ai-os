import { describeAiError, readAiClientError } from "@/lib/ai-client-error";
import type { CareerProfileCalibration } from "@/types/career-profile";

import type { CareerProfileCalibrationService } from "./career-profile-calibration-service";

export class CareerProfileUsageLimitError extends Error {
  constructor(
    public readonly code: "DAILY_LIMIT_REACHED" | "TOKEN_BUDGET_EXCEEDED",
    message: string,
  ) {
    super(message);
    this.name = "CareerProfileUsageLimitError";
  }
}

export class CareerProfileAuthenticationError extends Error {
  constructor() {
    super("需要登录才能进行简历分析");
    this.name = "CareerProfileAuthenticationError";
  }
}

function parseCalibration(value: unknown): CareerProfileCalibration {
  if (
    typeof value !== "object" ||
    value === null ||
    !("calibration" in value)
  ) {
    throw new Error("职业画像分析响应无效。");
  }

  const calibration = value.calibration;
  if (
    typeof calibration !== "object" ||
    calibration === null ||
    !("calculationVersion" in calibration) ||
    calibration.calculationVersion !== "v1.0-competency-engine" ||
    !("experienceFacts" in calibration) ||
    !Array.isArray(calibration.experienceFacts) ||
    !("abilityAssessments" in calibration) ||
    !Array.isArray(calibration.abilityAssessments)
  ) {
    throw new Error("职业画像分析响应缺少 Competency Engine 结果。");
  }

  return calibration as CareerProfileCalibration;
}

/** 浏览器适配器：简历与画像上下文交给服务端 Agent 链路处理。 */
class HttpCareerProfileCalibrationService
  implements CareerProfileCalibrationService
{
  async calibrateCareerProfile(
    initialProfile: Parameters<CareerProfileCalibrationService["calibrateCareerProfile"]>[0],
    selectedCareerGoal: Parameters<CareerProfileCalibrationService["calibrateCareerProfile"]>[1],
    resume: Parameters<CareerProfileCalibrationService["calibrateCareerProfile"]>[2],
    file?: File | null,
  ): Promise<CareerProfileCalibration> {
    const formData = new FormData();
    formData.set("initialProfile", JSON.stringify(initialProfile));
    formData.set("selectedCareerGoal", JSON.stringify(selectedCareerGoal));
    formData.set("resume", JSON.stringify(resume));
    if (file) formData.set("resumeFile", file);

    const response = await fetch("/api/career-profile/analyze", {
      method: "POST",
      body: formData,
    });
    if (!response.ok) {
      if (response.status === 401) {
        throw new CareerProfileAuthenticationError();
      }
      const aiError = await readAiClientError(response);
      if (
        aiError.code === "DAILY_LIMIT_REACHED" ||
        aiError.code === "TOKEN_BUDGET_EXCEEDED"
      ) {
        throw new CareerProfileUsageLimitError(
          aiError.code,
          describeAiError(aiError).message,
        );
      }
      if (aiError.code === "UNAUTHORIZED" || aiError.code === "LOGIN_REQUIRED") {
        throw new CareerProfileAuthenticationError();
      }
      throw new Error(describeAiError(aiError).message);
    }

    return parseCalibration((await response.json()) as unknown);
  }
}

export const careerProfileCalibrationService =
  new HttpCareerProfileCalibrationService();
