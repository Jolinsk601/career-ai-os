"use client";

import { useEffect, useState, type FormEvent } from "react";

import { BackButton } from "@/components/back-button";
import {
  loadActiveTargetRoleProfile,
  loadSelectedCareerGoal,
  loadTargetRoleProfiles,
  loadUserProfile,
  saveTargetRoleProfile,
  setActiveTargetRoleProfile,
} from "@/lib/career-session-storage";
import type {
  JDAnalysis,
  JDCompetencyRequirement,
  TargetRoleProfile,
} from "@/types/jd-analysis";

type PageState =
  | { status: "input" }
  | { status: "analyzing" }
  | { status: "error"; message: string }
  | { status: "ready"; analysis: JDAnalysis };

function parseAnalysis(value: unknown): JDAnalysis {
  if (
    typeof value !== "object" ||
    value === null ||
    !("analysis" in value) ||
    typeof value.analysis !== "object" ||
    value.analysis === null ||
    !("competencies" in value.analysis) ||
    !Array.isArray(value.analysis.competencies)
  ) {
    throw new Error("目标岗位画像响应无效。");
  }
  return value.analysis as JDAnalysis;
}

export default function JDAnalysisPage() {
  const [targetRoleName, setTargetRoleName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [jdText, setJDText] = useState("");
  const [history, setHistory] = useState<TargetRoleProfile[]>([]);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [pageState, setPageState] = useState<PageState>({ status: "input" });

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const careerGoal = loadSelectedCareerGoal();
      const profiles = loadTargetRoleProfiles();
      const savedProfile = loadActiveTargetRoleProfile(careerGoal?.goalId);
      setHistory(profiles);
      if (savedProfile) {
        setTargetRoleName(savedProfile.targetRoleName);
        setCompanyName(savedProfile.companyName ?? "");
        setJDText(savedProfile.jdText);
        setPageState({ status: "ready", analysis: savedProfile.analysis });
        return;
      }

      setTargetRoleName(careerGoal?.roleName ?? "AI产品经理");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const clearError = () => {
    if (pageState.status === "error") setPageState({ status: "input" });
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedRoleName = targetRoleName.trim();
    const normalizedCompanyName = companyName.trim();
    const normalizedJD = jdText.trim();
    if (!normalizedRoleName) {
      setPageState({ status: "error", message: "请输入目标岗位名称。" });
      return;
    }
    if (!normalizedJD) {
      setPageState({ status: "error", message: "请粘贴目标岗位JD。" });
      return;
    }

    setPageState({ status: "analyzing" });
    try {
      const activeCareerGoal = loadSelectedCareerGoal();
      const response = await fetch("/api/jd-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roleName: normalizedRoleName,
          companyName: normalizedCompanyName || undefined,
          jdText: normalizedJD,
          templateGoalId: activeCareerGoal?.templateGoalId,
          goalId: activeCareerGoal?.goalId,
        }),
      });
      const payload = (await response.json()) as unknown;
      if (!response.ok) {
        const message =
          typeof payload === "object" &&
          payload !== null &&
          "message" in payload &&
          typeof payload.message === "string"
            ? payload.message
            : typeof payload === "object" &&
                payload !== null &&
                "error" in payload &&
                typeof payload.error === "string"
              ? payload.error
              : "目标岗位画像生成失败，请稍后重试。";
        throw new Error(message);
      }

      const analysis = parseAnalysis(payload);
      const userProfile = loadUserProfile();
      const careerGoal = activeCareerGoal ?? loadSelectedCareerGoal();
      const now = new Date().toISOString();
      try {
        saveTargetRoleProfile({
          id: crypto.randomUUID(),
          profileId: userProfile?.id ?? null,
          goalId: careerGoal?.goalId ?? null,
          source: "jd",
          isActive: true,
          targetRoleName: normalizedRoleName,
          companyName: normalizedCompanyName || null,
          jdText: normalizedJD,
          analysis,
          createdAt: now,
          updatedAt: now,
        });
        setHistory(loadTargetRoleProfiles());
        setSaveMessage(null);
      } catch (saveError) {
        console.error("[TargetRoleProfiles] JD 分析结果保存失败", saveError);
        setSaveMessage("分析已完成，但结果保存失败，请稍后重新保存或分析。");
      }
      setPageState({ status: "ready", analysis });
    } catch (error) {
      setPageState({
        status: "error",
        message:
          error instanceof Error
            ? error.message
            : "目标岗位画像生成失败，请稍后重试。",
      });
    }
  };

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-32 top-24 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
        <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/35 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_78%)]" />
      </div>

      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 lg:px-10">
        <header><BackButton /></header>

        {pageState.status === "ready" ? (
          <JDAnalysisResult
            analysis={pageState.analysis}
            history={history}
            saveMessage={saveMessage}
            onActivate={(profileId) => {
              try {
                if (!setActiveTargetRoleProfile(profileId)) {
                  setSaveMessage("未找到这条历史记录，无法切换。");
                  return;
                }
                const nextHistory = loadTargetRoleProfiles();
                const selected = nextHistory.find(
                  (profile) => profile.id === profileId,
                );
                setHistory(nextHistory);
                setSaveMessage(null);
                if (selected) {
                  setTargetRoleName(selected.targetRoleName);
                  setCompanyName(selected.companyName ?? "");
                  setJDText(selected.jdText);
                  setPageState({ status: "ready", analysis: selected.analysis });
                }
              } catch (error) {
                console.error("[TargetRoleProfiles] 切换 JD 历史失败", error);
                setSaveMessage("切换失败，请稍后重试。");
              }
            }}
            onReset={() => setPageState({ status: "input" })}
          />
        ) : (
          <section className="mx-auto mt-12 max-w-3xl rounded-[2rem] border border-white bg-white/80 p-7 shadow-xl shadow-slate-200/60 backdrop-blur-xl sm:mt-16 sm:p-10">
            <p className="text-xs font-semibold tracking-[0.16em] text-blue-600">
              TARGET ROLE PROFILE
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
              上传目标岗位 JD
            </h1>
            <p className="mt-4 text-sm leading-7 text-slate-500">
              粘贴岗位信息，AI 会基于 Career Competency Engine 的统一能力模型，生成可用于后续 Gap 分析与成长路线的岗位画像。
            </p>

            <form onSubmit={submit} className="mt-7 space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <label className="block text-sm font-semibold text-slate-800">
                  目标岗位名称
                  <input
                    value={targetRoleName}
                    onChange={(event) => {
                      setTargetRoleName(event.target.value);
                      clearError();
                    }}
                    maxLength={160}
                    placeholder="例如：AI 产品经理"
                    className="mt-2.5 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-normal outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                  />
                </label>
                <label className="block text-sm font-semibold text-slate-800">
                  公司名称 <span className="font-normal text-slate-400">（可选）</span>
                  <input
                    value={companyName}
                    onChange={(event) => {
                      setCompanyName(event.target.value);
                      clearError();
                    }}
                    maxLength={160}
                    placeholder="例如：某科技公司"
                    className="mt-2.5 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-normal outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                  />
                </label>
              </div>

              <label htmlFor="jd-text" className="block text-sm font-semibold text-slate-800">
                JD 文本
              </label>
              <textarea
                id="jd-text"
                value={jdText}
                onChange={(event) => {
                  setJDText(event.target.value);
                  clearError();
                }}
                rows={12}
                maxLength={30_000}
                placeholder="复制粘贴岗位职责、任职要求、经验要求等完整 JD 内容…"
                className="-mt-2 w-full resize-y rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 text-sm leading-7 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
              />
              {pageState.status === "error" ? (
                <p className="text-sm font-medium text-rose-600" role="alert">
                  {pageState.message}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={pageState.status === "analyzing"}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60"
              >
                {pageState.status === "analyzing" ? (
                  <>
                    <span className="mr-2 size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true" />
                    正在生成岗位能力画像…
                  </>
                ) : (
                  "让 AI 分析岗位 JD"
                )}
              </button>
            </form>
          </section>
        )}
      </div>
    </main>
  );
}

