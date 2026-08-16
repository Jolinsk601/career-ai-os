import assert from "node:assert/strict";
import test from "node:test";

import {
  assessGrowthDuration,
  buildDeterministicGrowthRoadmap,
  planCompetencyDependencies,
  resolveRoadmapDuration,
  splitRoadmapGaps,
} from "../src/lib/growth-roadmap-planning.ts";
import {
  acceptCurrentRoadmapStage,
  beginRoadmapAdjustment,
  cancelRoadmapAdjustment,
  confirmRoadmapAdjustment,
  endRoadmapEarly,
  shouldWarnAboutRoadmapAdjustment,
  startRoadmapExecution,
} from "../src/services/growth-roadmap-lifecycle-service.ts";

function gap({
  id,
  name = id,
  status = "assessed",
  gapLevel = "medium",
  priority = "P1",
}) {
  const unknown = status === "unknown";
  return {
    competencyId: id,
    competencyName: name,
    ability: name,
    requirementType: "required",
    currentLevel: unknown ? null : "Lv1",
    targetLevel: "Lv3",
    assessmentStatus: status,
    levelDiff: unknown ? null : 2,
    gapLevel: unknown ? null : gapLevel,
    priorityScore: unknown ? null : 8,
    priority: unknown ? null : priority,
    evidence: [],
    evidenceText: [],
    jdEvidenceCriteria: [],
    jdReasoning: "岗位要求",
    reasoning: null,
    evidenceSummary: null,
    improvementStrategy: null,
    explanationSource: "fallback",
  };
}

function input(gaps, graph, targetDuration) {
  return {
    goalId: "goal-test",
    targetRole: { roleName: "AI产品经理" },
    ...(targetDuration ? { targetDuration } : {}),
    abilityAssessment: [],
    gapAnalysis: gaps,
    competencyDependencyGraph: graph,
  };
}

test("Case 1：90天覆盖60天估算时为标准模式", () => {
  const assessment = assessGrowthDuration(90, 60);
  assert.equal(assessment.status, "reasonable");
  assert.equal(resolveRoadmapDuration(90, assessment).mode, "standard");
});

test("Case 2：20天低于90天一半时进入冲刺模式", () => {
  const assessment = assessGrowthDuration(20, 90);
  const duration = resolveRoadmapDuration(20, assessment, "user");
  assert.equal(assessment.status, "too_short");
  assert.equal(duration.mode, "sprint");
  assert.match(assessment.riskMessage, /无法覆盖完整岗位能力模型/);
});

test("Case 3：冲刺用户选择估算周期后回到标准模式", () => {
  const assessment = assessGrowthDuration(20, 90);
  const duration = resolveRoadmapDuration(20, assessment, "estimated");
  assert.equal(duration.selectedDays, 90);
  assert.equal(duration.mode, "standard");
  assert.equal(duration.source, "system_estimate");
});

test("Case 4：无目标周期时使用系统估算且不阻塞", () => {
  const roadmap = buildDeterministicGrowthRoadmap(
    input([], { "product-design": [] }),
  );
  assert.equal(roadmap.duration.source, "system_estimate");
  assert.equal(roadmap.duration.selectedDays, 30);
  assert.equal(roadmap.stages.length, 1);
});

test("Case 5：Unknown只进入待验证清单，不进入阶段和周期", () => {
  const assessed = gap({ id: "llm-application", gapLevel: "medium" });
  const unknown = gap({ id: "agent-design", status: "unknown" });
  const roadmap = buildDeterministicGrowthRoadmap(
    input(
      [assessed, unknown],
      { "llm-application": [], "agent-design": ["llm-application"] },
      { value: 90, unit: "day" },
    ),
  );
  assert.deepEqual(
    roadmap.verificationItems.map((item) => item.competencyId),
    ["agent-design"],
  );
  assert.equal(
    roadmap.stages.some((stage) =>
      stage.relatedCompetencies.includes("agent-design"),
    ),
    false,
  );
  assert.equal(roadmap.duration.estimatedRange.min, 21);
});

