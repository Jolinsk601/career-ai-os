import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type ReadinessModule = typeof import("@/lib/reassessment-readiness");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const {
  parseReassessmentReadiness,
  parseReassessmentBaselineStatus,
  shouldBlockRoadmapStart,
  needsCalibrationCopy,
  baselineOriginLabel,
  backfilledBaselineCopy,
  resolveBackfilledBaselineLevel,
  isMissingBaselineReason,
  explainInsufficientReason,
  setWorkspaceReadiness,
  setGeneratedReadiness,
  getReassessmentReadiness,
  clearReassessmentReadiness,
} = (await jiti.import(
  "@/lib/reassessment-readiness.ts",
)) as ReadinessModule;

test("解析工作区 reassessmentReadiness：缺字段当空，脏数据丢掉", () => {
  assert.deepEqual(parseReassessmentReadiness(null), {
    backfilled: [],
    needsCalibration: [],
  });
  const parsed = parseReassessmentReadiness({
    backfilled: [
      {
        competencyId: "product-planning",
        competencyName: "产品规划能力",
        level: "Lv1",
        origin: "resume_domain_assessment",
        candidateTaskCount: 3,
      },
      { competencyId: "bad" },
    ],
    needsCalibration: [
      {
        competencyId: "agent-design",
        competencyName: "Agent设计能力",
        reason: "该能力还没有明确等级，请先完成能力校准。",
      },
    ],
  });
  assert.equal(parsed.backfilled.length, 1);
  assert.equal(parsed.backfilled[0]?.candidateTaskCount, 3);
  assert.equal(parsed.needsCalibration.length, 1);
  assert.equal(parsed.needsCalibration[0]?.competencyId, "agent-design");
});

test("解析复评 status.baseline：保留 backfilledBaselines", () => {
  const parsed = parseReassessmentBaselineStatus({
    backfilled: [],
    needsCalibration: [],
    backfilledBaselines: [
      {
        competencyId: "product-planning",
        competencyName: "产品规划能力",
        level: "Lv2",
        origin: "resume_domain_assessment",
        baselineLevel: "Lv1",
      },
    ],
  });
  assert.equal(parsed.backfilledBaselines[0]?.level, "Lv2");
  assert.equal(parsed.backfilledBaselines[0]?.baselineLevel, "Lv1");
  assert.equal(
    baselineOriginLabel(parsed.backfilledBaselines[0]!.origin),
    "系统根据你的画像等级补齐",
  );
  assert.equal(baselineOriginLabel("capability_assessment"), "你自己校准的");
  assert.match(
    backfilledBaselineCopy("Lv1"),
    /画像里的 Lv1/,
  );
});

test("升级后的来源说明仍用基线等级，不用当前等级", () => {
  const fromApi = parseReassessmentBaselineStatus({
    backfilledBaselines: [
      {
        competencyId: "product-planning",
        competencyName: "产品规划能力",
        level: "Lv2",
        origin: "resume_domain_assessment",
        baselineLevel: "Lv1",
      },
    ],
  }).backfilledBaselines[0]!;
  assert.match(
    backfilledBaselineCopy(resolveBackfilledBaselineLevel(fromApi)),
    /画像里的 Lv1/,
  );
  assert.doesNotMatch(
    backfilledBaselineCopy(resolveBackfilledBaselineLevel(fromApi)),
    /画像里的 Lv2/,
  );

  const withoutField = parseReassessmentBaselineStatus({
    backfilledBaselines: [
      {
        competencyId: "product-planning",
        competencyName: "产品规划能力",
        level: "Lv2",
        origin: "resume_domain_assessment",
      },
    ],
  }).backfilledBaselines[0]!;
  assert.equal(withoutField.baselineLevel, null);
  const fromBefore = resolveBackfilledBaselineLevel(withoutField, {
    results: [
      {
        competencyId: "product-planning",
        beforeLevel: "Lv1",
      },
    ],
  });
  assert.equal(fromBefore, "Lv1");
  assert.match(backfilledBaselineCopy(fromBefore), /画像里的 Lv1/);
  assert.equal(resolveBackfilledBaselineLevel(withoutField, null), "Lv2");
});

test("规划中有 needsCalibration 拦住开始执行；执行中不拦", () => {
  const items = [
    {
      competencyId: "product-planning",
      competencyName: "产品规划能力",
      reason: "该能力还没有明确等级，请先完成能力校准。",
    },
  ];
  assert.equal(shouldBlockRoadmapStart("planning", items), true);
  assert.equal(shouldBlockRoadmapStart("executing", items), false);
  assert.equal(shouldBlockRoadmapStart("planning", []), false);
  assert.equal(shouldBlockRoadmapStart("adjusting", items), false);
});

test("缺基线文案按规划/执行区分，并带上能力数量", () => {
  const items = [
    {
      competencyId: "a",
      competencyName: "产品规划能力",
      reason: "x",
    },
    {
      competencyId: "b",
      competencyName: "Agent设计能力",
      reason: "x",
    },
  ];
  assert.match(
    needsCalibrationCopy("planning", items).headline,
    /这 2 项能力的起点等级/,
  );
  assert.match(
    needsCalibrationCopy("executing", items).headline,
    /你有 2 项能力还没有明确等级/,
  );
  assert.equal(needsCalibrationCopy("planning", items).action, "去补能力校准");
});

test("证据不足原因能识别成缺基线，而不是笼统的任务不够", () => {
  assert.equal(
    isMissingBaselineReason(
      "「产品规划能力」还没有完成能力校准，不能进入阶段复评。",
    ),
    true,
  );
  assert.equal(
    isMissingBaselineReason("这个阶段这项能力只有 1 个做完的任务，还差 1 个才能评估。"),
    false,
  );
  const explained = explainInsufficientReason(
    "「产品规划能力」还没有完成能力校准，不能进入阶段复评。",
  );
  assert.equal(explained.missingBaseline, true);
  assert.match(explained.text, /产品规划能力/);
  assert.match(explained.text, /先补一下能力校准/);
  assert.equal(
    explainInsufficientReason("这个阶段这项能力只有 1 个做完的任务，还差 1 个才能评估。")
      .missingBaseline,
    false,
  );
});

test("工作区就绪状态覆盖路线生成预检", () => {
  clearReassessmentReadiness();
  setGeneratedReadiness({
    needsCalibration: [
      {
        competencyId: "product-planning",
        competencyName: "产品规划能力",
        reason: "生成路线时该能力还没有明确等级。",
      },
    ],
  });
  assert.equal(getReassessmentReadiness()?.needsCalibration.length, 1);
  setWorkspaceReadiness({ backfilled: [], needsCalibration: [] });
  assert.equal(getReassessmentReadiness()?.needsCalibration.length, 0);
  setGeneratedReadiness({
    needsCalibration: [
      {
        competencyId: "product-planning",
        competencyName: "产品规划能力",
        reason: "生成路线时该能力还没有明确等级。",
      },
    ],
  });
  assert.equal(getReassessmentReadiness()?.needsCalibration.length, 0);
  clearReassessmentReadiness();
});
