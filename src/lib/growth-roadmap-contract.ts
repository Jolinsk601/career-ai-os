import type {
  GrowthRoadmap,
  GrowthRoadmapGenerationOptions,
  GrowthRoadmapInput,
} from "@/types/growth-roadmap";

export interface GrowthRoadmapGenerationRequest {
  input: GrowthRoadmapInput;
  options?: GrowthRoadmapGenerationOptions;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTargetDuration(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.value === "number" &&
    Number.isFinite(value.value) &&
    value.value > 0 &&
    (value.unit === "day" || value.unit === "month")
  );
}

function hasValidGapShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (
    typeof value.competencyId !== "string" ||
    typeof value.competencyName !== "string" ||
    (value.assessmentStatus !== "assessed" &&
      value.assessmentStatus !== "not_capable" &&
      value.assessmentStatus !== "unknown")
  ) {
    return false;
  }
  if (value.assessmentStatus === "unknown") {
    return (
      value.currentLevel === null &&
      value.gapLevel === null &&
      value.priority === null
    );
  }
  return (
    (value.gapLevel === "none" ||
      value.gapLevel === "small" ||
      value.gapLevel === "medium" ||
      value.gapLevel === "large") &&
    (value.priority === "P0" ||
      value.priority === "P1" ||
      value.priority === "P2" ||
      value.priority === "P3")
  );
}

export function parseGrowthRoadmapGenerationRequest(
  value: unknown,
): GrowthRoadmapGenerationRequest | null {
  if (!isRecord(value) || !isRecord(value.input)) return null;
  const input = value.input;
  if (
    typeof input.goalId !== "string" ||
    !isRecord(input.targetRole) ||
    typeof input.targetRole.roleName !== "string" ||
    (input.targetRole.templateGoalId !== undefined &&
      typeof input.targetRole.templateGoalId !== "string") ||
    (input.targetDuration !== undefined &&
      !isTargetDuration(input.targetDuration)) ||
    !Array.isArray(input.abilityAssessment) ||
    !Array.isArray(input.gapAnalysis) ||
    !input.gapAnalysis.every(hasValidGapShape) ||
    (input.completedCapabilities !== undefined &&
      (!Array.isArray(input.completedCapabilities) ||
        !input.completedCapabilities.every(
          (item) =>
            isRecord(item) &&
            typeof item.competencyId === "string" &&
            typeof item.competencyName === "string" &&
            typeof item.level === "string",
        ))) ||
    !isRecord(input.competencyDependencyGraph)
  ) {
    return null;
  }
  const graphValues = Object.values(input.competencyDependencyGraph);
  if (
    !graphValues.every(
      (item) =>
        Array.isArray(item) &&
        item.every((competencyId) => typeof competencyId === "string"),
    )
  ) {
    return null;
  }

  const options = value.options;
  if (
    options !== undefined &&
    (!isRecord(options) ||
      (options.durationChoice !== undefined &&
        options.durationChoice !== "user" &&
        options.durationChoice !== "estimated") ||
      (options.targetDuration !== undefined &&
        !isTargetDuration(options.targetDuration)) ||
      (options.roadmapStatus !== undefined &&
        options.roadmapStatus !== "planning" &&
        options.roadmapStatus !== "adjusting"))
  ) {
    return null;
  }
  return value as unknown as GrowthRoadmapGenerationRequest;
}

export function parseGrowthRoadmapResponse(
  value: unknown,
): GrowthRoadmap | null {
  if (
    !isRecord(value) ||
    value.schemaVersion !== "v1.2-cycle-management" ||
    typeof value.roadmapVersion !== "number" ||
    typeof value.goalId !== "string" ||
    typeof value.targetRole !== "string" ||
    typeof value.currentStage !== "string" ||
    !isRecord(value.duration) ||
    typeof value.duration.selectedDays !== "number" ||
    !isRecord(value.durationAssessment) ||
    !Array.isArray(value.stages) ||
    value.stages.length === 0 ||
    !Array.isArray(value.completedStages) ||
    (value.roadmapStatus !== "planning" &&
      value.roadmapStatus !== "executing" &&
      value.roadmapStatus !== "adjusting" &&
      value.roadmapStatus !== "completed") ||
    !Array.isArray(value.completedCapabilities) ||
    !Array.isArray(value.adjustments) ||
    !Array.isArray(value.versionHistory) ||
    !Array.isArray(value.verificationItems)
  ) {
    return null;
  }
  return value as unknown as GrowthRoadmap;
}
