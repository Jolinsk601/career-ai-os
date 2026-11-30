"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  ConceptQuestion,
  EvaluationQuestion,
  MetricQuestion,
  SolutionQuestion,
} from "@/components/capability-verification-questions";
import { applyCapabilityAssessmentEvaluation } from "@/lib/capability-assessment-calibration";
import {
  capabilityFlowActionLabels,
  capabilityFlowIncompleteMessage,
  resolveCapabilityFlowAction,
} from "@/lib/capability-assessment-flow";
import {
  loadCapabilityAssessmentSession,
  saveCapabilityAssessmentSession,
} from "@/lib/career-session-storage";
import { httpCapabilityAssessmentService } from "@/services/http-capability-assessment-service";
import type {
  CapabilityAnswerResponse,
  CapabilityAssessmentAnswer,
  CapabilityAssessmentCompletion,
  CapabilityAssessmentEvaluation,
  CapabilityAssessmentGapChange,
  CapabilityAssessmentLevelSnapshot,
  CapabilityAssessmentQuestion,
  CapabilityAssessmentQuestionSet,
  CapabilityAssessmentSession,
  CapabilityAssessmentSessionStatus,
} from "@/types/capability-assessment";
import type {
  CompetencyAssessmentLevel,
  CompetencyAssessmentStatus,
  VerificationType,
} from "@/types/career-competency";
import type { GapLevel, GapPriority } from "@/types/career-analysis";
import type { CareerProfileCalibration } from "@/types/career-profile";
import type { TargetRoleProfile } from "@/types/jd-analysis";
import { competencyLevelToRank } from "@/utils/careerCompetency";

type PanelStatus =
  | "idle"
  | "generating"
  | "answering"
  | "submitting"
  | "analyzing"
  | "completed";

interface CapabilityAssessmentPanelProps {
  targetRole: TargetRoleProfile;
  calibration: CareerProfileCalibration;
  onlyCompetencyIds?: string[];
  title?: string;
  description?: string;
  actionLabel?: string;
  compact?: boolean;
  onComplete(calibration: CareerProfileCalibration): void | Promise<void>;
}

interface RoutedQuestionProps {
  question: CapabilityAssessmentQuestion;
  type: VerificationType;
  response: CapabilityAnswerResponse | undefined;
  onChange(response: CapabilityAnswerResponse): void;
}

interface SessionPatch {
  questionSet: CapabilityAssessmentQuestionSet;
  answers: Record<string, CapabilityAssessmentAnswer>;
  currentIndex: number;
  status: CapabilityAssessmentSessionStatus;
  sourceCalibrationAnalyzedAt?: string;
  evaluation?: CapabilityAssessmentEvaluation | null;
  completion?: CapabilityAssessmentCompletion | null;
  submittedAt?: string | null;
  completedAt?: string | null;
}

function RoutedQuestion({ question, type, response, onChange }: RoutedQuestionProps) {
  const prompt = question.prompts[type];
  if (!prompt) return null;
  const shared = { prompt, response, onChange };
  const routes: Record<VerificationType, ReactNode> = {
    concept: <ConceptQuestion {...shared} />,
    solution_design: <SolutionQuestion {...shared} />,
    evaluation: <EvaluationQuestion {...shared} />,
    metric_design: <MetricQuestion {...shared} />,
  };
  return routes[type];
}

function isComplete(
  question: CapabilityAssessmentQuestion,
  answer: CapabilityAssessmentAnswer | undefined,
): boolean {
  if (!answer || answer.answerStatus !== "answered") return false;
  return question.verificationTypes.every((type) => {
    const response = answer.responses[type];
    return type === "concept"
      ? Boolean(response?.optionId)
      : Boolean(response?.content.trim());
  });
}

function levelLabel(level: CompetencyAssessmentLevel | null): string {
  return level ?? "Unknown";
}

function gapLevelForDiff(levelDiff: number): GapLevel {
  if (levelDiff <= 0) return "none";
  if (levelDiff === 1) return "small";
  if (levelDiff === 2) return "medium";
  return "large";
}

