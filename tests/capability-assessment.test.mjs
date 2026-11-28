import assert from "node:assert/strict";
import test from "node:test";

import {
  canVerifyCapability,
  selectCapabilityAssessmentCandidates,
  VERIFICATION_EFFORT_WEIGHTS,
} from "../src/lib/capability-assessment-planning.ts";
import {
  capabilityFlowActionLabels,
  capabilityFlowIncompleteMessage,
  resolveCapabilityFlowAction,
} from "../src/lib/capability-assessment-flow.ts";
import { splitRoadmapGaps } from "../src/lib/growth-roadmap-planning.ts";

const levels = {
  Lv0: "认知",
  Lv1: "执行",
  Lv2: "负责",
  Lv3: "策略",
  Lv4: "专家",
};

test("答题主操作跟随当前题是否答完：未答完只检查、答完才推进", () => {
  // 历史断言假设“提交答案”与“下一题”是两个独立步骤，但组件从未实现两段式交互。
  // 现以真实行为校验：未答完 → 只提示检查；答完 → 推进或提交整轮。
  const incomplete = resolveCapabilityFlowAction({
    isLast: false,
    isAnswered: false,
  });
  const nextAction = resolveCapabilityFlowAction({
    isLast: false,
    isAnswered: true,
  });
  const finalAction = resolveCapabilityFlowAction({
    isLast: true,
    isAnswered: true,
  });
  const lastIncomplete = resolveCapabilityFlowAction({
    isLast: true,
    isAnswered: false,
  });
  assert.equal(incomplete, "submit-answer");
  assert.equal(capabilityFlowActionLabels[nextAction], "下一题");
  assert.equal(capabilityFlowActionLabels[finalAction], "提交验证");
  assert.equal(lastIncomplete, "submit-answer");
  assert.equal(capabilityFlowIncompleteMessage(true), "请完成所有验证问题后提交。");
});

function competency(competencyId, verificationTypes = ["concept"]) {
  return {
    competencyId,
    name: competencyId,
    description: competencyId,
    verificationTypes,
    evaluationCriteria: Object.fromEntries(
      verificationTypes.map((type) => [type, [`${type} 评分标准`]]),
    ),
    evaluationDimensions: [
      {
        dimensionId: `${competencyId}-dimension`,
        name: "负责范围",
        description: "负责范围",
        levels,
      },
    ],
    evidenceExamples: [],
  };
}

function assessment(competencyId, assessmentStatus) {
  if (assessmentStatus === "unknown") {
    return {
      competencyId,
      competency: competencyId,
      assessmentStatus,
      level: null,
      confidence: 0,
      reasoning: "当前材料暂无证据，无法评估。",
      dimensionAssessments: [],
      evidence: [],
    };
  }
  return {
    competencyId,
    competency: competencyId,
    assessmentStatus,
    level: assessmentStatus === "not_capable" ? "Lv1" : "Lv2",
    confidence: 0.8,
    reasoning: "已有明确验证结果",
    dimensionAssessments: [],
    evidence: [{ factId: "f1", statement: "回答证据", source: "interview", dimensionId: `${competencyId}-dimension`, strength: "direct" }],
  };
}

function input(requirements, assessments = [], verificationTypesById = {}) {
  return {
    targetRole: {
      id: "jd-1",
      profileId: "profile-1",
      goalId: "goal-1",
      source: "jd",
      isActive: true,
      targetRoleName: "测试岗位",
      companyName: null,
      jdText: "test",
      analysis: {
        roleInfo: { roleName: "测试岗位" },
        responsibilities: [],
        competencies: requirements.map(([competencyId, requirementType]) => ({
          competencyId,
          competencyName: competencyId,
          requirementType,
          requiredLevel: "Lv2",
          evidenceCriteria: [],
          reasoning: "岗位要求",
        })),
        unmatchedRequirements: [],
      },
      createdAt: "2026-08-14T00:00:00.000Z",
      updatedAt: "2026-08-14T00:00:00.000Z",
    },
    careerModel: {
      modelId: "test",
      version: "1.2",
      role: "测试岗位",
      roleAliases: [],
      levelFramework: Object.fromEntries(
        Object.entries(levels).map(([level, definition]) => [
          level,
          { name: level, definition },
        ]),
      ),
      assessmentGuidance: {
        evidenceRule: "test",
        levelDecisionRule: "test",
        confidenceRule: "test",
      },
      competencyDomains: [
        {
          domainId: "test",
          name: "test",
          description: "test",
          competencies: requirements.map(([id]) =>
            competency(id, verificationTypesById[id] ?? ["concept"]),
          ),
        },
      ],
    },
    resumeAnalysis: [],
    currentAbilityAssessment: assessments,
  };
}

