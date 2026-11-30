import Link from "next/link";
import { formatDateLabel, formatMoney, localDate } from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadFullCheckins } from "@/server/queries/checkins";
import { loadPortfolio, loadTimezone } from "@/server/queries/portfolio";
import { card, primaryButton } from "../ui";
import { CheckinForm } from "./checkin-form";

export default async function CheckinPage() {
  const data = await withUser(async (tx) => ({
    portfolio: await loadPortfolio(tx),
    history: await loadFullCheckins(tx, 6),
    timezone: await loadTimezone(tx),
  }));
  const { pockets, estimates } = data.portfolio;
  const active = pockets.filter((p) => !p.archived);
  const today = formatDateLabel(localDate(new Date(), data.timezone));

  return (
    <>
      <header>
        <h1 className="text-[21px] font-extrabold">Check-in {today}</h1>
        <p className="text-xs text-[#4F5866]">Filled with estimates. Change what is different.</p>
      </header>

      {active.length === 0 ? (
        <section className={`${card} flex flex-col gap-3 p-5`}>
          <p className="text-sm text-[#4F5866]">You need at least one pocket before you can check in.</p>
          <Link href="/pockets/new" className={`${primaryButton} flex items-center justify-center`}>
            Add your first pocket
          </Link>
        </section>
      ) : (
        <CheckinForm
          rows={active.map((p) => ({
            id: p.id,
            label: `${p.platform} · ${p.name}`,
            baseline: estimates.get(p.id) ?? 0,
          }))}
        />
      )}

      {data.history.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[15px] font-extrabold">Past check-ins</h2>
          {data.history.map((c) => (
            <Link key={c.id} href={`/check-in/${c.id}`} className={`${card} flex min-h-[56px] items-center justify-between px-4 py-3`}>
              <span className="text-sm font-semibold">{formatDateLabel(localDate(c.takenAt, data.timezone))}</span>
              <span className="text-sm font-bold">{formatMoney(c.total)}</span>
            </Link>
          ))}
        </section>
      )}
    </>
  );
}
