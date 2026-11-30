import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { formatMoney, localDate, monthlySetAside, monthsUntil, percent, runwayMonths } from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadPortfolio, loadTimezone } from "@/server/queries/portfolio";
import { glass, hint } from "../../ui";
import { ArchiveForm } from "../archive-form";
import { PocketForm } from "../pocket-form";

const KIND_LABEL = { daily: "Daily", cash: "Cash", investment: "Investment" } as const;

export default async function PocketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const data = await withUser(async (tx) => ({ portfolio: await loadPortfolio(tx), timezone: await loadTimezone(tx) }));
  const { goals, pockets, estimates } = data.portfolio;
  const pocket = pockets.find((p) => p.id === id);
  if (!pocket) notFound();
  const goal = goals.find((g) => g.id === pocket.goalId);
  const balance = estimates.get(pocket.id) ?? 0;

  // Progres goal: jumlah estimate semua kantong aktif pada goal yang sama.
  const goalBalance = pockets
    .filter((p) => p.goalId === pocket.goalId && !p.archived)
    .reduce((s, p) => s + (estimates.get(p.id) ?? 0), 0);
  const today = localDate(new Date(), data.timezone);
  const pct = goal?.targetAmount ? Math.min(100, percent(goalBalance, goal.targetAmount)) : null;
  const setAside =
    goal?.targetAmount && goal.dueDate
      ? monthlySetAside(goal.targetAmount, goalBalance, monthsUntil(today, goal.dueDate))
      : null;
  const businessPockets = pockets.filter((p) => p.group === "business" && !p.archived);
  const runway =
    goal?.targetMonths
      ? runwayMonths(
          businessPockets.reduce((s, p) => s + (estimates.get(p.id) ?? 0), 0),
          businessPockets.reduce((s, p) => s + (p.monthlyLimit ?? 0), 0),
        )
      : null;

  return (
    <>
      <header className="flex items-center gap-3.5">
        <Link href="/accounts" aria-label="Back" className="flex size-11 shrink-0 items-center justify-center rounded-full border border-[#E7E9EE] bg-white">
          ←
        </Link>
        <div>
          <h1 className="text-[21px] font-extrabold">{pocket.name}</h1>
          <p className="text-xs text-[#4F5866]">
            {pocket.platform} · {pocket.group === "business" ? "Business" : "Personal"} · {KIND_LABEL[pocket.kind]}
          </p>
        </div>
      </header>

      <section className={`${glass} flex flex-col items-center gap-2.5 p-5 text-center`}>
        <div className="text-[13px] font-semibold text-[#4F5866]">Balance</div>
        <div className="text-3xl font-extrabold">{formatMoney(balance)}</div>
        {goal && pct !== null && goal.targetAmount && (
          <>
            <div
              role="img"
              aria-label={`${goal.name} ${pct} percent filled`}
              className="relative size-[148px]"
            >
              <svg aria-hidden="true" viewBox="0 0 96 96" fill="none" strokeWidth="10" className="size-full -rotate-90">
                <circle cx="48" cy="48" r="40" stroke="#E3F4F1" />
                <circle cx="48" cy="48" r="40" stroke="#1FA893" strokeLinecap="round" strokeDasharray={`${(pct / 100) * 251.3} 251.3`} />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center text-[28px] font-extrabold">{pct}%</div>
            </div>
            <div className="text-xs text-[#4F5866]">
              {formatMoney(goalBalance)} of {formatMoney(goal.targetAmount)} in {goal.name}
            </div>
            <div className="w-full border-t border-[rgba(17,24,39,.09)] pt-3">
              <div className="text-[13px] font-semibold text-[#4F5866]">Set aside per month</div>
              <div className="text-3xl font-extrabold">{setAside === null ? "—" : formatMoney(setAside)}</div>
              {setAside === null && <p className={hint}>Add a due date to the goal to see this.</p>}
            </div>
          </>
        )}
        {goal?.targetMonths ? (
          <div className="text-sm font-semibold">
            Runway: {runway === null ? "set a monthly limit on business pockets" : `${Math.round(runway * 10) / 10} of ${goal.targetMonths} months`}
          </div>
        ) : null}
      </section>

      {pocket.archived ? (
        <p className="rounded-2xl bg-[#FFF1D6] px-4 py-3 text-sm font-semibold text-[#7A4A00]">This pocket is archived.</p>
      ) : (
        <>
          <PocketForm
            mode="edit"
            goals={goals.map((g) => ({ id: g.id, name: g.name }))}
            platforms={[...new Set(pockets.map((p) => p.platform))].sort()}
            pocket={{ id: pocket.id, platform: pocket.platform, name: pocket.name, goalId: pocket.goalId, monthlyLimit: pocket.monthlyLimit }}
          />
          <ArchiveForm id={pocket.id} />
        </>
      )}
    </>
  );
}