function priorityForGap(
  levelDiff: number,
  requirementType: "required" | "bonus",
): GapPriority {
  const gapScore = levelDiff <= 0 ? 0 : levelDiff === 1 ? 1 : levelDiff === 2 ? 2 : 3;
  const priorityScore = (requirementType === "required" ? 4 : 1) * gapScore;
  if (priorityScore >= 8) return "P0";
  if (priorityScore >= 4) return "P1";
  if (priorityScore >= 2) return "P2";
  return "P3";
}

function toLevelSnapshot(
  assessment: {
    competencyId: string;
    competencyName: string;
    assessmentStatus: CompetencyAssessmentStatus;
    level: CompetencyAssessmentLevel | null;
    confidence: number;
  },
): CapabilityAssessmentLevelSnapshot {
  return {
    competencyId: assessment.competencyId,
    competencyName: assessment.competencyName,
    assessmentStatus: assessment.assessmentStatus,
    level: assessment.level,
    confidence: assessment.confidence,
  };
}

function unknownSnapshot(
  competencyId: string,
  competencyName: string,
): CapabilityAssessmentLevelSnapshot {
  return {
    competencyId,
    competencyName,
    assessmentStatus: "unknown",
    level: null,
    confidence: 0,
  };
}

function buildGapState(
  targetLevel: CompetencyAssessmentLevel,
  requirementType: "required" | "bonus",
  assessment: CapabilityAssessmentLevelSnapshot,
): CapabilityAssessmentGapChange["before"] {
  if (assessment.assessmentStatus === "unknown" || assessment.level === null) {
    return {
      currentLevel: assessment.level,
      assessmentStatus: assessment.assessmentStatus,
      levelDiff: null,
      gapLevel: null,
      priority: null,
    };
  }
  const levelDiff =
    competencyLevelToRank(targetLevel) - competencyLevelToRank(assessment.level);
  return {
    currentLevel: assessment.level,
    assessmentStatus: assessment.assessmentStatus,
    levelDiff,
    gapLevel: gapLevelForDiff(levelDiff),
    priority: priorityForGap(levelDiff, requirementType),
  };
}

function buildCompletion(
  calibration: CareerProfileCalibration,
  targetRole: TargetRoleProfile,
  questionSet: CapabilityAssessmentQuestionSet,
  evaluation: CapabilityAssessmentEvaluation,
): CapabilityAssessmentCompletion {
  const beforeById = new Map(
    calibration.abilityAssessments.map((assessment) => [
      assessment.competencyId,
      toLevelSnapshot({
        competencyId: assessment.competencyId,
        competencyName: assessment.competency,
        assessmentStatus: assessment.assessmentStatus,
        level: assessment.level,
        confidence: assessment.confidence,
      }),
    ]),
  );
  const resultById = new Map(
    evaluation.results.map((result) => [
      result.competencyId,
      toLevelSnapshot({
        competencyId: result.competencyId,
        competencyName: result.competencyName,
        assessmentStatus: result.assessmentStatus,
        level: result.level === null ? null : (`Lv${result.level}` as CompetencyAssessmentLevel),
        confidence: result.confidence,
      }),
    ]),
  );
  const requirementById = new Map(
    targetRole.analysis.competencies.map((requirement) => [
      requirement.competencyId,
      requirement,
    ]),
  );

  const beforeAssessments = questionSet.questions.map((question) =>
    beforeById.get(question.competencyId) ??
    unknownSnapshot(question.competencyId, question.competencyName),
  );
  const afterAssessments = questionSet.questions.map((question) =>
    resultById.get(question.competencyId) ??
    unknownSnapshot(question.competencyId, question.competencyName),
  );
  const gapChanges = questionSet.questions.flatMap<CapabilityAssessmentGapChange>(
    (question) => {
      const requirement = requirementById.get(question.competencyId);
      if (!requirement) return [];
      const before =
        beforeById.get(question.competencyId) ??
        unknownSnapshot(question.competencyId, question.competencyName);
      const after =
        resultById.get(question.competencyId) ??
        unknownSnapshot(question.competencyId, question.competencyName);
      return [
        {
          competencyId: question.competencyId,
          competencyName: question.competencyName,
          requirementType: requirement.requirementType,
          targetLevel: requirement.requiredLevel,
          before: buildGapState(
            requirement.requiredLevel,
            requirement.requirementType,
            before,
          ),
          after: buildGapState(
            requirement.requiredLevel,
            requirement.requirementType,
            after,
          ),
        },
      ];
    },
  );

  const hasUnknown = afterAssessments.some(
    (assessment) => assessment.assessmentStatus === "unknown",
  );
  return {
    beforeAssessments,
    afterAssessments,
    gapChanges,
    nextStep: hasUnknown
      ? "补充待验证能力的真实项目证据，再继续当前成长阶段。"
      : "继续沿当前成长路线执行下一项任务，后续结果会持续更新能力状态。",
  };
}

