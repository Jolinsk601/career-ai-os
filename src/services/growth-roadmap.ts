import { mockGrowthRoadmapService } from "./growth-roadmap-service";
import type { GrowthRoadmapService } from "./growth-roadmap-service";

/** 未来接入真实模型时，仅替换此处的服务提供者。 */
export const growthRoadmapService: GrowthRoadmapService =
  mockGrowthRoadmapService;
