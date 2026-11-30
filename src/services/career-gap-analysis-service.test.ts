import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type GapServiceModule = typeof import("@/services/career-gap-analysis-service");
type GapModule = typeof import("@/lib/career-gap-deterministic");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { careerGapAnalysisV1Service } = (await jiti.import(
  "@/services/career-gap-analysis-service.ts",
)) as GapServiceModule;
const { buildDeterministicCareerGapAnalysis } = (await jiti.import(
  "@/lib/career-gap-deterministic.ts",
)) as GapModule;

const NOW = "2026-12-01T10:00:00.000Z";

function profile() {
  return {
    id: "p1",
    abilityTags: [
      {
        id: "a1",
        competencyId: "product-planning",
        name: "产品规划能力",
        category: "domain",
        level: 2,
        source: "assessment",
        confidence: 0.6,
        evidence: [],
      },
    ],
    updatedAt: "2026-11-01T00:00:00.000Z",
  } as never;
}

function goal() {
  return { goalId: "g1", profileId: "p1", roleName: "AI产品经理" } as never;
}

function targetProfile() {
  return {
    id: "jd1",
    goalId: "g1",
    isActive: true,
    targetRoleName: "AI产品经理",
    analysis: {
      competencies: [
        {
          competencyId: "product-planning",
          competencyName: "产品规划能力",
          requiredLevel: "Lv2",
          requirementType: "required",
          evidenceCriteria: ["能独立完成版本规划"],
          reasoning: "岗位要求",
        },
      ],
    },
  } as never;
}

test("服务端计算 Gap 不再用相对 URL 请求自己（0 次 fetch）", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    throw new Error("fetch should not be called from server-side gap analysis");
  }) as typeof fetch;
  try {
    const gap = await careerGapAnalysisV1Service.analyzeCareerGap(
      profile(),
      goal(),
      targetProfile(),
      null,
    );
    assert.equal(calls, 0);
    assert.equal(gap.overallGapScore, 0);
    assert.ok(gap.abilityGaps.length > 0);
    assert.ok(
      gap.abilityGaps.every((item) => item.explanationSource === "fallback"),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("确定性数值与独立构建器一致（复评重算走同一条路径）", async () => {
  const gap = await careerGapAnalysisV1Service.analyzeCareerGap(
    profile(),
    goal(),
    targetProfile(),
    null,
  );
  const expected = buildDeterministicCareerGapAnalysis({
    userProfile: profile(),
    selectedCareerGoal: goal(),
    targetRoleProfile: targetProfile(),
    calibration: null,
  });
  assert.equal(gap.overallGapScore, expected.overallGapScore);
  assert.deepEqual(gap.abilityGaps, expected.abilityGaps);
  assert.equal(gap.analysisContext.competencyModelVersion, expected.analysisContext.competencyModelVersion);
});
