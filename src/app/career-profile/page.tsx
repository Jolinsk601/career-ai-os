"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import { BackButton } from "@/components/back-button";
import { PrivacyConsentDialog } from "@/components/privacy-consent-dialog";
import { withRequireAuth } from "@/components/require-auth";
import {
  loadCareerProfileCalibration,
  loadCareerGapAnalysis,
  loadResumeProfileDraft,
  loadSelectedCareerGoal,
  loadActiveTargetRoleProfile,
  loadCompletedCapabilities,
  loadGrowthRoadmap,
  loadUserProfile,
  saveCareerProfileCalibration,
  saveCareerGapAnalysis,
  saveGrowthRoadmap,
  saveResumeProfileDraft,
  saveUserProfile,
} from "@/lib/career-session-storage";
import {
  RESUME_FILE_LIMITS,
  validateResumeFile,
} from "@/lib/resume-file";
import { acceptPrivacyConsent, hasPrivacyConsent } from "@/lib/privacy-consent";
import { formatRoleNameForDisplay } from "@/lib/supported-career-goal";
import { careerOsSyncService } from "@/services/career-os-sync-service";
import {
  CareerProfileAuthenticationError,
  CareerProfileUsageLimitError,
  careerProfileCalibrationService,
} from "@/services/career-profile-calibration";
import type { AbilityLevel } from "@/types/ability";
import type { CareerGoal } from "@/types/career-goal";
import type {
  CareerProfileCalibration,
  ResumeProfileDraft,
} from "@/types/career-profile";

type CareerProfilePageState =
  | { status: "loading" }
  | { status: "analyzing" }
  | { status: "missing-profile" }
  | { status: "missing-goal" }
  | { status: "missing-resume" }
  | { status: "auth-required" }
  | { status: "error"; message: string }
  | {
      status: "usage-limit";
      code: "DAILY_LIMIT_REACHED" | "TOKEN_BUDGET_EXCEEDED";
      message: string;
    }
  | {
      status: "ready";
      goal: CareerGoal;
      calibration: CareerProfileCalibration;
    };

function AbilityLevelBadge({ level }: { level: AbilityLevel }) {
  return (
    <span className="rounded-lg bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-white">
      Lv{level}
    </span>
  );
}

