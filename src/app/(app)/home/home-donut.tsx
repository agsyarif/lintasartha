"use client";
import { useState } from "react";
import Link from "next/link";
import { CIRCUMFERENCE, RADIUS, chartColor, donutSegments } from "@/lib/donut";

export interface SliceData {
  key: string;
  label: string;
  amount: number;
  short: string; // sudah diformat di server (formatMoneyShort)
  percent: number;
}

export function HomeDonut({ byGoal, byAccount }: { byGoal: SliceData[]; byAccount: SliceData[] }) {
  const [view, setView] = useState<"goal" | "account">("goal");
  const data = view === "goal" ? byGoal : byAccount;
  const segs = donutSegments(data.map((d) => d.amount));
  const summary = data.map((d) => `${d.label} ${d.percent} percent`).join(", ");

  return (
    <>
      <div className="flex min-h-[172px] items-center gap-[18px]">
        <div className="relative size-[132px] shrink-0" role="img" aria-label={`Money by ${view}: ${summary}`}>
          <svg aria-hidden="true" width="132" height="132" viewBox="0 0 132 132" fill="none" strokeWidth="18">
            <circle cx="66" cy="66" r={RADIUS} stroke="rgba(17,24,39,.05)" />
            {segs.map((s, i) => (
              <circle
                key={`${view}-${data[i].key}`}
                className="seg"
                cx="66"
                cy="66"
                r={RADIUS}
                transform={`rotate(${s.rotate.toFixed(2)} 66 66)`}
                style={{ stroke: chartColor(i), strokeDasharray: `${s.length.toFixed(1)} ${CIRCUMFERENCE.toFixed(1)}` }}
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center leading-tight">
            <span className="text-2xl font-extrabold">{data.length}</span>
            <span className="text-[11px] text-[#4F5866]">{view === "goal" ? (data.length === 1 ? "goal" : "goals") : data.length === 1 ? "account" : "accounts"}</span>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          {data.map((d, i) => (
            <div key={d.key} className="flex min-h-[25px] items-center gap-1.5 text-xs">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: chartColor(i) }} />
              <span className="flex-1 truncate text-[#374151]">{d.label}</span>
              <span className="whitespace-nowrap font-extrabold">{d.short}</span>
            </div>
          ))}
          {view === "account" && (
            <Link href="/accounts" className="flex min-h-11 items-center text-xs font-bold text-[#0A5FC2]">
              Manage accounts
            </Link>
          )}
        </div>
      </div>

      <div role="group" aria-label="Group the chart by" className="grid grid-cols-2 gap-1 rounded-full bg-[rgba(17,24,39,.05)] p-1">
        {(["goal", "account"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={`min-h-11 rounded-full text-[13px] font-bold transition-transform active:scale-[.96] ${
              view === v ? "bg-white text-[#0A4A99]" : "text-[#4F5866]"
            }`}
          >
            {v === "goal" ? "By goal" : "By account"}
          </button>
        ))}
      </div>
    </>
  );
}