test("required Unknown 优先于 bonus Unknown", () => {
  const result = selectCapabilityAssessmentCandidates(
    input([
      ["bonus-1", "bonus"],
      ["required-1", "required"],
      ["required-2", "required"],
    ]),
    5,
  );
  assert.deepEqual(
    result.selected.map((item) => item.competency.competencyId),
    ["required-1", "required-2", "bonus-1"],
  );
});

test("混合题型总 effortWeight 不超过 session 限制", () => {
  const result = selectCapabilityAssessmentCandidates(
    input(
      [["ability-1", "required"], ["ability-2", "required"]],
      [],
      {
        "ability-1": ["concept", "solution_design"],
        "ability-2": ["evaluation", "metric_design"],
      },
    ),
    5,
  );
  const effort = result.selected
    .flatMap((item) => item.verificationTypes)
    .reduce((total, type) => total + VERIFICATION_EFFORT_WEIGHTS[type], 0);
  assert.equal(effort, result.effortUsed);
  assert.ok(effort <= 5);
  assert.ok(result.deferred.length > 0);
});

test("选中题型只来自 competency.verificationTypes 数组", () => {
  const result = selectCapabilityAssessmentCandidates(
    input(
      [["ability-1", "required"]],
      [],
      { "ability-1": ["solution_design", "evaluation"] },
    ),
    5,
  );
  assert.deepEqual(result.selected[0].verificationTypes, [
    "solution_design",
    "evaluation",
  ]);
});

test("assessed 与 not_capable 不会重复进入验证", () => {
  assert.equal(canVerifyCapability(assessment("a", "assessed")), false);
  assert.equal(canVerifyCapability(assessment("b", "not_capable")), false);
  assert.equal(canVerifyCapability(assessment("c", "unknown")), true);
  const result = selectCapabilityAssessmentCandidates(
    input(
      [["a", "required"], ["b", "required"], ["c", "required"]],
      [assessment("a", "assessed"), assessment("b", "not_capable"), assessment("c", "unknown")],
    ),
    5,
  );
  assert.deepEqual(
    result.selected.map((item) => item.competency.competencyId),
    ["c"],
  );
});

test("Roadmap 只将 unknown 放入 verificationItems，not_capable 进入 Gap", () => {
  const base = {
    competencyName: "能力",
    ability: "能力",
    requirementType: "required",
    targetLevel: "Lv2",
    evidence: [],
    evidenceText: [],
    jdEvidenceCriteria: [],
    jdReasoning: "岗位要求",
    reasoning: "说明",
    evidenceSummary: "证据",
    improvementStrategy: "提升",
    explanationSource: "fallback",
  };
  const result = splitRoadmapGaps([
    {
      ...base,
      competencyId: "not-capable",
      assessmentStatus: "not_capable",
      currentLevel: "Lv1",
      levelDiff: 1,
      gapLevel: "medium",
      priorityScore: 8,
      priority: "P0",
    },
    {
      ...base,
      competencyId: "unknown",
      assessmentStatus: "unknown",
      currentLevel: null,
      levelDiff: null,
      gapLevel: null,
      priorityScore: null,
      priority: null,
    },
  ]);
  assert.deepEqual(result.assessedGaps.map((item) => item.competencyId), ["not-capable"]);
  assert.deepEqual(result.verificationItems.map((item) => item.competencyId), ["unknown"]);
});