test("Case 6：不存在的prerequisite被忽略并记录警告", () => {
  const warnings = [];
  const plan = planCompetencyDependencies(
    [gap({ id: "product-design" })],
    [],
    { "product-design": ["missing-competency"] },
    { warn: (message) => warnings.push(message), error: () => {} },
  );
  assert.equal(plan.ignoredPrerequisites.length, 1);
  assert.equal(warnings.length, 1);
  assert.equal(plan.layers.length, 1);
});

test("Case 7：循环依赖退化为并行，不累加关键路径", () => {
  const errors = [];
  const plan = planCompetencyDependencies(
    [
      gap({ id: "a", gapLevel: "large", priority: "P0" }),
      gap({ id: "b", gapLevel: "small", priority: "P1" }),
    ],
    [],
    { a: ["b"], b: ["a"] },
    { warn: () => {}, error: (message) => errors.push(message) },
  );
  assert.deepEqual(new Set(plan.cycleCompetencyIds), new Set(["a", "b"]));
  assert.equal(plan.criticalPathDays, 42);
  assert.equal(errors.length, 1);
});

test("Case 8：Unknown前置能力只产生证据确认提示，不阻断阶段", () => {
  const unknown = gap({ id: "llm-application", name: "LLM应用能力", status: "unknown" });
  const assessed = gap({ id: "agent-design", name: "Agent设计能力" });
  const roadmap = buildDeterministicGrowthRoadmap(
    input(
      [assessed, unknown],
      { "llm-application": [], "agent-design": ["llm-application"] },
      { value: 60, unit: "day" },
    ),
  );
  const agentStage = roadmap.stages.find((stage) =>
    stage.relatedCompetencies.includes("agent-design"),
  );
  assert.ok(agentStage);
  assert.match(agentStage.objective, /建议先确认LLM应用能力前置能力的证据情况/);
  assert.equal(
    roadmap.stages.some((stage) =>
      stage.relatedCompetencies.includes("llm-application"),
    ),
    false,
  );
});

test("Gap拆分严格继承Unknown的null优先级", () => {
  const result = splitRoadmapGaps([
    gap({ id: "known", priority: "P0" }),
    gap({ id: "unknown", status: "unknown" }),
  ]);
  assert.deepEqual(result.assessedGaps.map((item) => item.competencyId), ["known"]);
  assert.equal(result.unknownGaps[0].priority, null);
});

test("V1.2：DurationRisk五态及边界完整覆盖", () => {
  assert.equal(assessGrowthDuration(3, 14).status, "too_short");
  assert.equal(assessGrowthDuration(7, 14).status, "aggressive");
  assert.equal(assessGrowthDuration(18, 14).status, "reasonable");
  assert.equal(assessGrowthDuration(35, 14).status, "extended");
  assert.equal(assessGrowthDuration(42, 14).status, "extended");
  assert.equal(assessGrowthDuration(43, 14).status, "too_long");
});

test("V1.2：30天内第1次调整不提醒，第3次调整软提醒但不拦截", () => {
  const base = buildDeterministicGrowthRoadmap(
    input([gap({ id: "product-design" })], { "product-design": [] }, { value: 60, unit: "day" }),
  );
  const executing = startRoadmapExecution(base);
  assert.equal(shouldWarnAboutRoadmapAdjustment(executing), false);
  const adjustedTwice = {
    ...executing,
    adjustments: [
      { adjustedAt: "2026-08-10T00:00:00.000Z" },
      { adjustedAt: "2026-08-12T00:00:00.000Z" },
    ],
  };
  assert.equal(
    shouldWarnAboutRoadmapAdjustment(
      adjustedTwice,
      { windowDays: 30, maxAdjustments: 2 },
      new Date("2026-08-14T00:00:00.000Z"),
    ),
    true,
  );
  assert.equal(beginRoadmapAdjustment(adjustedTwice).roadmapStatus, "adjusting");
});

test("V1.2：调整策略参数可覆盖，不需要修改判断逻辑", () => {
  const roadmap = {
    ...startRoadmapExecution(
      buildDeterministicGrowthRoadmap(input([], {})),
    ),
    adjustments: [
      { adjustedAt: "2026-08-10T00:00:00.000Z" },
      { adjustedAt: "2026-08-12T00:00:00.000Z" },
    ],
  };
  assert.equal(
    shouldWarnAboutRoadmapAdjustment(
      roadmap,
      { windowDays: 30, maxAdjustments: 4 },
      new Date("2026-08-14T00:00:00.000Z"),
    ),
    false,
  );
});

