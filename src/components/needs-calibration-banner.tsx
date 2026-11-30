"use client";

import Link from "next/link";

import {
  needsCalibrationCopy,
  type NeedsCalibrationItem,
  type NeedsCalibrationKind,
} from "@/lib/reassessment-readiness";

const CALIBRATION_HREF = "/ability-growth#capability-calibration";

export function NeedsCalibrationBanner({
  kind,
  items,
}: {
  kind: NeedsCalibrationKind;
  items: readonly NeedsCalibrationItem[];
}) {
  if (items.length === 0) return null;
  const copy = needsCalibrationCopy(kind, items);
  const tone =
    kind === "planning"
      ? "border-amber-200 bg-amber-50 text-amber-950"
      : "border-slate-200 bg-slate-50 text-slate-800";

  return (
    <section
      className={`rounded-2xl border px-4 py-3 text-xs leading-6 ${tone}`}
      role={kind === "planning" ? "alert" : "status"}
    >
      <p className="font-semibold">{copy.headline}</p>
      <p className="mt-1 opacity-80">
        做完任务后阶段复评才能更新等级。缺起点的能力：
        {items.map((item) => item.competencyName).join("、")}。
      </p>
      <ul className="mt-2 space-y-1">
        {items.map((item) => (
          <li key={item.competencyId}>· {item.reason}</li>
        ))}
      </ul>
      <Link
        href={CALIBRATION_HREF}
        className="mt-3 inline-flex h-9 items-center rounded-lg bg-slate-950 px-3 text-[11px] font-semibold text-white"
      >
        {copy.action}
      </Link>
    </section>
  );
}
