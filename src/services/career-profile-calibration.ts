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
    const payload = (await response.json()) as unknown;
    if (!response.ok) {
      if (response.status === 401) {
        throw new CareerProfileAuthenticationError();
      }
      if (
        response.status === 429 &&
        typeof payload === "object" &&
        payload !== null &&
        "error" in payload &&
        (payload.error === "DAILY_LIMIT_REACHED" ||
          payload.error === "TOKEN_BUDGET_EXCEEDED")
      ) {
        const message =
          "message" in payload && typeof payload.message === "string"
            ? payload.message
            : "今日AI分析次数已用完";
        throw new CareerProfileUsageLimitError(payload.error, message);
      }
      const message =
        typeof payload === "object" &&
        payload !== null &&
        "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : "职业画像分析失败。";
      throw new Error(message);
    }

    return parseCalibration(payload);
  }
}

export const careerProfileCalibrationService =
  new HttpCareerProfileCalibrationService();
