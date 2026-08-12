import { mockAbilityGrowthService } from "./ability-growth-service";
import type { AbilityGrowthService } from "./ability-growth-service";

/** 未来接入真实模型时，仅替换此处的服务提供者。 */
export const abilityGrowthService: AbilityGrowthService =
  mockAbilityGrowthService;
