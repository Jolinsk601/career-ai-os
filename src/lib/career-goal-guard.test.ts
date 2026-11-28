import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";
import type { CareerWorkspaceSnapshot } from "@/types/user-data";

type GuardModule = typeof import("@/lib/career-goal-guard");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { validateCareerGoalTransition, hasCompetencyModel } =
  (await jiti.import("@/lib/career-goal-guard.ts")) as GuardModule;

function goal(
  roleName: string,
  overrides: Record<string, unknown> = {},
): CareerWorkspaceSnapshot["selectedCareerGoal"] {
  return {
    goalId: `goal-${roleName}`,
    profileId: "profile-1",
    roleName,
    roleCategory: "自定义成长目标",
    description: "",
    matchScore: 0,
    matchReasons: [],
    requiredAbilities: [],
    userCurrentAdvantages: [],
    userGapPreview: [],
    source: "custom",
    selected: true,
    createdAt: "2026-11-01T00:00:00.000Z",
    ...overrides,
  } as CareerWorkspaceSnapshot["selectedCareerGoal"];
}

function workspace(
  selectedCareerGoal: CareerWorkspaceSnapshot["selectedCareerGoal"],
): CareerWorkspaceSnapshot {
  return {
    userProfile: null,
    selectedCareerGoal,
    dailyTasks: [],
    abilityProgress: [],
    taskHistory: [],
    careerAssets: [],
  } as unknown as CareerWorkspaceSnapshot;
}

test("有胜任力模型的岗位可以成为正式目标", () => {
  const supported = goal("AI产品经理");
  assert.equal(hasCompetencyModel(supported!), true);
  assert.deepEqual(validateCareerGoalTransition(null, workspace(supported)), {
    ok: true,
  });
});

test("自定义目标带 templateGoalId 也不能借用别的岗位模型（P0 绕过）", () => {
  const custom = goal("增长运营", {
    templateGoalId: "ai-product-manager",
  });
  const result = validateCareerGoalTransition(null, workspace(custom));
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "UNSUPPORTED_CAREER_GOAL");
});

test("自定义目标按归一化岗位名匹配模型：多空格也能通过", () => {
  const custom = goal("AI 产品经理", { templateGoalId: "ai-product-manager" });
  assert.equal(validateCareerGoalTransition(null, workspace(custom)).ok, true);
});

test("没有模型的新岗位不能成为正式目标（API 端也必须拦）", () => {
  const unsupported = goal("高级产品经理");
  const result = validateCareerGoalTransition(null, workspace(unsupported));
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.code, "UNSUPPORTED_CAREER_GOAL");
    assert.match(result.message, /AI产品经理/);
  }
});

test("历史快照里已存在的不支持岗位允许原样继续保存其它进度", () => {
  const legacy = goal("高级产品经理");
  const result = validateCareerGoalTransition(workspace(legacy), workspace(legacy));
  assert.equal(result.ok, true);
});

test("历史豁免不能改名逃逸：同 goalId 换岗位名要拒绝（P0）", () => {
  const legacy = goal("高级产品经理");
  const renamed = goal("高级产品经理", {
    roleName: "数据分析师",
  });
  assert.equal(renamed?.goalId, legacy?.goalId);
  const result = validateCareerGoalTransition(
    workspace(legacy),
    workspace(renamed),
  );
  assert.equal(result.ok, false);
});

test("历史豁免不能换模板逃逸：同 goalId 换 templateGoalId 要拒绝", () => {
  const legacy = goal("高级产品经理");
  const retemplated = goal("高级产品经理", {
    templateGoalId: "ai-product-manager",
  });
  assert.equal(validateCareerGoalTransition(workspace(legacy), workspace(retemplated)).ok, false);
});

test("把历史不支持岗位换成另一个不支持岗位时拒绝", () => {
  const legacy = goal("高级产品经理");
  const next = goal("数据分析师");
  const result = validateCareerGoalTransition(workspace(legacy), workspace(next));
  assert.equal(result.ok, false);
});

test("未勾选的目标不参与校验", () => {
  const unsupported = goal("高级产品经理", { selected: false });
  assert.equal(validateCareerGoalTransition(null, workspace(unsupported)).ok, true);
});