function scopeKeyFor(onlyCompetencyIds?: readonly string[]): string {
  return onlyCompetencyIds?.length
    ? [...new Set(onlyCompetencyIds)].sort().join(",")
    : "*";
}

export function CapabilityAssessmentPanel({
  targetRole,
  calibration,
  onlyCompetencyIds,
  title = "校准待验证能力",
  description = "系统按岗位重要度与验证成本安排题目，题型由能力模型预定义。回答只用于校准能力，不会把 Unknown 当作不会。",
  actionLabel = "开始能力验证",
  compact = false,
  onComplete,
}: CapabilityAssessmentPanelProps) {
  const [status, setStatus] = useState<PanelStatus>("idle");
  const [questionSet, setQuestionSet] =
    useState<CapabilityAssessmentQuestionSet | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, CapabilityAssessmentAnswer>>({});
  const [completion, setCompletion] =
    useState<CapabilityAssessmentCompletion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scopeKey = useMemo(
    () => scopeKeyFor(onlyCompetencyIds),
    [onlyCompetencyIds],
  );

  const writeSession = useCallback(
    (patch: SessionPatch) => {
      const now = new Date().toISOString();
      const session: CapabilityAssessmentSession = {
        sessionId: patch.questionSet.sessionId,
        targetRoleProfileId: targetRole.id,
        profileId: calibration.profileId,
        goalId: calibration.goalId,
        scopeKey,
        questionSet: patch.questionSet,
        answers: patch.answers,
        currentIndex: patch.currentIndex,
        status: patch.status,
        sourceCalibrationAnalyzedAt:
          patch.sourceCalibrationAnalyzedAt ?? calibration.analyzedAt,
        evaluation: patch.evaluation ?? null,
        completion: patch.completion ?? null,
        submittedAt: patch.submittedAt ?? null,
        completedAt: patch.completedAt ?? null,
        updatedAt: now,
      };
      saveCapabilityAssessmentSession(session);
      return session;
    },
    [calibration.analyzedAt, calibration.goalId, calibration.profileId, scopeKey, targetRole.id],
  );

  const finalizeEvaluation = useCallback(
    async (
      baseSession: CapabilityAssessmentSession,
      evaluation: CapabilityAssessmentEvaluation,
    ) => {
      setStatus("analyzing");
      try {
        const orderedAnswers = baseSession.questionSet.questions.map(
          (question) => baseSession.answers[question.questionId],
        );
        if (orderedAnswers.some((answer) => !answer)) {
          throw new Error("本轮验证答案不完整，无法完成分析。");
        }
        const updated = applyCapabilityAssessmentEvaluation(
          calibration,
          targetRole.targetRoleName,
          baseSession.questionSet,
          orderedAnswers,
          evaluation,
        );
        const nextCompletion = buildCompletion(
          calibration,
          targetRole,
          baseSession.questionSet,
          evaluation,
        );
        await onComplete(updated);
        writeSession({
          questionSet: baseSession.questionSet,
          answers: baseSession.answers,
          currentIndex: baseSession.currentIndex,
          status: "completed",
          sourceCalibrationAnalyzedAt: updated.analyzedAt,
          evaluation,
          completion: nextCompletion,
          submittedAt: baseSession.submittedAt,
          completedAt: new Date().toISOString(),
        });
        setCompletion(nextCompletion);
        setStatus("completed");
      } catch (cause) {
        writeSession({
          questionSet: baseSession.questionSet,
          answers: baseSession.answers,
          currentIndex: baseSession.currentIndex,
          status: "analyzing",
          sourceCalibrationAnalyzedAt: baseSession.sourceCalibrationAnalyzedAt,
          evaluation,
          completion: null,
          submittedAt: baseSession.submittedAt,
          completedAt: null,
        });
        setError(
          cause instanceof Error
            ? `分析结果暂时无法保存：${cause.message}`
            : "分析结果暂时无法保存，请刷新后重试。",
        );
        setStatus("analyzing");
      }
    },
    [calibration, onComplete, targetRole, writeSession],
  );

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const persisted = loadCapabilityAssessmentSession();
      if (!persisted) return;
      if (
        persisted.targetRoleProfileId !== targetRole.id ||
        persisted.profileId !== calibration.profileId ||
        persisted.goalId !== calibration.goalId ||
        persisted.scopeKey !== scopeKey ||
        persisted.sourceCalibrationAnalyzedAt !== calibration.analyzedAt
      ) {
        return;
      }
      if (persisted.questionSet.questions.length === 0) return;

      setQuestionSet(persisted.questionSet);
      setAnswers(persisted.answers);
      setCurrentIndex(
        Math.min(
          Math.max(0, persisted.currentIndex),
          persisted.questionSet.questions.length - 1,
        ),
      );
      setCompletion(persisted.completion);
      if (persisted.status === "completed" && persisted.completion) {
        setStatus("completed");
        return;
      }
      if (persisted.status === "analyzing" && persisted.evaluation) {
        setStatus("analyzing");
        void finalizeEvaluation(persisted, persisted.evaluation);
        return;
      }
      if (persisted.status === "submitting") {
        setError("上次提交尚未完成，请确认答案后重试。");
      }
      setStatus("answering");
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    calibration.analyzedAt,
    calibration.goalId,
    calibration.profileId,
    finalizeEvaluation,
    scopeKey,
    targetRole.id,
  ]);

  const generate = async () => {
    setError(null);
    setCompletion(null);
    setStatus("generating");
    try {
      const generated = await httpCapabilityAssessmentService.generateQuestions(
        { targetRole, calibration },
        { onlyCompetencyIds },
      );
      setQuestionSet(generated);
      setCurrentIndex(0);
      setAnswers({});
      const nextStatus: CapabilityAssessmentSessionStatus =
        generated.questions.length > 0 ? "answering" : "completed";
      writeSession({
        questionSet: generated,
        answers: {},
        currentIndex: 0,
        status: nextStatus,
      });
      setStatus(nextStatus);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "能力验证暂时不可用。");
      setStatus("idle");
    }
  };

  const updateResponse = (type: VerificationType, response: CapabilityAnswerResponse) => {
    const question = questionSet?.questions[currentIndex];
    if (!question) return;
    const existing = answers[question.questionId];
    const nextAnswers = {
      ...answers,
      [question.questionId]: {
        questionId: question.questionId,
        competencyId: question.competencyId,
        answerStatus: "answered" as const,
        responses: { ...existing?.responses, [type]: response },
      },
    };
    setAnswers(nextAnswers);
    writeSession({
      questionSet,
      answers: nextAnswers,
      currentIndex,
      status: "answering",
    });
  };

  const completeAssessment = async (
    submittedAnswers: Record<string, CapabilityAssessmentAnswer>,
  ) => {
    if (!questionSet) return;
    const orderedAnswers = questionSet.questions.map(
      (question) => submittedAnswers[question.questionId],
    );
    if (
      orderedAnswers.some((answer, index) =>
        !answer || !isComplete(questionSet.questions[index], answer),
      )
    ) {
      setError("请完成所有验证问题后提交。");
      return;
    }

    const submittedAt = new Date().toISOString();
    const submittingSession = writeSession({
      questionSet,
      answers: submittedAnswers,
      currentIndex,
      status: "submitting",
      submittedAt,
    });
    setError(null);
    setStatus("submitting");
    let evaluation: CapabilityAssessmentEvaluation;
    try {
      evaluation = await httpCapabilityAssessmentService.evaluateAnswers(
        { targetRole, calibration },
        questionSet,
        orderedAnswers,
      );
    } catch (cause) {
      writeSession({
        questionSet,
        answers: submittedAnswers,
        currentIndex,
        status: "answering",
        submittedAt: null,
      });
      setError(cause instanceof Error ? `提交失败，请重试：${cause.message}` : "提交失败，请重试。");
      setStatus("answering");
      return;
    }

    const analyzingSession: CapabilityAssessmentSession = {
      ...submittingSession,
      status: "analyzing",
      evaluation,
      updatedAt: new Date().toISOString(),
    };
    saveCapabilityAssessmentSession(analyzingSession);
    setStatus("analyzing");
    await finalizeEvaluation(analyzingSession, evaluation);
  };

  const question = questionSet?.questions[currentIndex] ?? null;
  const answer = question ? answers[question.questionId] : undefined;
  const isLast = questionSet
    ? currentIndex === questionSet.questions.length - 1
    : false;

  const handlePrimaryAction = () => {
    if (!question || !questionSet) return;
    const action = resolveCapabilityFlowAction({
      isLast,
      isAnswered: isComplete(question, answer),
    });
    if (action === "submit-answer") {
      setError(capabilityFlowIncompleteMessage(isLast));
      return;
    }
    if (action === "next-question") {
      const nextIndex = currentIndex + 1;
      setCurrentIndex(nextIndex);
      setError(null);
      writeSession({
        questionSet,
        answers,
        currentIndex: nextIndex,
        status: "answering",
      });
      return;
    }
    void completeAssessment(answers);
  };

  return (
    <section
      className={`rounded-[1.75rem] border border-blue-100 bg-gradient-to-br from-blue-50/90 to-violet-50/80 ${compact ? "p-5" : "p-6 sm:p-8"}`}
      aria-live="polite"
    >
      {status === "answering" && questionSet && question ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold tracking-[0.16em] text-blue-600">
                CAPABILITY CHECK
              </p>
              <h2 className="mt-2 text-xl font-semibold text-slate-950">
                {question.competencyName}
              </h2>
            </div>
            <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">
              {currentIndex + 1} / {questionSet.questions.length}
            </span>
          </div>
          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white">
            <div
              className="h-full rounded-full bg-blue-600 transition-[width]"
              style={{
                width: `${((currentIndex + 1) / questionSet.questions.length) * 100}%`,
              }}
            />
          </div>
          <div className="mt-5 grid max-h-[56vh] gap-4 overflow-y-auto overscroll-contain pr-1">
            {question.verificationTypes.map((type) => (
              <RoutedQuestion
                key={type}
                question={question}
                type={type}
                response={answer?.responses[type]}
                onChange={(response) => updateResponse(type, response)}
              />
            ))}
          </div>
          {error ? (
            <p className="mt-3 text-sm text-rose-600" role="alert">
              {error}
            </p>
          ) : null}
          <div className="sticky bottom-3 z-10 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/95 p-3 shadow-lg shadow-slate-200/70 backdrop-blur">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => {
                const previousIndex = Math.max(0, currentIndex - 1);
                setCurrentIndex(previousIndex);
                setError(null);
                writeSession({
                  questionSet,
                  answers,
                  currentIndex: previousIndex,
                  status: "answering",
                });
              }}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 disabled:opacity-40"
            >
              上一题
            </button>
            <button
              type="button"
              onClick={handlePrimaryAction}
              className="rounded-xl bg-slate-950 px-5 py-2.5 text-sm font-semibold text-white"
            >
              {
                capabilityFlowActionLabels[
                  resolveCapabilityFlowAction({
                    isLast,
                    isAnswered: isComplete(question, answer),
                  })
                ]
              }
            </button>
          </div>
        </>
      ) : status === "generating" ? (
        <LoadingState title="正在生成验证题…" description="题目会严格来自当前能力模型。" />
      ) : status === "submitting" ? (
        <LoadingState title="正在提交本轮验证…" description="正在保存你的回答，请稍候。" />
      ) : status === "analyzing" ? (
        <LoadingState
          title="AI正在分析你的回答，重新校准能力等级"
          description="系统会对照能力模型评价标准生成可追溯的校准结果。"
        />
      ) : status === "completed" ? (
        <CompletionResult completion={completion} />
      ) : (
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.16em] text-blue-600">
              DYNAMIC CALIBRATION
            </p>
            <h2 className="mt-2 text-xl font-semibold">{title}</h2>
            <p className="mt-2 text-sm leading-7 text-slate-600">{description}</p>
            {error ? (
              <p className="mt-2 text-sm text-rose-600" role="alert">
                {error}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => void generate()}
            className="shrink-0 rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white"
          >
            {actionLabel}
          </button>
        </div>
      )}
    </section>
  );
}

