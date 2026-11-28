import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";
import type {
  CareerModel,
  CompetencyEvaluation,
  CompetencyReasoner,
  ExperienceFact,
} from "@/types/career-competency";
import type { CompetencyDomainBatchDeps } from "@/services/capability-assessment-orchestrator";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { evaluateCompetencyInDomainBatches } = (await jiti.import(
  "@/services/capability-assessment-orchestrator.ts",
)) as typeof import("@/services/capability-assessment-orchestrator");

const domainDefinitions = [
  {
    domainId: "product-foundation",
    competencyIds: ["user-needs-analysis", "product-design", "product-planning"],
  },
  {
    domainId: "ai-technology-understanding",
    competencyIds: [
      "llm-application",
      "prompt-design",
      "agent-design",
      "rag-understanding",
      "ai-effect-evaluation",
    ],
  },
  {
    domainId: "ai-product-design",
    competencyIds: [
      "ai-scenario-judgment",
      "ai-interaction-design",
      "ai-workflow-design",
    ],
  },
  {
    domainId: "data-capability",
    competencyIds: ["data-analysis", "metrics-system", "experiment-analysis"],
  },
  {
    domainId: "business-capability",
    competencyIds: [
      "business-analysis",
      "business-model-understanding",
      "growth-strategy",
    ],
  },
  {
    domainId: "delivery-capability",
    competencyIds: [
      "project-management",
      "cross-functional-collaboration",
      "product-launch",
    ],
  },
] as const;

const model = {
  competencyDomains: domainDefinitions.map((domain) => ({
    domainId: domain.domainId,
    name: domain.domainId,
    description: domain.domainId,
    competencies: domain.competencyIds.map((competencyId) => ({
      competencyId,
      name: competencyId,
    })),
  })),
} as unknown as CareerModel;

const calls: Array<{
  role: string;
  experience: ExperienceFact[];
  competencyIds?: string[];
}> = [];
let rejectedDomainId: string | null = null;
let pendingDomainId: string | null = null;

function makeEvaluation(competencyId: string): CompetencyEvaluation {
  return {
    competencyId,
    competency: competencyId,
    assessmentStatus: "unknown",
    level: null,
    confidence: 0,
    reasoning: "测试用未知状态",
    dimensionAssessments: [],
    evidence: [],
  };
}

type EvaluateDomain = NonNullable<CompetencyDomainBatchDeps["evaluateDomain"]>;

async function evaluateDomain(
  input: { role: string; experience: ExperienceFact[]; competencyIds?: string[] },
  _reasoner: CompetencyReasoner,
): Promise<CompetencyEvaluation[]> {
  void _reasoner;
  const competencyIds = input.competencyIds ?? [];
  const domain = model.competencyDomains.find((item) =>
    item.competencies.some((competency) =>
      competencyIds.includes(competency.competencyId),
    ),
  );
  if (domain?.domainId === pendingDomainId) {
    return new Promise<CompetencyEvaluation[]>(() => {});
  }
  if (domain?.domainId === rejectedDomainId) {
    throw new Error(`测试领域失败：${domain.domainId}`);
  }
  calls.push({ ...input, competencyIds: [...competencyIds] });
  return competencyIds.map(makeEvaluation);
}

const deps: CompetencyDomainBatchDeps = {
  resolveModel: () => model,
  evaluateDomain: evaluateDomain satisfies EvaluateDomain,
  domainTimeoutMs: 60,
};

const experience: ExperienceFact[] = [];
const reasoner = {} as CompetencyReasoner;

test("按 ai-product-manager 的六个领域调用并按模型顺序合并", async () => {
  calls.length = 0;
  rejectedDomainId = null;
  pendingDomainId = null;

  const result = await evaluateCompetencyInDomainBatches(
    { role: "AI产品经理", experience },
    reasoner,
    deps,
  );

  assert.equal(calls.length, 6);
  assert.deepEqual(
    calls.map((call) => call.competencyIds),
    domainDefinitions.map((domain) => [...domain.competencyIds]),
  );
  assert.deepEqual(
    result.map((evaluation) => evaluation.competencyId),
    domainDefinitions.flatMap((domain) => [...domain.competencyIds]),
  );
});

test("任一领域失败时整体 reject 且不返回部分结果", async () => {
  calls.length = 0;
  rejectedDomainId = "ai-product-design";
  pendingDomainId = null;

  await assert.rejects(
    evaluateCompetencyInDomainBatches(
      { role: "AI产品经理", experience },
      reasoner,
      deps,
    ),
    /测试领域失败：ai-product-design/,
  );
  rejectedDomainId = null;
});

test("没有胜任力模型的岗位直接报错", async () => {
  await assert.rejects(
    evaluateCompetencyInDomainBatches(
      { role: "不存在的岗位", experience },
      reasoner,
      { ...deps, resolveModel: () => null },
    ),
    /暂不支持岗位/,
  );
});

test("单个领域永久 pending 时超时 reject（P0 失败不静默）", async () => {
  calls.length = 0;
  rejectedDomainId = null;
  pendingDomainId = "ai-product-design";

  try {
    await assert.rejects(
      evaluateCompetencyInDomainBatches(
        { role: "AI产品经理", experience },
        reasoner,
        deps,
      ),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /超时/);
        assert.match(error.message, /ai-product-design/);
        return true;
      },
    );
  } finally {
    pendingDomainId = null;
  }
});
