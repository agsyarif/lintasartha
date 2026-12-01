import Link from "next/link";
import { buildHomeView, formatDateLabel, formatDayMonth, formatMoney, formatMoneyShort, localDate, type TargetItem } from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadHomeInput } from "@/server/queries/home";
import { card, glass, primaryButton } from "./ui";
import { CountUp } from "./home/count-up";
import { HomeDonut, type SliceData } from "./home/home-donut";
import { TrendChart } from "./home/trend-chart";

const TARGET_STYLE = {
  personal: { text: "#0A4A99", track: "#E3EFFD", bar: "linear-gradient(90deg,#0A4FA8,#2BBEF0)" },
  committed: { text: "#0B6A5D", track: "#E3F4F1", bar: "linear-gradient(90deg,#0E8575,#35CDB5)" },
  business: { text: "#7A4A00", track: "#FFF1D6", bar: "linear-gradient(90deg,#C77A0A,#F0B955)" },
} as const;

function targetText(t: TargetItem): string {
  if (t.kind === "amount") return `${formatMoneyShort(t.current)} of ${formatMoneyShort(t.target)}`;
  if (t.needsLimit) return "Set a monthly limit on your business pockets";
  return `${Math.round(t.current * 10) / 10} of ${t.target} months of runway`;
}

export default async function Home() {
  const input = await withUser(loadHomeInput);
  const v = buildHomeView(input);
  const day = (d: Date) => localDate(d, input.timeZone);

  const slices = (rows: typeof v.byGoal): SliceData[] =>
    rows.map((r) => ({ key: r.key, label: r.label, amount: r.amount, short: formatMoneyShort(r.amount), percent: r.percent }));

  if (v.isEmpty) {
    return (
      <>
        <header className="flex min-h-11 items-center justify-between">
          <div>
            <h1 className="text-lg font-extrabold">Lintas Artha</h1>
            <p className="text-xs text-[#4F5866]">Not verified yet</p>
          </div>
          <Link href="/settings" className="flex min-h-11 items-center rounded-full px-3 text-sm font-bold text-[#0A5FC2]">
            Settings
          </Link>
        </header>
        <section className={`${card} flex flex-col gap-3 p-5`}>
          <h2 className="text-base font-extrabold">Welcome</h2>
          <p className="text-sm text-[#4F5866]">
            Start by adding the first place where your money sits, like a bank account or an investment app. You can create the goal for it in the same form.
          </p>
          <Link href="/pockets/new" className={`${primaryButton} flex items-center justify-center`}>
            Add your first pocket
          </Link>
        </section>
      </>
    );
  }

  const sub = v.verifiedAt
    ? v.isEstimated
      ? `Estimated · last verified ${formatDateLabel(day(v.verifiedAt))}`
      : `Verified ${formatDateLabel(day(v.verifiedAt))}`
    : "Not verified yet";
  const changeText = v.change
    ? `${v.change.delta > 0 ? "Up" : v.change.delta < 0 ? "Down" : "No change"}${v.change.delta !== 0 ? ` ${formatMoney(Math.abs(v.change.delta))}` : ""} since ${formatDayMonth(day(v.change.baselineAt))}`
    : null;
  const previousTotal = v.change ? v.total - v.change.delta : null;

  return (
    <>
      <header className="rise flex min-h-11 items-center justify-between">
        <div>
          <h1 className="text-lg font-extrabold">Lintas Artha</h1>
          <p className="text-xs text-[#4F5866]">{sub}</p>
        </div>
        <Link href="/settings" className="flex min-h-11 items-center rounded-full px-3 text-sm font-bold text-[#0A5FC2]">
          Settings
        </Link>
      </header>

      <section className={`${glass} rise flex flex-col gap-4 p-5`} style={{ animationDelay: ".06s" }}>
        <div className="flex flex-col items-start gap-0.5">
          <div className="text-[13px] font-semibold text-[#4F5866]">Total money</div>
          <CountUp from={previousTotal} to={v.total} className="text-[40px] font-extrabold leading-[1.2] tracking-tight" />
          {changeText && (
            <span className="mt-1 rounded-full bg-[#E3EFFD] px-3 py-1 text-xs font-bold text-[#0A4A99]">{changeText}</span>
          )}
        </div>

        <HomeDonut byGoal={slices(v.byGoal)} byAccount={slices(v.byAccount)} />

        <div className="grid grid-cols-3 text-center text-[11px] text-[#4F5866]">
          <div>
            Personal
            <div className="text-[15px] font-extrabold text-[#111827]">{formatMoneyShort(v.columns.personal)}</div>
          </div>
          <div className="border-x border-[rgba(17,24,39,.09)]">
            Committed
            <div className="text-[15px] font-extrabold text-[#111827]">{formatMoneyShort(v.columns.committed)}</div>
          </div>
          <div>
            Business
            <div className="text-[15px] font-extrabold text-[#111827]">{formatMoneyShort(v.columns.business)}</div>
          </div>
        </div>
      </section>

      <div className="rise grid grid-cols-[3fr_2fr] gap-2.5 text-sm font-bold" style={{ animationDelay: ".14s" }}>
        <Link href="/check-in" className={`${primaryButton} flex items-center justify-center`}>
          Monthly check-in
        </Link>
        <Link href="/transfer" className={`${card} flex min-h-[54px] items-center justify-center rounded-full`}>
          Record transfer
        </Link>
      </div>
      {v.budget && (
        <section className={`${card} rise flex items-center justify-between gap-3 p-[18px]`} style={{ animationDelay: ".18s" }}>
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold text-[#4F5866]">Daily budget</h2>
            <div className="text-[28px] font-extrabold leading-tight tracking-tight">
              {formatMoney(v.budget.perDay)}
              <span className="text-sm font-semibold text-[#4F5866]"> per day</span>
            </div>
            <p className="text-xs text-[#4F5866]">
              {v.budget.days} {v.budget.days === 1 ? "day" : "days"} to payday
              {v.budget.pendingAllocation > 0 ? ` · ${formatMoneyShort(v.budget.pendingAllocation)} planned, not moved yet` : ""}
            </p>
          </div>
          <Link href="/quick-update" className="flex min-h-11 shrink-0 items-center rounded-full bg-[#E3EFFD] px-4 text-[13px] font-bold text-[#0A4A99]">
            Update
          </Link>
        </section>
      )}

      {v.targets.length > 0 && (
        <section className={`${card} rise flex flex-col px-[18px] pb-1 pt-[18px]`} style={{ animationDelay: ".22s" }}>
          <div className="flex items-baseline justify-between pb-1">
            <h2 className="text-[15px] font-extrabold">Target progress</h2>
            <span className="text-xs text-[#4F5866]">
              {v.reachedCount} of {v.targets.length} reached
            </span>
          </div>
          {v.targets.map((t, i) => {
            const st = TARGET_STYLE[t.column];
            const shown = Math.min(100, t.percent);
            return (
              <div key={t.goalId} className={`flex flex-col gap-2 py-3.5 ${i > 0 ? "border-t border-[#EEF0F3]" : ""}`}>
                <div className="flex items-center justify-between gap-3">
                  <span>
                    <span className="block text-sm font-bold">{t.name}</span>
                    <span className="block text-xs text-[#4F5866]">{targetText(t)}</span>
                  </span>
                  <span className="text-lg font-extrabold" style={{ color: st.text }}>
                    {t.reached ? "Reached" : `${t.percent}%`}
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-label={t.name}
                  aria-valuenow={shown}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-3 rounded-full"
                  style={{ background: st.track }}
                >
                  <div className="grow h-3 rounded-full" style={{ width: `${shown}%`, background: st.bar }} />
                </div>
              </div>
            );
          })}
        </section>
      )}

      <section className={`${card} rise flex flex-col gap-3 p-[18px]`} style={{ animationDelay: ".3s" }}>
        <div className="flex justify-between text-[15px] font-extrabold">
          <h2>{v.trend.length >= 2 ? `${v.trend.length}-month trend` : "Trend"}</h2>
          <span className="text-xs font-medium text-[#4F5866]">in millions</span>
        </div>
        <TrendChart points={v.trend} />
      </section>

    </>
  );
}