function CareerProfilePage() {
  const router = useRouter();
  const [pageState, setPageState] = useState<CareerProfilePageState>({
    status: "loading",
  });
  const [reloadToken, setReloadToken] = useState(0);
  const [pendingResumeFile, setPendingResumeFile] = useState<File | null>(null);

  useEffect(() => {
    let isCancelled = false;

    const calibrateProfile = async () => {
      await Promise.resolve();
      if (isCancelled) return;

      const profile = loadUserProfile();
      if (!profile) {
        setPageState({ status: "missing-profile" });
        return;
      }

      const goal = loadSelectedCareerGoal();
      if (!goal || goal.profileId !== profile.id) {
        setPageState({ status: "missing-goal" });
        return;
      }

      const resume = loadResumeProfileDraft();
      if (
        !resume ||
        resume.profileId !== profile.id ||
        resume.goalId !== goal.goalId
      ) {
        setPageState({ status: "missing-resume" });
        return;
      }

      const isResumeUpdateMode =
        new URLSearchParams(window.location.search).get("mode") === "resume";
      if (isResumeUpdateMode && reloadToken === 0) {
        setPageState({ status: "missing-resume" });
        return;
      }

      const existingCalibration = loadCareerProfileCalibration();
      if (
        existingCalibration?.profileId === profile.id &&
        existingCalibration.goalId === goal.goalId &&
        existingCalibration.resumeSavedAt === resume.savedAt &&
        existingCalibration.calculationVersion === "v1.0-competency-engine"
      ) {
        setPageState({
          status: "ready",
          goal,
          calibration: existingCalibration,
        });
        return;
      }

      if (resume.source === "file" && !resume.textContent && !pendingResumeFile) {
        setPageState({ status: "missing-resume" });
        return;
      }

      try {
        setPageState({ status: "analyzing" });
        const calibration =
          await careerProfileCalibrationService.calibrateCareerProfile(
            profile,
            goal,
            resume,
            pendingResumeFile,
        );
        if (!isCancelled) {
          const expectedGapUpdatedAt =
            loadCareerGapAnalysis()?.updatedAt ?? null;
          saveUserProfile(calibration.calibratedProfile);
          saveCareerProfileCalibration(calibration);
          if (reloadToken > 0) {
            setPageState({ status: "loading" });
            const activeTargetRoleProfile = loadActiveTargetRoleProfile(
              goal.goalId,
            );
            if (activeTargetRoleProfile) {
              const { gapAnalysis, roadmap } =
                await careerOsSyncService.synchronizeCareerPlan(
                calibration.calibratedProfile,
                goal,
                  activeTargetRoleProfile,
                  calibration,
                  loadCompletedCapabilities(),
                  loadGrowthRoadmap(),
              );
              if (isCancelled) return;
              if (!saveCareerGapAnalysis(gapAnalysis, expectedGapUpdatedAt)) {
                throw new Error("CAREER_GAP_ANALYSIS_WRITE_CONFLICT");
              }
              saveGrowthRoadmap(roadmap);
            }
            router.replace("/");
            return;
          }
          setPageState({ status: "ready", goal, calibration });
        }
      } catch (error) {
        if (!isCancelled) {
          setPageState(
            error instanceof CareerProfileAuthenticationError
              ? { status: "auth-required" }
              : error instanceof CareerProfileUsageLimitError
              ? { status: "usage-limit", code: error.code, message: error.message }
              : {
                  status: "error",
                  message:
                    error instanceof Error && error.message
                      ? error.message
                      : "简历分析失败。",
                },
          );
        }
      }
    };

    void calibrateProfile();

    return () => {
      isCancelled = true;
    };
  }, [pendingResumeFile, reloadToken, router]);

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-32 top-24 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
        <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/35 blur-3xl" />
        <div className="absolute bottom-[-16rem] left-1/3 size-[32rem] rounded-full bg-blue-200/20 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_78%)]" />
      </div>

      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 lg:px-10">
        <header><BackButton /></header>

        {pageState.status === "loading" ? (
          <CenteredMessage title="职引 正在同步职业画像、Gap 与成长路线…" loading />
        ) : pageState.status === "analyzing" ? (
          <ResumeAnalysisProgress />
        ) : pageState.status === "missing-profile" ? (
          <CenteredMessage
            title="还没有初始职业画像"
            description="请先完成职业状态选择和快速问卷。"
            href="/onboarding"
            action="开始职业探索"
          />
        ) : pageState.status === "missing-goal" ? (
          <CenteredMessage
            title="还没有确认职业目标"
            description="请先确认下一阶段目标，再校准职业画像。"
            href="/career-goals"
            action="确认职业目标"
          />
        ) : pageState.status === "missing-resume" ? (
          <ResumeUploadPanel
            onSaved={(file) => {
              setPendingResumeFile(file);
              setReloadToken((value) => value + 1);
            }}
          />
        ) : pageState.status === "error" ? (
          <CenteredMessage
            title="简历分析失败"
            description={pageState.message}
            href="/"
            action="返回 职引"
          />
        ) : pageState.status === "auth-required" ? (
          <CenteredMessage
            title="需要登录才能进行简历分析"
            description="请登录后再试。"
            href="/login"
            action="去登录"
          />
        ) : pageState.status === "usage-limit" ? (
          <CenteredMessage
            title={
              pageState.code === "DAILY_LIMIT_REACHED"
                ? "今日免费额度已用完"
                : "今日 Token 额度已用完"
            }
            description={pageState.message}
            href="/"
            action="返回 职引"
          />
        ) : (
          <CareerProfileContent
            goal={pageState.goal}
            calibration={pageState.calibration}
          />
        )}
      </div>
    </main>
  );
}

export default withRequireAuth(CareerProfilePage);

const resumeAnalysisStages = [
  "正在读取简历文件...",
  "正在提取你的职业经历...",
  "正在分析能力模型...",
  "正在生成职业画像...",
] as const;

