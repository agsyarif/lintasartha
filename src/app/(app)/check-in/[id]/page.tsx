import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { checkinChanges, formatDateLabel, formatMoney, localDate } from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadCheckin, loadOpenings, loadPreviousFull } from "@/server/queries/checkins";
import { loadPortfolio, loadTimezone } from "@/server/queries/portfolio";
import { card, glass, primaryButton, secondaryButton } from "../../ui";
import { CheckinForm } from "../checkin-form";

const signed = (n: number) => (n > 0 ? `+ ${formatMoney(n)}` : n < 0 ? formatMoney(n) : formatMoney(0));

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
    return {
      checkin,
      previous,
      openings: previous ? await loadOpenings(tx, previous.takenAt, checkin.takenAt) : new Map<string, number>(),
      portfolio: await loadPortfolio(tx),
      timezone: await loadTimezone(tx),
    };
  });
  if (!data) notFound();

  const { checkin, previous, portfolio, timezone } = data;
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
  const changes = previous
    ? checkinChanges({ previous: previous.balances, current: checkin.balances, openings: data.openings })
    : null;
  const changed = changes?.changes.filter((c) => c.delta !== 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)) ?? [];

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

      {changes ? (
        <section className={`${card} flex flex-col gap-3 p-[18px] text-sm`}>
          <h2 className="text-[15px] font-extrabold">What changed</h2>
          <div className="flex justify-between">
            <span>Total on {day(previous!.takenAt)}</span>
            <b>{formatMoney(changes.totalPrevious)}</b>
          </div>
          {changes.newlyTracked > 0 && (
            <div className="flex justify-between">
              <span>Newly tracked</span>
              <b className="text-[#0A5FC2]">{signed(changes.newlyTracked)}</b>
            </div>
          )}
          {changed.length === 0 ? (
            <p className="text-[#4F5866]">No pocket balance changed.</p>
          ) : (
            changed.map((c) => (
              <div key={c.pocketId} className="flex items-center justify-between gap-3 border-t border-[#EEF0F3] pt-3">
                <span className="flex flex-col">
                  <span className="font-semibold">{label(c.pocketId)}</span>
                  <span className="text-xs text-[#4F5866]">
                    {c.isNew ? "New pocket, from " : ""}
                    {formatMoney(c.previous)} to {formatMoney(c.current)}
                  </span>
                </span>
                <b className="whitespace-nowrap" style={{ color: c.delta > 0 ? "#0B6A5D" : "#7A4A00" }}>{signed(c.delta)}</b>
              </div>
            ))
          )}
          <div className="flex justify-between border-t border-[#EEF0F3] pt-3">
            <span>Total now</span>
            <b>{formatMoney(changes.totalCurrent)}</b>
          </div>
          <p className="text-xs text-[#4F5866]">Where the money went (income, spending, investment gain) comes later, once you record transfers.</p>
        </section>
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
