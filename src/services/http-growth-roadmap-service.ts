import {
  parseGrowthRoadmapResponse,
  type GrowthRoadmapGenerationRequest,
} from "@/lib/growth-roadmap-contract";
import {
  parseReassessmentReadiness,
  setGeneratedReadiness,
} from "@/lib/reassessment-readiness";
import type {
  GrowthRoadmap,
  GrowthRoadmapGenerationOptions,
  GrowthRoadmapInput,
} from "@/types/growth-roadmap";

import {
  deterministicGrowthRoadmapService,
  type GrowthRoadmapService,
} from "./growth-roadmap-service";

function getResponseErrorMessage(payload: unknown, status: number): string {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "string" &&
    payload.error.trim()
  ) {
    return payload.error;
  }
  return `Growth Roadmap API请求失败（HTTP ${status}）。`;
}

/** 浏览器侧适配器；网络不可用时才使用本地确定性结果，业务错误必须原样抛出。 */
export class HttpGrowthRoadmapService implements GrowthRoadmapService {
  async generateGrowthRoadmap(
    input: GrowthRoadmapInput,
    options: GrowthRoadmapGenerationOptions = {},
  ): Promise<GrowthRoadmap> {
    const request: GrowthRoadmapGenerationRequest = { input, options };
    let response: Response;
    try {
      response = await fetch("/api/growth-roadmap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
    } catch (error) {
      console.warn("[GrowthRoadmap] 网络请求不可用，使用确定性结果。", error);
      return deterministicGrowthRoadmapService.generateGrowthRoadmap(
        input,
        options,
      );
    }

    let payload: unknown;
    try {
      payload = (await response.json()) as unknown;
    } catch {
      if (!response.ok) {
        throw new Error(`Growth Roadmap API请求失败（HTTP ${response.status}）。`);
      }
      throw new Error("Growth Roadmap API返回的不是有效JSON。");
    }
    if (!response.ok) {
      throw new Error(getResponseErrorMessage(payload, response.status));
    }
    const roadmap = parseGrowthRoadmapResponse(payload);
    if (!roadmap) throw new Error("Growth Roadmap API返回结构无效。");
    if (typeof payload === "object" && payload !== null) {
      setGeneratedReadiness(
        parseReassessmentReadiness(
          (payload as { reassessmentReadiness?: unknown }).reassessmentReadiness,
        ),
      );
    }
    return roadmap;
  }
}

export const httpGrowthRoadmapService = new HttpGrowthRoadmapService();
