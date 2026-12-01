import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { formatDateLabel, formatMoney, formatMoneyShort, localDate, type PlanRow, type SummaryWarning } from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadCheckin, loadOpenings, loadPreviousFull } from "@/server/queries/checkins";
import { loadPortfolio, loadSettings } from "@/server/queries/portfolio";
import { loadCheckinSummary } from "@/server/queries/summary";
import { card, glass, primaryButton, secondaryButton } from "../../ui";
import { CheckinForm } from "../checkin-form";

const signed = (n: number) => (n > 0 ? `+ ${formatMoney(n)}` : n < 0 ? formatMoney(n) : formatMoney(0));

const PLAN_STYLE = {
  personal: { track: "#E3EFFD", bar: "linear-gradient(90deg,#0A4FA8,#2BBEF0)" },
  committed: { track: "#E3F4F1", bar: "linear-gradient(90deg,#0E8575,#35CDB5)" },
  business: { track: "#FCEFD5", bar: "linear-gradient(90deg,#D98200,#FFBE4D)" },
} as const;

function warningText(w: SummaryWarning): string {
  switch (w.kind) {
    case "INCOME_NOT_RECORDED":
      return `${w.scope === "business" ? "Business" : "Personal"} spending came out below zero (${formatMoney(w.amount)}). Was some income not recorded?`;
    case "DEPOSIT_NOT_RECORDED":
      return `Your investments grew by ${formatMoney(w.gain)}, more than ${Math.round(w.threshold * 100)}% of their starting value. Was a deposit not recorded?`;
    case "IDENTITY_BROKEN":
      return `These numbers do not add up (difference ${formatMoney(w.gap)}). Please check your balances and transfers.`;
  }
}

