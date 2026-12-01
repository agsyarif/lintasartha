import Link from "next/link";
import { formatDateLabel, formatMoney, localDate, periodFlows } from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadFullCheckins } from "@/server/queries/checkins";
import { dbNow, loadMovementsBetween } from "@/server/queries/movements";
import { loadPortfolio, loadTimezone } from "@/server/queries/portfolio";
import { card, primaryButton } from "../ui";
import { CheckinForm } from "./checkin-form";

function FlowCard({ movements, pockets, since }: { movements: Parameters<typeof periodFlows>[0]; pockets: Parameters<typeof periodFlows>[1]; since: string }) {
  const f = periodFlows(movements, pockets);
  const lines: { text: string; value: string; color?: string }[] = [];
  const income = f.incomePersonal + f.incomeBusiness;
  const spending = f.spendingPersonal + f.spendingBusiness;
  if (income > 0) lines.push({ text: "Income", value: `+ ${formatMoney(income)}`, color: "#0A5FC2" });
  if (spending > 0) lines.push({ text: "Spending", value: `− ${formatMoney(spending)}` });
  if (f.deposit > 0) lines.push({ text: "Moved into investments", value: formatMoney(f.deposit) });
  if (f.withdrawal > 0) lines.push({ text: "Taken from investments", value: formatMoney(f.withdrawal) });
  if (f.toBusiness > 0) lines.push({ text: "Personal to Business", value: formatMoney(f.toBusiness) });
  if (f.fromBusiness > 0) lines.push({ text: "Business to Personal", value: formatMoney(f.fromBusiness) });
  return (
    <section className={`${card} flex flex-col gap-2.5 p-[18px] text-sm`}>
      <div>
        <h2 className="text-[15px] font-extrabold">Money that moved since {since}</h2>
        <p className="text-xs text-[#4F5866]">Recorded automatically. The estimates below already include it.</p>
      </div>
      {lines.length === 0 ? (
        <p className="text-[#4F5866]">
          {f.count === 0 ? "No transfers recorded yet. Did you forget one?" : `${f.count} transfers between your own pockets.`}
        </p>
      ) : (
        lines.map((l) => (
          <div key={l.text} className="flex justify-between">
            <span>{l.text}</span>
            <b className="whitespace-nowrap" style={{ color: l.color }}>
              {l.value}
            </b>
          </div>
        ))
      )}
      {f.count > 0 && lines.length > 0 && <p className="text-xs text-[#4F5866]">{f.count} {f.count === 1 ? "transfer" : "transfers"} recorded in total.</p>}
      <Link href="/transfer" className="flex min-h-11 items-center text-sm font-bold text-[#0A5FC2]">
        Add a missing transfer
      </Link>
    </section>
  );
}

export default async function CheckinPage() {
  const data = await withUser(async (tx) => {
    const history = await loadFullCheckins(tx, 6);
    const last = history[0];
    return {
      portfolio: await loadPortfolio(tx),
      history,
      timezone: await loadTimezone(tx),
      // Arus uang sejak full check-in terakhir (otomatis, read-only): sudah termasuk di estimate di bawah.
      sinceLast: last ? await loadMovementsBetween(tx, last.takenAt, await dbNow(tx)) : null,
    };
  });
  const { pockets, estimates } = data.portfolio;
  const active = pockets.filter((p) => !p.archived);
  const today = formatDateLabel(localDate(new Date(), data.timezone));

  return (
    <>
      <header>
        <h1 className="text-[21px] font-extrabold">Check-in {today}</h1>
        <p className="text-xs text-[#4F5866]">Filled with estimates. Change what is different.</p>
      </header>

      {data.sinceLast !== null && active.length > 0 && <FlowCard movements={data.sinceLast} pockets={pockets} since={formatDateLabel(localDate(data.history[0].takenAt, data.timezone))} />}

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
