/**
 * 复评基线就绪状态（前端只读）。
 *
 * 服务端在读取/保存工作区、复评前会补齐基线；本模块解析接口字段并提供文案。
 * 文案来自 PRD §10.2 位置 6 / §6.7.7，页面不要另写一套。
 */

export type BaselineOrigin =
  | "capability_assessment"
  | "resume_domain_assessment";

export interface NeedsCalibrationItem {
  competencyId: string;
  competencyName: string;
  reason: string;
}

export interface BaselineBackfillItem {
  competencyId: string;
  competencyName: string;
  level: string;
  origin: string;
  candidateTaskCount?: number;
}

export interface ReassessmentReadiness {
  backfilled: BaselineBackfillItem[];
  needsCalibration: NeedsCalibrationItem[];
}

export interface BackfilledBaseline {
  competencyId: string;
  competencyName: string;
  /** 当前校准等级，升级后会变成新值。 */
  level: string;
  origin: string;
  /**
   * 补基线当时的等级。来源说明必须用这个，不能用升级后的 `level`
   *（BUG-E2E-06：升到 Lv2 后仍写“画像里的 Lv2”）。
   * 契约尚未必填时，解析结果可能为空，展示侧再用复评 beforeLevel 兜底。
   */
  baselineLevel: string | null;
}

export interface ReassessmentBaselineStatus extends ReassessmentReadiness {
  backfilledBaselines: BackfilledBaseline[];
}

export type ReadinessSource = "workspace" | "roadmap-generate";

export type NeedsCalibrationKind = "planning" | "executing";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function parseNeedsCalibrationItem(
  value: unknown,
): NeedsCalibrationItem | null {
  if (!isRecord(value)) return null;
  const competencyId = asTrimmedString(value.competencyId);
  const competencyName = asTrimmedString(value.competencyName);
  const reason = asTrimmedString(value.reason);
  if (!competencyId || !competencyName || !reason) return null;
  return { competencyId, competencyName, reason };
}

export function parseBackfillItem(value: unknown): BaselineBackfillItem | null {
  if (!isRecord(value)) return null;
  const competencyId = asTrimmedString(value.competencyId);
  const competencyName = asTrimmedString(value.competencyName);
  const level = asTrimmedString(value.level);
  const origin = asTrimmedString(value.origin);
  if (!competencyId || !competencyName || !level || !origin) return null;
  const candidateTaskCount =
    typeof value.candidateTaskCount === "number" &&
    Number.isInteger(value.candidateTaskCount) &&
    value.candidateTaskCount >= 0
      ? value.candidateTaskCount
      : undefined;
  return { competencyId, competencyName, level, origin, candidateTaskCount };
}

export function parseReassessmentReadiness(
  value: unknown,
): ReassessmentReadiness {
  if (!isRecord(value)) {
    return { backfilled: [], needsCalibration: [] };
  }
  const backfilled = Array.isArray(value.backfilled)
    ? value.backfilled.flatMap((item) => {
        const parsed = parseBackfillItem(item);
        return parsed ? [parsed] : [];
      })
    : [];
  const needsCalibration = Array.isArray(value.needsCalibration)
    ? value.needsCalibration.flatMap((item) => {
        const parsed = parseNeedsCalibrationItem(item);
        return parsed ? [parsed] : [];
      })
    : [];
  return { backfilled, needsCalibration };
}

export function parseBackfilledBaseline(
  value: unknown,
): BackfilledBaseline | null {
  const parsed = parseBackfillItem(value);
  if (!parsed) return null;
  const record = isRecord(value) ? value : {};
  return {
    competencyId: parsed.competencyId,
    competencyName: parsed.competencyName,
    level: parsed.level,
    origin: parsed.origin,
    baselineLevel: asTrimmedString(record.baselineLevel),
  };
}

export function parseReassessmentBaselineStatus(
  value: unknown,
): ReassessmentBaselineStatus {
  const readiness = parseReassessmentReadiness(value);
  const backfilledBaselines =
    isRecord(value) && Array.isArray(value.backfilledBaselines)
      ? value.backfilledBaselines.flatMap((item) => {
          const parsed = parseBackfilledBaseline(item);
          return parsed ? [parsed] : [];
        })
      : [];
  return { ...readiness, backfilledBaselines };
}

