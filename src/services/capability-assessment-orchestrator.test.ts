import assert from "node:assert/strict";
import test, { mock } from "node:test";
import type {
  CareerModel,
  CompetencyEvaluation,
  CompetencyReasoner,
  ExperienceFact,
} from "@/types/career-competency";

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
} as CareerModel;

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

mock.module("@/utils/careerCompetency", {
  namedExports: {
    getCareerCompetencyModel: () => model,
  },
});

mock.module("@/services/career-competency-engine", {
  namedExports: {
    evaluateCompetency: async (
      input: {
        role: string;
        experience: ExperienceFact[];
        competencyIds?: string[];
      },
      _reasoner: CompetencyReasoner,
    ): Promise<CompetencyEvaluation[]> => {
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
    },
  },
});

const orchestratorModuleUrl = new URL(
  "./capability-assessment-orchestrator.ts",
  import.meta.url,
).href;
const { evaluateCompetencyInDomainBatches } = (await import(
  orchestratorModuleUrl
)) as typeof import("./capability-assessment-orchestrator");

const experience: ExperienceFact[] = [];
const reasoner = {} as CompetencyReasoner;

test("按 ai-product-manager 的六个领域调用并按模型顺序合并", async () => {
  calls.length = 0;
  rejectedDomainId = null;

  const result = await evaluateCompetencyInDomainBatches(
    { role: "AI产品经理", experience },
    reasoner,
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
    ),
    /测试领域失败：ai-product-design/,
  );
  rejectedDomainId = null;
});

test("单个领域永久 pending 时在 70 秒后超时 reject", async () => {
  calls.length = 0;
  rejectedDomainId = null;
  pendingDomainId = "ai-product-design";
  mock.timers.enable({ apis: ["setTimeout"] });

  try {
    const pending = evaluateCompetencyInDomainBatches(
      { role: "AI产品经理", experience },
      reasoner,
    );
    await Promise.resolve();
    mock.timers.tick(70_000);
    await assert.rejects(pending, (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /超时/);
      assert.match(error.message, /ai-product-design/);
      return true;
    });
  } finally {
    mock.timers.reset();
    pendingDomainId = null;
  }
});
