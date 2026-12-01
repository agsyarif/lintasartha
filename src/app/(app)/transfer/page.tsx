import Link from "next/link";
import { TRANSFER_LABELS, formatDateLabel, formatMoney, isStep2Locked, localDate, type TransferKind } from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadItems } from "@/server/queries/allocation";
import { loadBalanceTimes, loadRecentMovements } from "@/server/queries/movements";
import { loadPortfolio, loadSettings } from "@/server/queries/portfolio";
import { getPeriodContext } from "@/server/services/allocation";
import { card, primaryButton } from "../ui";
import { TransferForm, type TransferPocketOption } from "./transfer-form";

export default async function TransferPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const now = new Date();
  const data = await withUser(async (tx) => ({
    portfolio: await loadPortfolio(tx),
    times: await loadBalanceTimes(tx),
    recent: await loadRecentMovements(tx, 8),
    settings: await loadSettings(tx),
    items: await loadItems(tx, (await getPeriodContext(tx)).period),
  }));
  const { pockets } = data.portfolio;
  const active = pockets.filter((p) => !p.archived);
  const name = new Map(pockets.map((p) => [p.id, `${p.platform} · ${p.name}`]));
  const savedLabel = saved && saved in TRANSFER_LABELS ? TRANSFER_LABELS[saved as TransferKind] : null;

  const locked = isStep2Locked(data.items);
  const plan = data.items.map((i) => ({
    id: i.id, fromId: i.fromId, toId: i.toId, amount: i.amount, ticked: i.ticked, locked: i.step === 2 && locked,
  }));

  const options: TransferPocketOption[] = active.map((p) => ({
    id: p.id,
    group: p.group,
    kind: p.kind,
    archived: false,
    label: `${p.platform} · ${p.name}`,
    latestBalanceAt: data.times.get(p.id)?.latest.toISOString() ?? null,
  }));

  return (
    <>
      <header>
        <h1 className="text-[21px] font-extrabold">Record transfer</h1>
        <p className="text-xs text-[#4F5866]">Record it after you transfer in your bank app.</p>
      </header>

      {savedLabel && (
        <p role="status" className="rounded-2xl bg-[#E3F4F1] px-4 py-3 text-sm font-semibold text-[#0B6A5D]">
          Saved as {savedLabel}.
        </p>
      )}

      {active.length === 0 ? (
        <section className={`${card} flex flex-col gap-3 p-5`}>
          <p className="text-sm text-[#4F5866]">You need at least one pocket before you can record a transfer.</p>
          <Link href="/pockets/new" className={`${primaryButton} flex items-center justify-center`}>
            Add your first pocket
          </Link>
        </section>
      ) : (
        <TransferForm pockets={options} nowIso={now.toISOString()} plan={plan} />
      )}

      {data.recent.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[15px] font-extrabold">Recent transfers</h2>
          {data.recent.map((m) => (
            <div key={m.id} className={`${card} flex items-center justify-between gap-3 px-4 py-3`}>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-semibold">
                  {m.fromId ? (name.get(m.fromId) ?? "Removed pocket") : `Outside (${m.incomeSource ?? "income"})`} →{" "}
                  {m.toId ? (name.get(m.toId) ?? "Removed pocket") : "Outside"}
                </span>
                <span className="text-xs text-[#4F5866]">
                  {formatDateLabel(localDate(m.occurredAt, data.settings.timezone))}
                  {m.note ? ` · ${m.note}` : ""}
                </span>
              </span>
              <span className="whitespace-nowrap text-sm font-bold">{formatMoney(m.amount)}</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