test("V1.2：已完成能力按competencyId过滤，不重复进入新路线", () => {
  const completedCapability = {
    competencyId: "product-design",
    competencyName: "产品设计能力",
    level: "Lv3",
    completedAt: "2026-08-14T00:00:00.000Z",
    acceptanceResult: "阶段验收通过",
  };
  const roadmap = buildDeterministicGrowthRoadmap({
    ...input(
      [gap({ id: "product-design", name: "产品设计能力" })],
      { "product-design": [] },
      { value: 60, unit: "day" },
    ),
    completedCapabilities: [completedCapability],
  });
  assert.equal(
    roadmap.stages.some((stage) =>
      stage.relatedCompetencies.includes("product-design"),
    ),
    false,
  );
});

test("V1.2：adjusting确认后版本+1并归档旧路线与完成进度", () => {
  const initial = startRoadmapExecution(
    buildDeterministicGrowthRoadmap(
      input(
        [gap({ id: "product-design", name: "产品设计能力" })],
        { "product-design": [] },
        { value: 60, unit: "day" },
      ),
    ),
    new Date("2026-08-01T00:00:00.000Z"),
  );
  const afterStage = acceptCurrentRoadmapStage(
    initial,
    [{ competencyId: "product-design", name: "产品设计能力", level: 3 }],
    "阶段验收通过",
    new Date("2026-08-10T00:00:00.000Z"),
  );
  const adjusting = beginRoadmapAdjustment(
    afterStage,
    new Date("2026-08-14T00:00:00.000Z"),
  );
  const draft = buildDeterministicGrowthRoadmap({
    ...input([], {}, { value: 45, unit: "day" }),
    completedCapabilities: adjusting.completedCapabilities,
  });
  const next = confirmRoadmapAdjustment(
    adjusting,
    draft,
    "每周可投入时间减少",
    new Date("2026-08-14T01:00:00.000Z"),
  );
  assert.equal(next.goalId, initial.goalId);
  assert.equal(next.roadmapVersion, 2);
  assert.equal(next.roadmapStatus, "executing");
  assert.equal(next.versionHistory.length, 1);
  assert.equal(next.versionHistory[0].version, 1);
  assert.equal(next.versionHistory[0].adjustmentReason, "每周可投入时间减少");
  assert.equal(next.adjustments[0].completionProgress, 50);
  assert.equal(next.completedCapabilities[0].competencyId, "product-design");
});

test("V1.2：调整中途取消恢复executing且路线版本不变", () => {
  const executing = startRoadmapExecution(
    buildDeterministicGrowthRoadmap(input([], {})),
  );
  const adjusting = beginRoadmapAdjustment(executing);
  const restored = cancelRoadmapAdjustment(adjusting);
  assert.equal(restored.roadmapStatus, "executing");
  assert.equal(restored.roadmapVersion, 1);
  assert.deepEqual(restored.stages, executing.stages);
});

test("V1.2：全部阶段验收或提前结束都不增加roadmapVersion", () => {
  const executing = startRoadmapExecution(
    buildDeterministicGrowthRoadmap(input([], {})),
  );
  const completed = acceptCurrentRoadmapStage(
    executing,
    [],
    "全部验收通过",
  );
  assert.equal(completed.roadmapStatus, "completed");
  assert.equal(completed.completionReason, "all-stages-accepted");
  assert.equal(completed.roadmapVersion, 1);
  const ended = endRoadmapEarly(executing);
  assert.equal(ended.roadmapStatus, "completed");
  assert.equal(ended.completionReason, "user-ended-early");
  assert.equal(ended.roadmapVersion, 1);
  const nextGoal = buildDeterministicGrowthRoadmap({
    ...input([], {}),
    goalId: "goal-next",
    completedCapabilities: completed.completedCapabilities,
  });
  assert.equal(nextGoal.goalId, "goal-next");
  assert.equal(nextGoal.roadmapVersion, 1);
});
