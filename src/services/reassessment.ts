/**
 * 阶段复评（方案 E）的前端客户端。
 * 接口契约：/Users/xueer/OpenBot/Shared/CareerOS_阶段复评接口契约.md
 * 复评是确定性规则，不调用 LLM，所以这里没有 AI Key/额度错误。
 */

import {
  parseReassessmentBaselineStatus,
  type ReassessmentBaselineStatus,
} from "@/lib/reassessment-readiness";

export type CompetencyLevel = "Lv0" | "Lv1" | "Lv2" | "Lv3" | "Lv4";

export interface ReassessmentResultItem {
  competencyId: string;
  competencyName: string;
  beforeLevel: CompetencyLevel;
  afterLevel: CompetencyLevel;
  delta: number;
  rationale: string;
  confidence: number;
  evidenceRefs: string[];
}

export type ReassessmentRunStatus = "completed" | "insufficient_evidence" | "failed";

export interface ReassessmentResult {
  runId: string;
  trigger: "manual" | "auto";
  stageId: string;
  stageTitle: string;
  status: ReassessmentRunStatus;
  startedAt: string;
  completedAt: string;
  results: ReassessmentResultItem[];
  insufficientReasons: string[];
  gapRecalculated: boolean;
}

export interface ReassessmentStatus {
  stageId: string;
  stageStatus: "active" | "pending" | "completed";
  manual: {
    eligible: boolean;
    reasons: string[];
    newPassedTaskCount: number;
    daysSinceLastAssessment: number | null;
    nextAvailableAt: string | null;
  };
  auto: { pending: boolean; lastAutoRunAt: string | null };
  reminder: {
    due: boolean;
    dismissible: boolean;
    lastDismissedAt: string | null;
  };
  lastResult: ReassessmentResult | null;
  baseline: ReassessmentBaselineStatus;
}

export type ReassessmentErrorCode =
  | "NOT_ELIGIBLE"
  | "REASSESSMENT_DAILY_LIMIT"
  | "ALREADY_RUNNING"
  | "WORKSPACE_CONFLICT"
  | "NO_WORKSPACE"
  | "LOGIN_REQUIRED"
  | "UNKNOWN";

export class ReassessmentApiError extends Error {
  readonly code: ReassessmentErrorCode;
  readonly status: number;
  readonly reasons: string[];
  readonly nextAvailableAt: string | null;

  constructor(
    message: string,
    options: {
      code?: ReassessmentErrorCode;
      status?: number;
      reasons?: string[];
      nextAvailableAt?: string | null;
    } = {},
  ) {
    super(message);
    this.name = "ReassessmentApiError";
    this.code = options.code ?? "UNKNOWN";
    this.status = options.status ?? 0;
    this.reasons = options.reasons ?? [];
    this.nextAvailableAt = options.nextAvailableAt ?? null;
  }
}

const knownCodes: readonly ReassessmentErrorCode[] = [
  "NOT_ELIGIBLE",
  "REASSESSMENT_DAILY_LIMIT",
  "ALREADY_RUNNING",
  "WORKSPACE_CONFLICT",
  "NO_WORKSPACE",
  "LOGIN_REQUIRED",
];

async function toError(response: Response): Promise<ReassessmentApiError> {
  const payload = (await response.json().catch(() => ({}))) as {
    code?: string;
    error?: string;
    message?: string;
    reasons?: string[];
    nextAvailableAt?: string | null;
  };
  return new ReassessmentApiError(
    payload.message ?? payload.error ?? `复评请求失败（${response.status}）。`,
    {
      code: knownCodes.find((code) => code === payload.code) ?? "UNKNOWN",
      status: response.status,
      reasons: Array.isArray(payload.reasons) ? payload.reasons : [],
      nextAvailableAt:
        typeof payload.nextAvailableAt === "string"
          ? payload.nextAvailableAt
          : null,
    },
  );
}

export async function fetchReassessmentStatus(): Promise<ReassessmentStatus> {
  const response = await fetch("/api/user/reassessment/status", {
    cache: "no-store",
  });
  if (!response.ok) throw await toError(response);
  const payload = (await response.json()) as ReassessmentStatus & {
    baseline?: unknown;
  };
  return {
    ...payload,
    baseline: parseReassessmentBaselineStatus(payload.baseline),
  };
}

export async function requestReassessment(): Promise<{
  status: "completed" | "insufficient_evidence";
  stageId: string;
  runId: string;
  results: ReassessmentResultItem[];
  insufficientReasons: string[];
  gapRecalculated: boolean;
  message: string;
}> {
  const response = await fetch("/api/user/reassessment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ trigger: "manual" }),
  });
  if (!response.ok) throw await toError(response);
  return (await response.json()) as {
    status: "completed" | "insufficient_evidence";
    stageId: string;
    runId: string;
    results: ReassessmentResultItem[];
    insufficientReasons: string[];
    gapRecalculated: boolean;
    message: string;
  };
}

export async function dismissReassessmentReminder(): Promise<string> {
  const response = await fetch("/api/user/reassessment/reminder-dismiss", {
    method: "POST",
  });
  if (!response.ok) throw await toError(response);
  const payload = (await response.json()) as { dismissedAt?: string };
  return payload.dismissedAt ?? new Date().toISOString();
}

/** 格式化为“今天/明天 0 点后可再次申请”这类简短说明。 */
export function describeNextAvailable(
  nextAvailableAt: string | null,
  now = new Date(),
): string | null {
  if (!nextAvailableAt) return null;
  const target = new Date(nextAvailableAt);
  if (Number.isNaN(target.getTime())) return null;
  const isSameDay = target.toDateString() === now.toDateString();
  const time = target.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return isSameDay ? `今天 ${time} 后可再次申请` : `可在 ${time} 后再次申请`;
}
