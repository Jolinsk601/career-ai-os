import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type PolicyModule = typeof import("@/lib/reassessment-policy");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const {
  normalizeReassessmentState,
  createEmptyReassessmentState,
  getManualEligibility,
  isAutoReassessmentPending,
  getReminderState,
  evaluateStageReassessment,
  applyLevelUpdates,
  appendRun,
  countNewPassedTasks,
} = (await jiti.import("@/lib/reassessment-policy.ts")) as PolicyModule;

const NOW = new Date("2026-11-29T02:00:00.000Z"); // 北京时间 11-29 10:00

function roadmap(overrides: Record<string, unknown> = {}) {
  return {
    goalId: "g1",
    roadmapStatus: "executing",
    currentStage: "stage-1",
    currentDay: 10,
    stages: [
      {
        stageId: "stage-1",
        title: "阶段 1",
        startDay: 1,
        endDay: 30,
        relatedCompetencies: ["c1"],
        status: "active",
      },
    ],
    ...overrides,
  } as never;
}

function task(id: string, status: string, submittedAt?: string, ability = "产品规划能力") {
  return {
    taskId: id,
    stageId: "stage-1",
    status,
    relatedAbilities: [ability],
    feedback: submittedAt ? { submittedAt, artifacts: [] } : null,
  } as never;
}

function calibration(level = "Lv1", status = "assessed") {
  return {
    abilityAssessments: [
      {
        competencyId: "c1",
        competency: "产品规划能力",
        assessmentStatus: status,
        level,
        confidence: 0.6,
        reasoning: "证据",
        dimensionAssessments: [],
        evidence: [],
      },
    ],
  } as never;
}

test("旧快照缺字段时归一化成空状态，不抛错", () => {
  assert.deepEqual(normalizeReassessmentState(undefined), createEmptyReassessmentState());
  assert.deepEqual(normalizeReassessmentState({ runs: "bad" }).runs, []);
  const partial = normalizeReassessmentState({ lastManualAt: "2026-11-01T00:00:00.000Z" });
  assert.equal(partial.lastManualAt, "2026-11-01T00:00:00.000Z");
  assert.equal(partial.lastAutoRunAt, null);
});

test("手动申请：新增通过任务不足 2 个时不合格并说明原因", () => {
  const state = createEmptyReassessmentState();
  const tasks = [task("t1", "completed", "2026-11-28T00:00:00.000Z")];
  const result = getManualEligibility({
    roadmap: roadmap(),
    tasks,
    history: [],
    state,
    now: NOW,
  });
  assert.equal(result.eligible, false);
  assert.equal(result.newPassedTaskCount, 1);
  assert.match(result.reasons.join(" "), /至少需要 2 个/);
});

test("手动申请：新增 2 个通过任务后合格", () => {
  const tasks = [
    task("t1", "completed", "2026-11-28T00:00:00.000Z"),
    task("t2", "completed", "2026-11-28T01:00:00.000Z"),
  ];
  const result = getManualEligibility({
    roadmap: roadmap(),
    tasks,
    history: [],
    state: createEmptyReassessmentState(),
    now: NOW,
  });
  assert.equal(result.eligible, true);
  assert.equal(result.newPassedTaskCount, 2);
  assert.deepEqual(result.reasons, []);
});

test("手动申请：只统计上次复评之后通过的任务", () => {
  const state = {
    ...createEmptyReassessmentState(),
    lastManualAt: "2026-11-28T00:00:00.000Z",
    runs: [
      {
        runId: "r1",
        trigger: "manual",
        stageId: "stage-1",
        stageTitle: "阶段 1",
        status: "completed",
        startedAt: "2026-11-28T00:00:00.000Z",
        completedAt: "2026-11-28T00:00:00.000Z",
        results: [],
        insufficientReasons: [],
        gapRecalculated: true,
      },
    ],
  } as never;
  const tasks = [
    task("old", "completed", "2026-11-27T00:00:00.000Z"),
    task("new1", "completed", "2026-11-29T00:00:00.000Z"),
  ];
  assert.equal(countNewPassedTasks(tasks, [], state), 1);
  const result = getManualEligibility({ roadmap: roadmap(), tasks, history: [], state, now: NOW });
  assert.equal(result.eligible, false);
});