function ResumeAnalysisProgress() {
  const [stageIndex, setStageIndex] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setStageIndex((current) =>
        Math.min(current + 1, resumeAnalysisStages.length - 1),
      );
    }, 10_000);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <section
      className="flex min-h-[70vh] items-center justify-center"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="w-full max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 shadow-xl shadow-slate-200/60 backdrop-blur-xl sm:p-10">
        <div className="flex items-start gap-4">
          <span
            className="mt-1 block size-8 shrink-0 animate-spin rounded-full border-[3px] border-blue-100 border-t-blue-600"
            aria-hidden="true"
          />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              正在分析你的简历...
            </h1>
            <p className="mt-2 text-sm leading-7 text-slate-500">
              预计需要 30-60 秒，请耐心等待
            </p>
          </div>
        </div>

        <div className="mt-8 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-blue-600 to-violet-500 transition-[width] duration-700"
            style={{
              width: `${((stageIndex + 1) / resumeAnalysisStages.length) * 100}%`,
            }}
          />
        </div>

        <ol className="mt-7 space-y-4">
          {resumeAnalysisStages.map((stage, index) => {
            const isComplete = index < stageIndex;
            const isActive = index === stageIndex;

            return (
              <li
                key={stage}
                className={`flex items-center gap-3 text-sm transition-colors ${
                  isActive
                    ? "font-semibold text-slate-900"
                    : isComplete
                      ? "text-blue-600"
                      : "text-slate-400"
                }`}
              >
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                    isActive
                      ? "bg-blue-600 text-white shadow-md shadow-blue-200"
                      : isComplete
                        ? "bg-blue-50 text-blue-600"
                        : "bg-slate-100 text-slate-400"
                  }`}
                  aria-hidden="true"
                >
                  {isComplete ? "✓" : index + 1}
                </span>
                <span>{stage}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

// 与后端共用 src/lib/resume-file.ts：简历只收 .docx / .pdf，≤10MB。
const acceptedResumeTypes = RESUME_FILE_LIMITS.acceptedExtensions.join(",");

function ResumeUploadPanel({
  onSaved,
}: {
  onSaved: (file: File | null) => void;
}) {
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeText, setResumeText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showConsent, setShowConsent] = useState(false);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const pendingFileRef = useRef<File | null>(null);

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) {
      setResumeFile(null);
      return;
    }
    const validation = validateResumeFile({
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
    });
    if (!validation.ok) {
      setResumeFile(null);
      setError(validation.message);
      return;
    }
    if (!hasPrivacyConsent()) {
      pendingFileRef.current = file;
      setShowConsent(true);
      return;
    }
    setResumeFile(file);
    setResumeText("");
    setError(null);
  };

  const submitResume = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hasPrivacyConsent()) {
      setShowConsent(true);
      return;
    }
    const profile = loadUserProfile();
    const goal = loadSelectedCareerGoal();
    if (!profile || !goal || goal.profileId !== profile.id) return;
    if (!resumeFile && !resumeText.trim()) {
      setError("请选择简历文件，或粘贴文本简历。");
      return;
    }
    if (resumeFile) {
      const validation = validateResumeFile({
        fileName: resumeFile.name,
        mimeType: resumeFile.type,
        size: resumeFile.size,
      });
      if (!validation.ok) {
        setError(validation.message);
        return;
      }
    }
    const fileText =
      resumeFile &&
      (resumeFile.type === "text/plain" || /\.txt$/i.test(resumeFile.name))
        ? await resumeFile.text()
        : null;
    const draft: ResumeProfileDraft = {
      profileId: profile.id,
      goalId: goal.goalId,
      source: resumeFile ? "file" : "text",
      fileName: resumeFile?.name ?? null,
      fileType: resumeFile?.type || null,
      textContent: resumeFile ? fileText : resumeText.trim(),
      savedAt: new Date().toISOString(),
    };
    saveResumeProfileDraft(draft);
    onSaved(resumeFile);
  };

  return (
    <section className="mx-auto mt-16 max-w-2xl rounded-[2rem] border border-white bg-white/80 p-7 shadow-xl shadow-slate-200/60 backdrop-blur-xl sm:p-9">
      <p className="text-xs font-semibold text-blue-600">CAREER PROFILE</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">完善职业画像</h1>
      <p className="mt-3 text-sm leading-7 text-slate-500">
        上传简历或粘贴经历文本，校准快速问卷生成的初始能力画像。
      </p>
      <form onSubmit={submitResume} className="mt-6">
        <p className="mb-2 text-[11px] leading-5 text-slate-400">
          支持 PDF 与 Word（.docx），单个文件 ≤ 10MB；扫描件 PDF 需要先转成可复制文字的版本。
        </p>
        <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-5 py-4 text-sm text-slate-600">
          <span>{resumeFile?.name ?? "选择 PDF 或 Word（.docx）简历"}</span>
          <span className="font-semibold text-blue-700">选择文件</span>
          <input type="file" accept={acceptedResumeTypes} onChange={chooseFile} className="sr-only" />
        </label>
        <div className="my-4 flex items-center gap-3 text-xs text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />或粘贴文本简历<span className="h-px flex-1 bg-slate-200" />
        </div>
        <textarea ref={pasteRef} value={resumeText} onFocus={() => { if (!hasPrivacyConsent()) setShowConsent(true); }} onChange={(event) => { setResumeText(event.target.value); if (event.target.value) setResumeFile(null); setError(null); }} rows={6} placeholder="粘贴工作经历、项目经历和技能信息…" className="w-full resize-y rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-7 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100" />
        {error ? <p className="mt-3 text-xs font-medium text-rose-600" role="alert">{error}</p> : null}
        {error && /加密|扫描|图片|过大|无法提取|10MB|粘贴文本|不是有效的 PDF|文件为空/.test(error) ? (
          <button
            type="button"
            onClick={() => {
              setResumeFile(null);
              setError(null);
              pasteRef.current?.focus();
            }}
            className="mt-3 text-sm font-semibold text-slate-950 underline"
          >
            一键切换为粘贴文本简历
          </button>
        ) : null}
        {showConsent ? (
          <PrivacyConsentDialog
            onAccept={() => {
              acceptPrivacyConsent();
              setShowConsent(false);
              if (pendingFileRef.current) {
                setResumeFile(pendingFileRef.current);
                setResumeText("");
                pendingFileRef.current = null;
              }
            }}
          />
        ) : null}
        <button type="submit" className="mt-5 h-11 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">上传并校准画像</button>
      </form>
    </section>
  );
}

function CenteredMessage({
  title,
  description,
  href,
  action,
  loading = false,
}: {
  title: string;
  description?: string;
  href?: string;
  action?: string;
  loading?: boolean;
}) {
  return (
    <section className="flex min-h-[70vh] items-center justify-center" aria-live="polite">
      <div className="w-full max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
        {loading ? (
          <span className="mx-auto block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
        ) : null}
        <h1 className={`${loading ? "mt-4 text-lg" : "text-2xl"} font-semibold tracking-tight`}>
          {title}
        </h1>
        {description ? <p className="mt-3 text-sm leading-7 text-slate-500">{description}</p> : null}
        {href && action ? (
          <Link href={href} className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">
            {action}
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function CareerProfileContent({
  goal,
  calibration,
}: {
  goal: CareerGoal;
  calibration: CareerProfileCalibration;
}) {
  const unknownAssessments = calibration.abilityAssessments.filter(
    (assessment) => assessment.assessmentStatus === "unknown",
  );

  return (
    <div className="pb-16 pt-12 sm:pt-16">
      <section className="rounded-[2rem] border border-white/90 bg-white/75 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold tracking-[0.18em] text-blue-600">CALIBRATED CAREER PROFILE</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">你的职业能力画像</h1>
            <p className="mt-4 text-sm leading-7 text-slate-500 sm:text-base">
              已结合快速问卷与{calibration.sourceLabel}完成第一阶段能力校准。
            </p>
            <p className="mt-2 text-sm text-slate-500">
              当前目标：<span className="font-semibold text-slate-800">{formatRoleNameForDisplay(goal.roleName)}</span>
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 px-5 py-4 text-white shadow-lg shadow-blue-200">
              <p className="text-xs text-white/70">已有能力</p>
              <p className="mt-1 text-3xl font-semibold">{Math.round(calibration.targetMatchScore * 100)}%</p>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50 px-5 py-4 text-amber-950">
              <p className="text-xs text-amber-700">待提升</p>
              <p className="mt-1 text-3xl font-semibold">{100 - Math.round(calibration.targetMatchScore * 100)}%</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8 rounded-[1.75rem] border border-white bg-white/80 p-6 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.35)] backdrop-blur-xl sm:p-8" aria-labelledby="current-abilities-title">
        <p className="text-xs font-semibold text-cyan-600">CURRENT ABILITIES</p>
        <h2 id="current-abilities-title" className="mt-2 text-2xl font-semibold tracking-tight">当前能力标签</h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {calibration.currentAbilityTags.map((ability) => (
            <article key={ability.id} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-800">{ability.name}</h3>
                <AbilityLevelBadge level={ability.level} />
              </div>
              <p className="mt-3 line-clamp-2 text-xs leading-6 text-slate-500">
                {ability.reasoning ?? ability.evidence[ability.evidence.length - 1]}
              </p>
            </article>
          ))}
        </div>
      </section>

      {unknownAssessments.length > 0 ? (
        <section
          className="mt-8 rounded-[1.75rem] border border-slate-200 bg-white/80 p-6 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.25)] backdrop-blur-xl sm:p-8"
          aria-labelledby="unknown-abilities-title"
        >
          <p className="text-xs font-semibold text-slate-500">PENDING VERIFICATION</p>
          <h2 id="unknown-abilities-title" className="mt-2 text-2xl font-semibold tracking-tight">
            待验证能力
          </h2>
          <p className="mt-3 text-sm leading-7 text-slate-500">
            当前没有找到足够证据判断这些能力等级。补充相关项目、作品或面试案例后，系统会重新评估。
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {unknownAssessments.map((assessment) => (
              <article key={assessment.competencyId} className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-800">{assessment.competency}</h3>
                  <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-100">
                    Unknown｜待验证
                  </span>
                </div>
                <p className="mt-3 line-clamp-3 text-xs leading-6 text-slate-500">
                  {assessment.reasoning}
                </p>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="rounded-[1.75rem] border border-emerald-100 bg-emerald-50/70 p-6 sm:p-7" aria-labelledby="strengths-title">
          <p className="text-xs font-semibold text-emerald-700">STRENGTHS</p>
          <h2 id="strengths-title" className="mt-2 text-xl font-semibold">用户优势</h2>
          <div className="mt-5 flex flex-wrap gap-2">
            {calibration.strengths.map((strength) => (
              <span key={strength} className="rounded-xl bg-white px-3 py-2 text-sm font-medium text-emerald-800 shadow-sm">{strength}</span>
            ))}
          </div>
        </section>

        <section className="rounded-[1.75rem] border border-amber-100 bg-amber-50/70 p-6 sm:p-7" aria-labelledby="gaps-title">
          <p className="text-xs font-semibold text-amber-700">ABILITY GAPS</p>
          <h2 id="gaps-title" className="mt-2 text-xl font-semibold">能力缺口预览</h2>
          {calibration.abilityGaps.length > 0 ? (
            <ul className="mt-5 space-y-3 text-sm text-slate-700">
              {calibration.abilityGaps.map((gap) => (
                <li key={gap} className="rounded-xl bg-white px-4 py-3 shadow-sm">需要补充：{gap}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-5 text-sm leading-7 text-emerald-700">当前核心能力证据与目标要求基本匹配。</p>
          )}
        </section>
      </div>

      <section className="mt-8 rounded-[1.75rem] bg-slate-950 p-6 text-white shadow-xl shadow-slate-300 sm:p-8" aria-labelledby="match-analysis-title">
        <p className="text-xs font-semibold text-cyan-300">TARGET MATCH ANALYSIS</p>
        <h2 id="match-analysis-title" className="mt-2 text-2xl font-semibold">与目标岗位匹配分析</h2>
        <ul className="mt-6 grid gap-3 sm:grid-cols-3">
          {calibration.matchReasons.map((reason, index) => (
            <li key={reason} className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm leading-6 text-white/75">
              <span className="mr-2 text-cyan-300">0{index + 1}</span>{reason}
            </li>
          ))}
        </ul>
        <p className="mt-7 border-t border-white/10 pt-6 text-sm text-white/60">
          职引 已自动同步能力 Gap 与成长路线，可从工作台按需查看完整结果。
        </p>
      </section>

      <p className="mt-6 text-center text-xs leading-6 text-slate-400">
        当前能力等级由 Career Competency Engine 基于简历经历事实、评价维度与等级标准生成。
      </p>
    </div>
  );
}
