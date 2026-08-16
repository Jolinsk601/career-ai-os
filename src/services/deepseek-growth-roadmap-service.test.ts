import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createJiti } from "jiti";
import type {
  AIProvider,
  GenerateJsonRequest,
} from "@/providers/ai-provider";
import type { GrowthRoadmap } from "@/types/growth-roadmap";

const prerequisiteNote = "建议先确认Agent设计能力前置能力的证据情况。";

async function loadGrowthRoadmapService(): Promise<
  typeof import("./deepseek-growth-roadmap-service").DeepSeekGrowthRoadmapService
> {
  const tempDirectory = mkdtempSync(
    path.join(os.tmpdir(), "careeros-roadmap-service-test-"),
  );
  try {
    const serverOnlyStub = path.join(tempDirectory, "server-only.mjs");
    const aiGatewayStub = path.join(tempDirectory, "ai-gateway.mjs");
    writeFileSync(serverOnlyStub, "export default {};\n");
    writeFileSync(
      aiGatewayStub,
      "export const aiGatewayProvider = {};\n",
    );

    const jiti = createJiti(import.meta.url, {
      tsconfigPaths: true,
      alias: {
        "server-only": serverOnlyStub,
        "@/services/ai-gateway": aiGatewayStub,
      },
    });
    const loadedServiceModule = (await jiti.import(
      "../services/deepseek-growth-roadmap-service.ts",
    )) as typeof import("./deepseek-growth-roadmap-service");
    return loadedServiceModule.DeepSeekGrowthRoadmapService;
  } finally {
    rmSync(tempDirectory, { recursive: true, force: true });
  }
}

const DeepSeekGrowthRoadmapService = await loadGrowthRoadmapService();

const roadmapFixture: GrowthRoadmap = {
  schemaVersion: "v1.2-cycle-management",
  roadmapVersion: 1,
  goalId: "goal-1",
  targetRole: "AI产品经理",
  currentStage: "stage-1",
  duration: {
    estimatedRange: { min: 60, max: 120 },
    selectedDays: 90,
    mode: "standard",
    source: "user_input",
  },
  durationAssessment: {
    status: "reasonable",
    estimatedRange: { min: 60, max: 120 },
    riskMessage: "",
  },
  stages: [
    {
      stageId: "stage-1",
      title: "AI工作流设计提升",
      duration: { startDay: 1, endDay: 30 },
      objective: "旧目标",
      relatedCompetencies: ["ai-workflow-design"],
      tasks: ["旧任务"],
      completionCriteria: ["旧标准"],
      prerequisiteVerificationNotes: [prerequisiteNote],
      status: "active",
      stageName: "AI工作流设计提升",
      startDay: 1,
      endDay: 30,
      plannedTaskCount: 1,
      requiredAbilities: ["AI工作流设计能力"],
      relatedGaps: ["ai-workflow-design"],
      milestone: "完成实践",
    },
  ],
  completedStages: [],
  verificationItems: [
    {
      competencyId: "agent-design",
      competencyName: "Agent设计能力",
      targetLevel: "Lv2",
      suggestedAction: "补充 Agent 项目证据",
    },
  ],
  narrativeSource: "fallback",
  roadmapStatus: "planning",
  completedStageIds: [],
  completedCapabilities: [],
  adjustmentPolicy: { windowDays: 7, maxAdjustments: 2 },
  adjustments: [],
  versionHistory: [],
  statusChangedAt: "2026-01-01T00:00:00.000Z",
  completedAt: null,
  completionReason: null,
  currentDay: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  targetDurationDays: 90,
  requestedDurationDays: 90,
  recommendedDurationDays: 90,
  intensity: "standard",
  estimatedDuration: "90天",
};

function createNarrative(objective: string, tasks: string[]) {
  return {
    riskMessage: "保持阶段性检查点。",
    stages: [
      {
        stageId: "stage-1",
        objective,
        tasks,
        completionCriteria: ["形成一项可追溯的能力证据"],
      },
    ],
  };
}

const requests: GenerateJsonRequest[] = [];
let nextNarrative = createNarrative(
  "围绕AI工作流设计完成一次可验证实践。",
  ["完成一项岗位情境实践"],
);
const mockProvider: AIProvider = {
  async generateJson(request) {
    requests.push(request);
    return nextNarrative;
  },
};

test("AI不点名前置能力时，确定性提醒仍会追加", async () => {
  requests.length = 0;
  nextNarrative = createNarrative(
    "围绕AI工作流设计完成一次可验证实践。",
    ["完成一项岗位情境实践"],
  );

  const result = await new DeepSeekGrowthRoadmapService(mockProvider).enhance(
    roadmapFixture,
    [],
  );

  assert.equal(requests.length, 1);
  const promptPayload = JSON.parse(requests[0].userPrompt) as {
    stages: Array<Record<string, unknown>>;
    verificationItems: unknown[];
  };
  const promptStage = promptPayload.stages.find(
    (stage) => stage.stageId === "stage-1",
  );
  if (!promptStage) throw new Error("测试 Prompt 缺少 stage-1。");
  assert.equal("prerequisiteVerificationNotes" in promptStage, false);
  assert.equal("unknownPrerequisiteNotes" in promptStage, false);
  assert.doesNotMatch(JSON.stringify(promptStage), /建议先确认Agent设计能力/);
  assert.deepEqual(promptPayload.verificationItems, roadmapFixture.verificationItems);
  assert.match(
    requests[0].systemPrompt,
    /前置验证提醒会由确定性代码在结果合并阶段追加/,
  );

  assert.equal(result.narrativeSource, "deepseek");
  assert.ok(result.stages[0].objective.includes(prerequisiteNote));
  assert.ok(result.stages[0].tasks.includes(prerequisiteNote));
});

test("AI点名未验证能力时，mentionsVerificationAbility 仍会阻断结果", async () => {
  requests.length = 0;
  nextNarrative = createNarrative(
    "需要提升Agent设计能力。",
    ["学习Agent设计能力并完成练习"],
  );

  await assert.rejects(
    new DeepSeekGrowthRoadmapService(mockProvider).enhance(
      roadmapFixture,
      [],
    ),
    /待验证能力/,
  );
});
