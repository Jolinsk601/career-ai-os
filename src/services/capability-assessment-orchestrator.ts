import { getCareerCompetencyModel } from "@/utils/careerCompetency";
import { evaluateCompetency } from "@/services/career-competency-engine";
import type {
  CompetencyEvaluation,
  CompetencyReasoner,
  ExperienceFact,
} from "@/types/career-competency";

const DOMAIN_TIMEOUT_MS = 70_000;

/**
 * 可替换依赖，只为测试注入：默认仍然使用真实的模型注册表与能力评估器。
 * 不引入隐藏开关，调用方不传就保持原行为。
 */
export interface CompetencyDomainBatchDeps {
  resolveModel?: typeof getCareerCompetencyModel;
  evaluateDomain?: typeof evaluateCompetency;
  domainTimeoutMs?: number;
}

function withDomainTimeout<T>(
  domainId: string,
  promise: Promise<T>,
  timeoutMs: number = DOMAIN_TIMEOUT_MS,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `能力评估超时：领域 ${domainId} 未在 ${timeoutMs}ms 内完成。`,
        ),
      );
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * 按能力模型的 competencyDomains 把一次全量能力评估拆成多次小批量调用。
 * 背景：单次把全部能力交给LLM评估时，存在批量退化导致大范围误判为"无证据"的问题
 * （已通过对照实验确认，域内3-5项一批时未复现该问题）。本函数复用现有
 * evaluateCompetency 作为每个domain的执行单元，不改变其单次调用语义。
 *
 * 重要约束：本函数内部禁止调用 aiGateway.execute()。所有domain的调用都必须
 * 沿用调用方已经建立好的 AI Gateway 上下文（即调用方自己在唯一一次
 * aiGateway.execute() 回调里调用本函数），否则会导致一次简历分析消耗多次
 * 每日AI分析次数配额。
 *
 * 失败策略：任意一个domain调用失败，整体reject，不返回部分结果（fail-fast）。
 * 注意 Promise.all 只保证"结果层面"fail-fast——某个domain先失败时，其它已经
 * 发出的LLM请求不会被取消，仍会正常跑完、正常计入token用量。本次接受这个
 * 行为，不引入 AbortController 等请求取消机制。
 */
export async function evaluateCompetencyInDomainBatches(
  input: { role: string; experience: ExperienceFact[] },
  reasoner: CompetencyReasoner,
  deps: CompetencyDomainBatchDeps = {},
): Promise<CompetencyEvaluation[]> {
  const resolveModel = deps.resolveModel ?? getCareerCompetencyModel;
  const evaluateDomain = deps.evaluateDomain ?? evaluateCompetency;
  const domainTimeoutMs = deps.domainTimeoutMs ?? DOMAIN_TIMEOUT_MS;
  const model = resolveModel(input.role);
  if (!model) {
    throw new Error(`暂不支持岗位"${input.role}"的胜任力模型。`);
  }

  const domains = model.competencyDomains.filter(
    (domain) => domain.competencies.length > 0,
  );

  const domainResults = await Promise.all(
    domains.map(async (domain) => {
      const startedAt = Date.now();
      console.log(
        `[CapabilityAssessmentOrchestrator] domain=${domain.domainId} started`,
      );

      try {
        const evaluationsPromise = evaluateDomain(
          {
            role: input.role,
            experience: input.experience,
            competencyIds: domain.competencies.map((c) => c.competencyId),
          },
          reasoner,
        );
        const evaluations = await withDomainTimeout(
          domain.domainId,
          evaluationsPromise,
          domainTimeoutMs,
        );
        const duration = Date.now() - startedAt;
        console.log(
          `[CapabilityAssessmentOrchestrator] domain=${domain.domainId} completed duration=${duration}ms`,
        );
        return { domain, evaluations };
      } catch (error) {
        const duration = Date.now() - startedAt;
        console.error(
          `[CapabilityAssessmentOrchestrator] domain=${domain.domainId} failed duration=${duration}ms`,
          error,
        );
        throw error;
      }
    }),
  );

  return domainResults.flatMap(({ domain, evaluations }) => {
    const byId = new Map(evaluations.map((e) => [e.competencyId, e]));
    return domain.competencies.map((competency) => {
      // evaluateCompetency 内部的 assertEvaluationOutput 已经保证了每个domain
      // 返回的结果集合与请求的competencyIds完全一致，这里的 get 理论上不会是
      // undefined，只是做防御性兜底。
      const evaluation = byId.get(competency.competencyId);
      if (!evaluation) {
        throw new Error(
          `领域 ${domain.domainId} 缺少能力评估结果：${competency.competencyId}`,
        );
      }
      return evaluation;
    });
  });
}
