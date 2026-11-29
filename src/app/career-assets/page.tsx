"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";

import { AttachmentExpiryList } from "@/components/attachment-expiry-list";
import { BackButton } from "@/components/back-button";
import { isCareerGapAnalysisCurrent } from "@/lib/career-gap-context";
import {
  loadActiveTargetRoleProfile,
  getCareerWorkspaceSnapshot,
  loadCareerAssets,
  loadCareerGapAnalysis,
  loadCareerProfileCalibration,
  loadGrowthRecord,
  loadSelectedCareerGoal,
  loadUserProfile,
} from "@/lib/career-session-storage";
import { formatRoleNameForDisplay } from "@/lib/supported-career-goal";
import { buildAbilityProfile } from "@/services/ability-profile-service";
import type { CareerAsset, CareerAssetType } from "@/types/career-asset";

const assetTypeLabels: Record<CareerAssetType, string> = {
  project: "项目",
  document: "文档",
  case: "案例",
  interview: "面试资产",
  portfolio: "作品集",
};

const assetTypeStyles: Record<CareerAssetType, string> = {
  project: "bg-violet-50 text-violet-700",
  document: "bg-blue-50 text-blue-700",
  case: "bg-emerald-50 text-emerald-700",
  interview: "bg-amber-50 text-amber-700",
  portfolio: "bg-rose-50 text-rose-700",
};

type CareerAssetsPageState =
  | { status: "loading" }
  | { status: "missing-context" }
  | {
      status: "ready";
      targetRole: string;
      assets: CareerAsset[];
      abilityIdByName: Map<string, string>;
    };

function subscribeToCareerSession(): () => void {
  return () => undefined;
}

export default function CareerAssetsPage() {
  const sessionSnapshot = useSyncExternalStore(
    subscribeToCareerSession,
    getCareerWorkspaceSnapshot,
    () => "",
  );
  const pageState = useMemo<CareerAssetsPageState>(() => {
    if (!sessionSnapshot) return { status: "loading" };

    const profile = loadUserProfile();
    const goal = loadSelectedCareerGoal();
    if (!profile || !goal || goal.profileId !== profile.id) {
      return { status: "missing-context" };
    }

    const gapAnalysis = loadCareerGapAnalysis();
    const currentGapAnalysis = isCareerGapAnalysisCurrent(
      gapAnalysis,
      goal.goalId,
      loadActiveTargetRoleProfile(goal.goalId),
      loadCareerProfileCalibration(),
    )
      ? gapAnalysis
      : null;
    const abilityProfile = buildAbilityProfile(
      profile,
      goal,
      loadGrowthRecord(),
      currentGapAnalysis,
    );
    const abilityIdByName = new Map(
      abilityProfile.abilities.map((ability) => [
        ability.abilityName.toLocaleLowerCase(),
        ability.abilityId,
      ]),
    );
    const assets = loadCareerAssets()
      .filter(
        (asset) =>
          asset.profileId === profile.id && asset.goalId === goal.goalId,
      )
      .toSorted((left, right) =>
        right.createdTime.localeCompare(left.createdTime),
      );

    return {
      status: "ready",
      targetRole: goal.roleName,
      assets,
      abilityIdByName,
    };
  }, [sessionSnapshot]);

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-28 top-20 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
        <div className="absolute -right-32 top-0 size-[30rem] rounded-full bg-violet-200/35 blur-3xl" />
        <div className="absolute bottom-[-14rem] left-1/3 size-[32rem] rounded-full bg-amber-100/40 blur-3xl" />
      </div>

      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 lg:px-10">
        <header><BackButton /></header>

        {pageState.status === "loading" ? (
          <StatusCard title="正在读取职业资产…" />
        ) : pageState.status === "missing-context" ? (
          <StatusCard
            title="还没有职业目标"
            description="请先完成职业画像并确认目标岗位。"
            href="/onboarding"
            action="开始职业探索"
          />
        ) : (
          <>
            <AttachmentExpiryList className="mt-6" />
            <CareerAssetsContent
              targetRole={pageState.targetRole}
              assets={pageState.assets}
              abilityIdByName={pageState.abilityIdByName}
            />
          </>
        )}
      </div>
    </main>
  );
}