function JDAnalysisResult({
  analysis,
  history,
  saveMessage,
  onActivate,
  onReset,
}: {
  analysis: JDAnalysis;
  history: TargetRoleProfile[];
  saveMessage: string | null;
  onActivate: (profileId: string) => void;
  onReset: () => void;
}) {
  const { roleInfo } = analysis;
  const requiredCompetencies = analysis.competencies.filter(
    (item) => item.requirementType === "required",
  );
  const bonusCompetencies = analysis.competencies.filter(
    (item) => item.requirementType === "bonus",
  );

  return (
    <div className="pb-16 pt-10 sm:pt-14">
      <section className="rounded-[2rem] border border-white bg-white/80 p-6 shadow-xl shadow-slate-200/60 backdrop-blur-xl sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-blue-600">
              TARGET ROLE PROFILE
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">
              {roleInfo.roleName}
            </h1>
            <div className="mt-4 flex flex-wrap gap-2 text-sm text-slate-600">
              {roleInfo.companyName ? (
                <span className="rounded-lg bg-violet-50 px-3 py-1.5 text-violet-700">
                  {roleInfo.companyName}
                </span>
              ) : null}
              {roleInfo.industry ? (
                <span className="rounded-lg bg-blue-50 px-3 py-1.5 text-blue-700">
                  {roleInfo.industry}
                </span>
              ) : null}
              {roleInfo.experienceRequirement ? (
                <span className="rounded-lg bg-slate-100 px-3 py-1.5">
                  {roleInfo.experienceRequirement}
                </span>
              ) : null}
            </div>
            {saveMessage ? (
              <p className="mt-4 text-xs font-medium text-rose-600" role="alert">
                {saveMessage}
              </p>
            ) : (
              <p className="mt-4 text-xs font-medium text-emerald-700">
                已保存到 Career OS，可供后续 Gap 分析与成长路线读取。
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onReset}
            className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
          >
            分析新的 JD
          </button>
        </div>
      </section>

      {history.length > 0 ? (
        <section className="mt-7 rounded-[1.75rem] border border-white bg-white/80 p-6 shadow-lg shadow-slate-200/40 backdrop-blur-xl sm:p-8">
          <p className="text-xs font-semibold text-blue-600">JD HISTORY</p>
          <h2 className="mt-2 text-xl font-semibold">岗位 JD 分析历史</h2>
          <p className="mt-2 text-sm text-slate-500">
            当前生效版本会作为首页、Gap 分析与成长路线的目标岗位能力来源。
          </p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {[...history].reverse().map((profile) => (
              <article key={profile.id} className={`rounded-2xl border p-4 ${profile.isActive ? "border-blue-300 bg-blue-50/70" : "border-slate-200 bg-slate-50"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-slate-900">{profile.targetRoleName}</h3>
                    <p className="mt-1 text-xs text-slate-500">{profile.companyName ?? "未填写公司"}</p>
                  </div>
                  {profile.isActive ? (
                    <span className="rounded-full bg-blue-600 px-2.5 py-1 text-[10px] font-semibold text-white">当前生效</span>
                  ) : (
                    <button type="button" onClick={() => onActivate(profile.id)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-blue-300 hover:text-blue-700">设为当前</button>
                  )}
                </div>
                <p className="mt-3 text-[11px] text-slate-400">
                  {new Date(profile.createdAt).toLocaleString("zh-CN")}
                  <span className="mx-1.5">·</span>
                  {profile.analysis.competencies.length} 项能力要求
                </p>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-7 rounded-[1.75rem] border border-white bg-white/80 p-6 shadow-lg shadow-slate-200/40 backdrop-blur-xl sm:p-8">
        <p className="text-xs font-semibold text-violet-600">CORE RESPONSIBILITIES</p>
        <h2 className="mt-2 text-xl font-semibold">核心职责</h2>
        {analysis.responsibilities.length > 0 ? (
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {analysis.responsibilities.map((responsibility, index) => (
              <li key={`${index}-${responsibility.description}`} className="rounded-xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-700">
                {responsibility.description}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-slate-500">JD 中未提取到明确的核心职责。</p>
        )}
      </section>

      <CompetencySection
        eyebrow="REQUIRED SKILLS"
        title="必备技能与等级要求"
        requirements={requiredCompetencies}
        emptyText="JD 中未提取到明确的必备技能。"
        tone="blue"
      />
      <CompetencySection
        eyebrow="BONUS COMPETENCIES"
        title="加分能力"
        requirements={bonusCompetencies}
        emptyText="该 JD 未明确列出加分能力。"
        tone="emerald"
      />

      {analysis.unmatchedRequirements.length > 0 ? (
        <section className="mt-7 rounded-[1.75rem] border border-amber-100 bg-amber-50/80 p-6 sm:p-8">
          <p className="text-xs font-semibold text-amber-700">UNMATCHED REQUIREMENTS</p>
          <h2 className="mt-2 text-xl font-semibold text-amber-950">未匹配需求</h2>
          <p className="mt-2 text-sm leading-6 text-amber-800">
            以下要求未强行映射到现有能力库，保留供后续人工审查。
          </p>
          <ul className="mt-4 space-y-2 text-sm text-amber-900">
            {analysis.unmatchedRequirements.map((item, index) => (
              <li key={`${index}-${item.description}`} className="rounded-xl bg-white/70 px-4 py-3">
                {item.description}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function CompetencySection({
  eyebrow,
  title,
  requirements,
  emptyText,
  tone,
}: {
  eyebrow: string;
  title: string;
  requirements: JDCompetencyRequirement[];
  emptyText: string;
  tone: "blue" | "emerald";
}) {
  const eyebrowClass = tone === "blue" ? "text-cyan-600" : "text-emerald-600";
  const badgeClass = tone === "blue" ? "bg-blue-50 text-blue-700" : "bg-emerald-50 text-emerald-700";

  return (
    <section className="mt-7 overflow-hidden rounded-[1.75rem] border border-white bg-white/85 shadow-xl shadow-slate-200/50 backdrop-blur-xl">
      <div className="border-b border-slate-100 px-6 py-5 sm:px-8">
        <p className={`text-xs font-semibold ${eyebrowClass}`}>{eyebrow}</p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h2>
      </div>
      {requirements.length > 0 ? (
        <div className="divide-y divide-slate-100">
          {requirements.map((requirement) => (
            <article
              key={requirement.competencyId}
              className="grid gap-4 px-6 py-6 md:grid-cols-[1.05fr_0.35fr_1.7fr] md:gap-5 md:px-8"
            >
              <div>
                <h3 className="font-semibold text-slate-900">
                  {requirement.competencyName}
                </h3>
                <p className="mt-1 font-mono text-[11px] text-slate-400">
                  {requirement.competencyId}
                </p>
              </div>
              <div>
                <span className={`inline-flex rounded-lg px-2.5 py-1.5 text-xs font-semibold ${badgeClass}`}>
                  {requirement.requiredLevel}
                </span>
              </div>
              <div>
                <p className="text-sm leading-6 text-slate-700">{requirement.reasoning}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {requirement.evidenceCriteria.map((criterion) => (
                    <span key={criterion} className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
                      {criterion}
                    </span>
                  ))}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="px-6 py-6 text-sm text-slate-500 sm:px-8">{emptyText}</p>
      )}
    </section>
  );
}