test("手动申请：每天只能一次，返回下次可用时间", () => {
  const state = {
    ...createEmptyReassessmentState(),
    lastManualAt: "2026-11-29T01:00:00.000Z",
    runs: [
      {
        runId: "r1",
        trigger: "manual",
        stageId: "stage-1",
        stageTitle: "阶段 1",
        status: "completed",
        startedAt: "2026-11-29T01:00:00.000Z",
        completedAt: "2026-11-29T01:00:00.000Z",
        results: [],
        insufficientReasons: [],
        gapRecalculated: true,
      },
    ],
  } as never;
  const tasks = [
    task("t1", "completed", "2026-11-29T01:30:00.000Z"),
    task("t2", "completed", "2026-11-29T01:40:00.000Z"),
  ];
  const result = getManualEligibility({ roadmap: roadmap(), tasks, history: [], state, now: NOW });
  assert.equal(result.eligible, false);
  assert.match(result.reasons.join(" "), /今天已经手动复评过/);
  // 北京时间 11-30 00:00 = UTC 11-29 16:00
  assert.equal(result.nextAvailableAt, "2026-11-29T16:00:00.000Z");
  assert.equal(result.daysSinceLastAssessment, 0);
});

test("自动触发：阶段任务全通过且该阶段未自动跑过", () => {
  const tasks = [task("t1", "completed", "2026-11-28T00:00:00.000Z")];
  const state = createEmptyReassessmentState();
  assert.equal(isAutoReassessmentPending(roadmap(), tasks, state), true);
  assert.equal(
    isAutoReassessmentPending(roadmap(), [task("t1", "pending")], state),
    false,
  );
  assert.equal(
    isAutoReassessmentPending(roadmap(), tasks, { ...state, lastAutoRunStageId: "stage-1" }),
    false,
  );
});

test("提醒：阶段剩余 <=7 天且未复评时 due，可关闭", () => {
  const state = createEmptyReassessmentState();
  const nearEnd = getReminderState({ roadmap: roadmap({ currentDay: 25 }), state });
  assert.equal(nearEnd.due, true);
  assert.equal(nearEnd.dismissible, true);

  const dismissed = getReminderState({
    roadmap: roadmap({ currentDay: 25 }),
    state: {
      ...state,
      reminderDismissedStageId: "stage-1",
      reminderDismissedAt: "2026-11-29T00:00:00.000Z",
    },
  });
  assert.equal(dismissed.due, false);
  assert.equal(dismissed.lastDismissedAt, "2026-11-29T00:00:00.000Z");
});

test("复评：同一能力 2 个通过任务升一级，1 个则证据不足", () => {
  const two = evaluateStageReassessment({
    roadmap: roadmap(),
    tasks: [
      task("t1", "completed", "2026-11-28T00:00:00.000Z"),
      task("t2", "completed", "2026-11-28T01:00:00.000Z"),
    ],
    calibration: calibration("Lv1"),
  });
  assert.equal(two.status, "completed");
  assert.equal(two.results[0].beforeLevel, "Lv1");
  assert.equal(two.results[0].afterLevel, "Lv2");
  assert.equal(two.results[0].delta, 1);
  assert.deepEqual(two.results[0].evidenceRefs, ["t1", "t2"]);
  assert.deepEqual(two.levelUpdates, [{ competencyId: "c1", level: "Lv2" }]);

  const one = evaluateStageReassessment({
    roadmap: roadmap(),
    tasks: [task("t1", "completed", "2026-11-28T00:00:00.000Z")],
    calibration: calibration("Lv1"),
  });
  assert.equal(one.status, "insufficient_evidence");
  assert.equal(one.levelUpdates.length, 0);
  assert.match(one.insufficientReasons.join(" "), /至少需要 2 个/);
});