function StatusCard({
  title,
  description,
  href,
  action,
}: {
  title: string;
  description?: string;
  href?: string;
  action?: string;
}) {
  return (
    <section className="flex min-h-[70vh] items-center justify-center" aria-live="polite">
      <div className="w-full max-w-xl rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
        <h1 className="text-2xl font-semibold">{title}</h1>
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

function CareerAssetsContent({
  targetRole,
  assets,
  abilityIdByName,
}: {
  targetRole: string;
  assets: CareerAsset[];
  abilityIdByName: Map<string, string>;
}) {
  const stats = [
    {
      label: "项目数量",
      value: assets.filter((asset) => asset.assetType === "project").length,
      tone: "text-violet-600",
    },
    {
      label: "文档数量",
      value: assets.filter((asset) => asset.assetType === "document").length,
      tone: "text-blue-600",
    },
    {
      label: "案例数量",
      value: assets.filter((asset) => asset.assetType === "case").length,
      tone: "text-emerald-600",
    },
    {
      label: "可展示作品",
      value: assets.filter(
        (asset) => asset.showcaseReady ?? asset.source === "task-evaluation",
      ).length,
      tone: "text-rose-600",
    },
  ];

  return (
    <div className="pb-16 pt-12 sm:pt-16">
      <section className="rounded-[2rem] border border-white/90 bg-white/80 p-6 shadow-[0_24px_70px_-35px_rgba(30,41,59,0.3)] backdrop-blur-2xl sm:p-8">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] text-amber-600">CAREER ASSET SYSTEM</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">职业资产中心</h1>
          <p className="mt-4 text-sm leading-7 text-slate-500">
            围绕目标岗位 <span className="font-semibold text-slate-900">{formatRoleNameForDisplay(targetRole)}</span>，沉淀任务成果、项目案例与能力证明。
          </p>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-slate-100 bg-slate-50/75 px-5 py-4">
              <p className="text-xs text-slate-400">{stat.label}</p>
              <p className={`mt-1 text-3xl font-semibold ${stat.tone}`}>{stat.value}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-8" aria-labelledby="asset-list-title">
        <p className="text-xs font-semibold text-blue-600">CAREER EVIDENCE</p>
        <div className="mt-2 flex items-end justify-between gap-4">
          <h2 id="asset-list-title" className="text-2xl font-semibold tracking-tight">职业资产</h2>
          <p className="text-xs text-slate-400">共 {assets.length} 项</p>
        </div>

        {assets.length > 0 ? (
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            {assets.map((asset) => (
              <article key={asset.assetId} className="rounded-[1.75rem] border border-white bg-white/85 p-6 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <span className={`inline-flex rounded-full px-3 py-1 text-[11px] font-semibold ${assetTypeStyles[asset.assetType]}`}>
                      {assetTypeLabels[asset.assetType]}
                    </span>
                    <h3 className="mt-3 text-xl font-semibold tracking-tight">{asset.title}</h3>
                  </div>
                  <time className="shrink-0 text-[11px] text-slate-400" dateTime={asset.createdTime}>
                    {new Date(asset.createdTime).toLocaleDateString("zh-CN")}
                  </time>
                </div>

                <p className="mt-4 text-sm leading-6 text-slate-500">{asset.description}</p>
                <div className="mt-4 rounded-2xl bg-slate-50 px-4 py-3">
                  <p className="line-clamp-3 whitespace-pre-line text-sm leading-6 text-slate-600">{asset.content}</p>
                </div>

                <div className="mt-5">
                  <p className="text-[11px] font-semibold text-slate-400">关联能力</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {asset.relatedAbilities.length > 0 ? asset.relatedAbilities.map((abilityName) => {
                      const abilityId = abilityIdByName.get(abilityName.toLocaleLowerCase());
                      return abilityId ? (
                        <Link
                          key={abilityName}
                          href={`/ability-growth/${encodeURIComponent(abilityId)}`}
                          className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                        >
                          {abilityName} →
                        </Link>
                      ) : (
                        <span key={abilityName} className="rounded-full bg-slate-100 px-3 py-1.5 text-xs text-slate-600">{abilityName}</span>
                      );
                    }) : <span className="text-xs text-slate-400">暂无关联能力</span>}
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-400">
                  <span>来源：Task Evaluation</span>
                  {asset.fileUrl ? (
                    <a href={asset.fileUrl} target="_blank" rel="noreferrer" className="font-semibold text-blue-600 hover:text-blue-700">查看作品链接 →</a>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-[1.75rem] border border-dashed border-slate-200 bg-white/65 px-6 py-12 text-center">
            <p className="text-lg font-semibold text-slate-800">还没有职业资产</p>
            <p className="mt-2 text-sm leading-6 text-slate-500">完成任务并提交可验证成果，通过 Task Evaluation 后会自动沉淀到这里。</p>
            <Link href="/daily-tasks" className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">前往任务中心</Link>
          </div>
        )}
      </section>
    </div>
  );
}