function LoadingState({ title, description }: { title: string; description: string }) {
  return (
    <div className="py-6 text-center">
      <span className="mx-auto block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" />
      <h2 className="mt-4 text-lg font-semibold">{title}</h2>
      <p className="mt-2 text-sm text-slate-500">{description}</p>
    </div>
  );
}

function CompletionResult({
  completion,
}: {
  completion: CapabilityAssessmentCompletion | null;
}) {
  if (!completion) {
    return (
      <div>
        <p className="text-xs font-semibold text-emerald-600">CALIBRATION COMPLETE</p>
        <h2 className="mt-2 text-xl font-semibold">本轮能力校准已完成</h2>
        <p className="mt-3 text-sm leading-7 text-slate-600">
          校准结果已保存，职业能力画像会在返回页面后同步更新。
        </p>
      </div>
    );
  }

  const afterById = new Map(
    completion.afterAssessments.map((assessment) => [assessment.competencyId, assessment]),
  );
  return (
    <div>
      <p className="text-xs font-semibold text-emerald-600">CALIBRATION COMPLETE</p>
      <h2 className="mt-2 text-xl font-semibold">本轮能力校准已完成</h2>
      <p className="mt-3 text-sm leading-7 text-slate-600">
        回答已经保存，校准结果也已回写职业能力画像。Unknown 仅表示当前材料仍不足，不代表能力为零。
      </p>

      <section className="mt-6 rounded-2xl border border-white bg-white/70 p-4" aria-labelledby="assessment-levels-title">
        <h3 id="assessment-levels-title" className="text-sm font-semibold text-slate-900">
          验证前 → 验证后能力等级
        </h3>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {completion.beforeAssessments.map((before) => {
            const after = afterById.get(before.competencyId);
            return (
              <div key={before.competencyId} className="rounded-xl bg-white px-3 py-3">
                <p className="text-xs font-semibold text-slate-700">{before.competencyName}</p>
                <p className="mt-1 text-sm text-slate-600">
                  {levelLabel(before.level)} <span className="mx-1 text-slate-300">→</span>{" "}
                  <strong className="text-slate-950">{levelLabel(after?.level ?? null)}</strong>
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mt-4 rounded-2xl border border-white bg-white/70 p-4" aria-labelledby="assessment-gap-title">
        <h3 id="assessment-gap-title" className="text-sm font-semibold text-slate-900">
          当前 Gap 变化
        </h3>
        <div className="mt-3 space-y-3">
          {completion.gapChanges.map((change) => (
            <div key={change.competencyId} className="rounded-xl bg-white px-3 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">{change.competencyName}</span>
                <span className="text-slate-400">目标 {change.targetLevel}</span>
              </div>
              <p className="mt-2 leading-6 text-slate-600">
                {change.before.gapLevel === null
                  ? "验证前：待验证"
                  : `验证前：Gap ${change.before.gapLevel}`}
                <span className="mx-2 text-slate-300">→</span>
                {change.after.gapLevel === null
                  ? "验证后：待验证"
                  : `验证后：Gap ${change.after.gapLevel}`}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-4 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4" aria-labelledby="assessment-next-step-title">
        <h3 id="assessment-next-step-title" className="text-sm font-semibold text-emerald-900">
          后续成长建议
        </h3>
        <p className="mt-2 text-sm leading-7 text-emerald-800">{completion.nextStep}</p>
      </section>
    </div>
  );
}