test("复评：Lv4 不再升级；未校准能力不参与", () => {
  const lv4 = evaluateStageReassessment({
    roadmap: roadmap(),
    tasks: [
      task("t1", "completed", "2026-11-28T00:00:00.000Z"),
      task("t2", "completed", "2026-11-28T01:00:00.000Z"),
    ],
    calibration: calibration("Lv4"),
  });
  assert.equal(lv4.status, "insufficient_evidence");
  assert.equal(lv4.results[0].delta, 0);

  const unassessed = evaluateStageReassessment({
    roadmap: roadmap(),
    tasks: [task("t1", "completed", "2026-11-28T00:00:00.000Z")],
    calibration: calibration("Lv1", "unknown"),
  });
  assert.equal(unassessed.status, "insufficient_evidence");
  assert.match(unassessed.insufficientReasons.join(" "), /能力校准/);
});

test("applyLevelUpdates 只改对应能力等级", () => {
  const updated = applyLevelUpdates(calibration("Lv1"), [
    { competencyId: "c1", level: "Lv2" },
  ]);
  assert.equal(
    (updated as { abilityAssessments: Array<{ level: string }> }).abilityAssessments[0].level,
    "Lv2",
  );
  assert.equal(applyLevelUpdates(null, [{ competencyId: "c1", level: "Lv2" }]), null);
});

test("appendRun 更新触发时间并清空 running", () => {
  const state = {
    ...createEmptyReassessmentState(),
    running: { runId: "r1", startedAt: NOW.toISOString() },
  };
  const next = appendRun(state, {
    runId: "r1",
    trigger: "manual",
    stageId: "stage-1",
    stageTitle: "阶段 1",
    status: "completed",
    startedAt: NOW.toISOString(),
    completedAt: NOW.toISOString(),
    results: [],
    insufficientReasons: [],
    gapRecalculated: true,
  });
  assert.equal(next.running, null);
  assert.equal(next.lastManualAt, NOW.toISOString());
  assert.equal(next.runs.length, 1);
});

test("同一批任务证据不会被重复用来升级（重跑不连跳）", () => {
  const usedRun = {
    runId: "reassess_1",
    trigger: "auto",
    stageId: "stage-1",
    stageTitle: "阶段 1",
    status: "completed",
    startedAt: "2026-11-28T00:00:00.000Z",
    completedAt: "2026-11-28T00:00:00.000Z",
    results: [
      {
        competencyId: "c1",
        competencyName: "产品规划能力",
        beforeLevel: "Lv1",
        afterLevel: "Lv2",
        delta: 1,
        rationale: "两个任务",
        confidence: 0.8,
        evidenceRefs: ["t1", "t2"],
      },
    ],
    insufficientReasons: [],
    gapRecalculated: true,
  };
  const state = { ...createEmptyReassessmentState(), runs: [usedRun] } as never;
  const result = evaluateStageReassessment({
    roadmap: roadmap(),
    tasks: [
      task("t1", "completed", "2026-11-27T00:00:00.000Z"),
      task("t2", "completed", "2026-11-27T00:00:00.000Z"),
    ],
    calibration: calibration("Lv2"),
    state,
    now: NOW,
  });
  assert.equal(result.levelUpdates.length, 0);
  assert.equal(result.status, "insufficient_evidence");
  assert.match(result.insufficientReasons.join(" "), /0 个通过任务/);
});

test("等级更新不会把已升级的能力写回旧值", () => {
  const updated = applyLevelUpdates(calibration("Lv3"), [
    { competencyId: "c1", level: "Lv2" },
  ]);
  assert.equal(
    (updated as { abilityAssessments: Array<{ level: string }> }).abilityAssessments[0]!.level,
    "Lv3",
  );
});