/** 来源标签：系统补的基线 vs 用户亲自校准。 */
export function baselineOriginLabel(origin: string): string {
  if (origin === "capability_assessment") return "你自己校准的";
  return "系统根据你的画像等级补齐";
}

export function backfilledBaselineCopy(level: string): string {
  return `这项能力原来是按你画像里的 ${level} 记录的，系统已经把它作为复评起点。你做完的任务会算作证据。`;
}

/**
 * 来源说明用的等级：优先 `baselineLevel`，没有时用这次复评的 beforeLevel，
 * 再没有才退回当前 `level`（尚未升级时两者相同）。
 */
export function resolveBackfilledBaselineLevel(
  item: Pick<BackfilledBaseline, "competencyId" | "level" | "baselineLevel">,
  lastResult?: {
    results: Array<{ competencyId: string; beforeLevel: string }>;
  } | null,
): string {
  if (item.baselineLevel) return item.baselineLevel;
  const beforeLevel = lastResult?.results.find(
    (result) => result.competencyId === item.competencyId,
  )?.beforeLevel;
  return beforeLevel || item.level;
}

export function needsCalibrationCopy(
  kind: NeedsCalibrationKind,
  items: readonly NeedsCalibrationItem[],
): { headline: string; action: string } {
  const count = items.length;
  if (kind === "planning") {
    return {
      headline: `开始之前，先确认这 ${count} 项能力的起点等级，否则做完任务也看不出进步。`,
      action: "去补能力校准",
    };
  }
  return {
    headline: `你有 ${count} 项能力还没有明确等级，做完任务也不会更新等级。建议花 2 分钟补一下能力校准；不补也能继续按现在的任务走。`,
    action: "去补能力校准",
  };
}

export function missingBaselineReasonCopy(competencyName: string): string {
  return `「${competencyName}」还没有起点等级，所以判断不了有没有变化。先补一下能力校准，再回来复评。`;
}

export function isMissingBaselineReason(reason: string): boolean {
  return (
    reason.includes("还没有完成能力校准") ||
    reason.includes("还没有明确等级") ||
    reason.includes("还没有起点等级") ||
    reason.includes("不能进入阶段复评")
  );
}

/** 把服务端的证据不足句子翻成面板可读文案；缺基线单独给下一步。 */
export function explainInsufficientReason(reason: string): {
  text: string;
  missingBaseline: boolean;
} {
  if (!isMissingBaselineReason(reason)) {
    return { text: reason, missingBaseline: false };
  }
  const match = reason.match(/「([^」]+)」/);
  return {
    text: missingBaselineReasonCopy(match?.[1] ?? "这项能力"),
    missingBaseline: true,
  };
}

/** 规划中且仍有缺基线能力时，拦住「开始执行」；已在执行的老用户不拦。 */
export function shouldBlockRoadmapStart(
  roadmapStatus: string | null | undefined,
  needsCalibration: readonly NeedsCalibrationItem[],
): boolean {
  return roadmapStatus === "planning" && needsCalibration.length > 0;
}

let currentReadiness: ReassessmentReadiness | null = null;
let currentSource: ReadinessSource | null = null;
const listeners = new Set<() => void>();

function emitReadiness(): void {
  for (const listener of listeners) listener();
}

export function getReassessmentReadiness(): ReassessmentReadiness | null {
  return currentReadiness;
}

export function getReassessmentReadinessSource(): ReadinessSource | null {
  return currentSource;
}

export function subscribeReassessmentReadiness(
  onStoreChange: () => void,
): () => void {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

/** 工作区 GET/PUT 是权威来源，会覆盖路线生成时的预检。 */
export function setWorkspaceReadiness(next: ReassessmentReadiness): void {
  currentReadiness = next;
  currentSource = "workspace";
  emitReadiness();
}

/** 生成路线时的预检；若已经拿过工作区结果，就不再覆盖。 */
export function setGeneratedReadiness(
  next: Pick<ReassessmentReadiness, "needsCalibration">,
): void {
  if (currentSource === "workspace") return;
  currentReadiness = {
    backfilled: [],
    needsCalibration: next.needsCalibration,
  };
  currentSource = "roadmap-generate";
  emitReadiness();
}

export function clearReassessmentReadiness(): void {
  currentReadiness = null;
  currentSource = null;
  emitReadiness();
}
