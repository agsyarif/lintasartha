import Link from "next/link";
import { allocationPeriod, localDate, nextPayday, daysBetween } from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadPendingDailyAllocation } from "@/server/queries/movements";
import { loadPortfolio, loadSettings } from "@/server/queries/portfolio";
import { card, primaryButton } from "../ui";
import { QuickForm } from "./quick-form";

export default async function QuickUpdatePage() {
  const now = new Date();
  const data = await withUser(async (tx) => {
    const settings = await loadSettings(tx);
    const today = localDate(now, settings.timezone);
    return {
      portfolio: await loadPortfolio(tx),
      settings,
      today,
      pending: await loadPendingDailyAllocation(tx, allocationPeriod(today, settings.paydayDay)),
    };
  });
  const daily = data.portfolio.pockets.filter((p) => !p.archived && p.kind === "daily");
  const days = daysBetween(data.today, nextPayday(data.today, data.settings.paydayDay));

  return (
    <>
      <header>
        <h1 className="text-[21px] font-extrabold">Quick update</h1>
        <p className="text-xs text-[#4F5866]">
          Enter your daily balances. Payday is in {days} {days === 1 ? "day" : "days"}.
        </p>
      </header>

      {daily.length === 0 ? (
        <section className={`${card} flex flex-col gap-3 p-5`}>
          <p className="text-sm text-[#4F5866]">You have no daily pockets yet. A daily pocket is where you keep money for daily needs.</p>
          <Link href="/pockets/new" className={`${primaryButton} flex items-center justify-center`}>
            Add a pocket
          </Link>
        </section>
      ) : (
        <QuickForm
          rows={daily.map((p) => ({ id: p.id, label: `${p.platform} · ${p.name}`, estimate: data.portfolio.estimates.get(p.id) ?? 0 }))}
          pendingAllocation={data.pending}
          today={data.today}
          paydayDay={data.settings.paydayDay}
        />
      )}
    </>
  );
}
