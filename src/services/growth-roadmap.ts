import { httpGrowthRoadmapService } from "./http-growth-roadmap-service";
import type { GrowthRoadmapService } from "./growth-roadmap-service";

/** 页面调用保持不变；HTTP层只增强文案，网络失败时返回确定性结果。 */
export const growthRoadmapService: GrowthRoadmapService =
  httpGrowthRoadmapService;