export default async function CheckinSummaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const { id } = await params;
  const { edit } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();

  const data = await withUser(async (tx) => {
    const checkin = await loadCheckin(tx, id);
    if (!checkin || checkin.kind !== "full") return null;
    const previous = await loadPreviousFull(tx, checkin.takenAt, checkin.id);
    const portfolio = await loadPortfolio(tx);
    const settings = await loadSettings(tx);
    const openings = previous ? await loadOpenings(tx, previous.takenAt, checkin.takenAt) : new Map<string, number>();
    const summary = previous
      ? await loadCheckinSummary(tx, { current: checkin, previous, openings, pockets: portfolio.pockets, goals: portfolio.goals, settings })
      : null;
    return { checkin, previous, portfolio, timezone: settings.timezone, summary };
  });
  if (!data) notFound();

  const { checkin, previous, portfolio, timezone, summary } = data;
  const day = (d: Date) => formatDateLabel(localDate(d, timezone));
  const name = new Map(portfolio.pockets.map((p) => [p.id, `${p.platform} · ${p.name}`]));
  const label = (pid: string) => name.get(pid) ?? "Removed pocket";

  if (edit === "1") {
    return (
      <>
        <header className="flex items-center gap-3.5">
          <Link href={`/check-in/${id}`} aria-label="Back" className="flex size-11 shrink-0 items-center justify-center rounded-full border border-[#E7E9EE] bg-white">
            ←
          </Link>
          <div>
            <h1 className="text-[21px] font-extrabold">Edit check-in</h1>
            <p className="text-xs text-[#4F5866]">{day(checkin.takenAt)} · only balances can change</p>
          </div>
        </header>
        <CheckinForm
          editId={id}
          rows={[...checkin.balances].map(([pid, balance]) => ({ id: pid, label: label(pid), baseline: balance }))}
        />
      </>
    );
  }

  const total = [...checkin.balances.values()].reduce((s, v) => s + v, 0);
  const changes = summary?.changes ?? null;
  const period = summary?.period ?? null;
  const changed = changes?.changes.filter((c) => c.delta !== 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)) ?? [];
  const planRows: PlanRow[] = summary?.plan.rows ?? [];
  const gain = period?.investmentGain ?? 0;

  return (
    <>
      <header className="flex flex-col items-center gap-1.5 text-center">
        <span aria-hidden="true" className="flex size-16 items-center justify-center rounded-full bg-gradient-to-br from-[#1273DE] to-[#0A4FA8] text-2xl font-bold text-white shadow-[0_14px_30px_rgba(10,95,194,.32)]">
          ✓
        </span>
        <h1 className="text-[21px] font-extrabold">Check-in saved</h1>
        <p className="text-xs text-[#4F5866]">{previous ? `${day(previous.takenAt)} to ${day(checkin.takenAt)}` : day(checkin.takenAt)}</p>
      </header>

      <section className={`${glass} p-5 text-center`}>
        <div className="text-[13px] font-semibold text-[#4F5866]">Total now</div>
        <div className="text-[40px] font-extrabold tracking-tight">{formatMoney(total)}</div>
        {changes && (
          <span className="mt-1 inline-block rounded-full bg-[#E3EFFD] px-3 py-1 text-xs font-bold text-[#0A4A99]">
            {changes.delta > 0 ? "Up" : changes.delta < 0 ? "Down" : "No change"}
            {changes.delta !== 0 && ` ${formatMoney(Math.abs(changes.delta))}`} since {day(previous!.takenAt)}
          </span>
        )}
      </section>

      {summary?.warnings.map((w, k) => (
        <div key={k} role="alert" className={`rounded-[18px] px-4 py-3 text-[13px] leading-normal ${w.kind === "IDENTITY_BROKEN" ? "bg-[#FEE2E2] text-[#7F1D1D]" : "bg-[#FFF1D6] text-[#6B4100]"}`}>
          {warningText(w)}
          {w.kind !== "IDENTITY_BROKEN" && (
            <>
              {" "}
              <Link href="/transfer" className="font-bold underline">
                Add a missing transfer
              </Link>
            </>
          )}
        </div>
      ))}

      {period && changes ? (
        <>
          <section className={`${card} flex flex-col gap-3 p-[18px] text-sm`}>
            <h2 className="text-[15px] font-extrabold">Where the change came from</h2>
            <div className="flex justify-between">
              <span>Total on {day(previous!.takenAt)}</span>
              <b>{formatMoney(period.totalOpening)}</b>
            </div>
            {period.newlyTracked > 0 && (
              <div className="flex justify-between">
                <span>Newly tracked</span>
                <b className="whitespace-nowrap text-[#0A5FC2]">{signed(period.newlyTracked)}</b>
              </div>
            )}
            <div className="flex justify-between">
              <span>Income</span>
              <b className="whitespace-nowrap text-[#0A5FC2]">{signed(period.income)}</b>
            </div>
            <div className="flex justify-between">
              <span>Personal spending</span>
              <b className="whitespace-nowrap">{signed(-period.usedPersonal)}</b>
            </div>
            <div className="flex justify-between">
              <span>Business spending</span>
              <b className="whitespace-nowrap">{signed(-period.usedBusiness)}</b>
            </div>
            <div className="flex justify-between">
              <span>Investment value {gain < 0 ? "drop" : "gain"}</span>
              <b className="whitespace-nowrap">{signed(gain)}</b>
            </div>
            <div className="flex justify-between border-t border-[#EEF0F3] pt-3">
              <span>Total on {day(checkin.takenAt)}</span>
              <b>{formatMoney(period.totalClosing)}</b>
            </div>
            {period.investmentDeposit > 0 && (
              <p className="text-xs text-[#4F5866]">You moved {formatMoney(period.investmentDeposit)} into investments. That is not spending.</p>
            )}
            {period.investmentWithdrawal > 0 && (
              <p className="text-xs text-[#4F5866]">You took {formatMoney(period.investmentWithdrawal)} out of investments. That is not income.</p>
            )}
          </section>

          {planRows.length > 0 && (
            <section className={`${card} flex flex-col gap-3.5 p-[18px]`}>
              <h2 className="text-[15px] font-extrabold">Actual compared with plan</h2>
              {planRows.map((r) => {
                const st = PLAN_STYLE[r.column];
                const shown = Math.min(100, r.percent);
                return (
                  <div key={r.key} className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between text-[13px]">
                      <span className="font-bold">{r.key === "daily" ? "Daily needs" : r.label}</span>
                      <span className="text-[#4F5866]">
                        <b className="text-[#111827]">{formatMoneyShort(r.actual)}</b> of {formatMoneyShort(r.plan)}
                      </span>
                    </div>
                    <div role="progressbar" aria-label={r.label} aria-valuenow={shown} aria-valuemin={0} aria-valuemax={100} className="h-2.5 rounded-full" style={{ background: st.track }}>
                      <div className="grow h-2.5 rounded-full" style={{ width: `${shown}%`, background: st.bar }} />
                    </div>
                  </div>
                );
              })}
              {(summary!.plan.dailyUnderPlan !== null || gain !== 0) && (
                <p className="rounded-[20px] bg-[#E3EFFD] px-4 py-3.5 text-[13px] leading-relaxed text-[#0A3D7A]">
                  {summary!.plan.dailyUnderPlan !== null &&
                    (summary!.plan.dailyUnderPlan >= 0
                      ? `Daily needs were ${formatMoney(summary!.plan.dailyUnderPlan)} under plan. `
                      : `Daily needs were ${formatMoney(-summary!.plan.dailyUnderPlan)} over plan. `)}
                  {gain < 0 && "The investment drop is market movement, not spending."}
                  {gain > 0 && "The investment gain is market movement, not income."}
                </p>
              )}
            </section>
          )}

          <section className={`${card} flex flex-col gap-3 p-[18px] text-sm`}>
            <h2 className="text-[15px] font-extrabold">Balance changes by pocket</h2>
            {changed.length === 0 ? (
              <p className="text-[#4F5866]">No pocket balance changed.</p>
            ) : (
              changed.map((c) => (
                <div key={c.pocketId} className="flex items-center justify-between gap-3 border-t border-[#EEF0F3] pt-3 first:border-t-0 first:pt-0">
                  <span className="flex flex-col">
                    <span className="font-semibold">{label(c.pocketId)}</span>
                    <span className="text-xs text-[#4F5866]">
                      {c.isNew ? "New pocket, from " : ""}
                      {formatMoney(c.previous)} to {formatMoney(c.current)}
                    </span>
                  </span>
                  <b className="whitespace-nowrap" style={{ color: c.delta > 0 ? "#0B6A5D" : "#7A4A00" }}>
                    {signed(c.delta)}
                  </b>
                </div>
              ))
            )}
          </section>
        </>
      ) : (
        <p className="text-center text-sm text-[#4F5866]">This is your first check-in. After the next one you will see what changed.</p>
      )}

      <Link href={`/check-in/${id}?edit=1`} className={`${secondaryButton} ${card} text-[#0A5FC2]`}>
        Edit balances
      </Link>
      <Link href="/" className={`${primaryButton} flex items-center justify-center`}>
        Back to Home
      </Link>
    </>
  );
}
