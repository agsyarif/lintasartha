import Link from "next/link";
import { formatMoney, formatPercent, homeColumn, percent } from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadPortfolio } from "@/server/queries/portfolio";
import { card, glass, primaryButton, secondaryButton } from "../ui";

const DOTS = ["#0A5FC2", "#3B9BF0", "#52C8F2", "#9AA9C2", "#33415C"];
const TAG_COLOR = { personal: "#0A5FC2", committed: "#0B6A5D", business: "#7A4A00" } as const;

export default async function AccountsPage() {
  const { goals, pockets, estimates } = await withUser(loadPortfolio);
  const goalById = new Map(goals.map((g) => [g.id, g]));
  const active = pockets.filter((p) => !p.archived);

  const byPlatform = new Map<string, { total: number; rows: typeof active }>();
  for (const p of active) {
    const entry = byPlatform.get(p.platform) ?? { total: 0, rows: [] };
    entry.total += estimates.get(p.id) ?? 0;
    entry.rows.push(p);
    byPlatform.set(p.platform, entry);
  }
  const platforms = [...byPlatform.entries()].sort((a, b) => b[1].total - a[1].total);
  const total = platforms.reduce((s, [, v]) => s + v.total, 0);

  return (
    <>
      <header>
        <h1 className="text-[22px] font-extrabold">Accounts</h1>
        <p className="text-xs text-[#4F5866]">
          {active.length} {active.length === 1 ? "pocket" : "pockets"} in {platforms.length}{" "}
          {platforms.length === 1 ? "account" : "accounts"}
        </p>
      </header>

      {active.length === 0 ? (
        <section className={`${card} flex flex-col gap-3 p-5`}>
          <h2 className="text-base font-extrabold">No pockets yet</h2>
          <p className="text-sm text-[#4F5866]">
            A pocket is one place where your money sits, like a bank account or an investment app. You can create the
            first goal right in the form.
          </p>
          <Link href="/pockets/new" className={`${primaryButton} flex items-center justify-center`}>
            Add your first pocket
          </Link>
        </section>
      ) : (
        <>
          <section className={`${glass} flex flex-col gap-3 p-5`}>
            <div>
              <div className="text-[13px] font-semibold text-[#4F5866]">Total money</div>
              <div className="text-4xl font-extrabold tracking-tight">{formatMoney(total)}</div>
            </div>
            <div
              role="img"
              aria-label={`Money by account: ${platforms.map(([n, v]) => `${n} ${percent(v.total, total)} percent`).join(", ")}`}
              className="flex h-3.5 gap-[3px]"
            >
              {platforms.map(([name, v], i) => (
                <div
                  key={name}
                  className="rounded-full"
                  style={{ flex: Math.max(v.total, 1), background: DOTS[i % DOTS.length] }}
                />
              ))}
            </div>
          </section>

          {platforms.map(([name, v], i) => (
            <section key={name} className={`${card} flex flex-col px-[18px] pb-1.5 pt-4`}>
              <div className="flex items-baseline justify-between text-[15px] font-extrabold">
                <span>
                  {name} <span className="text-xs font-semibold text-[#4F5866]">{formatPercent(v.total, total)}</span>
                </span>
                <span>{formatMoney(v.total)}</span>
              </div>
              <div className="my-2.5 h-2 rounded-full bg-[#EEF0F3]">
                <div
                  className="h-2 rounded-full"
                  style={{ width: formatPercent(v.total, total), background: DOTS[i % DOTS.length] }}
                />
              </div>
              {v.rows.map((p) => {
                const goal = goalById.get(p.goalId);
                const column = goal ? homeColumn(p, goal) : "personal";
                return (
                  <Link
                    key={p.id}
                    href={`/pockets/${p.id}`}
                    className="flex min-h-[56px] items-center justify-between border-t border-[#EEF0F3] py-2.5"
                  >
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-semibold">{p.name}</span>
                      <span className="text-xs font-bold" style={{ color: TAG_COLOR[column] }}>
                        {p.group === "business" ? "Business" : "Personal"} · {goal?.name ?? "No goal"}
                      </span>
                    </span>
                    <span className="text-sm font-bold">{formatMoney(estimates.get(p.id) ?? 0)}</span>
                  </Link>
                );
              })}
            </section>
          ))}

          <Link href="/pockets/new" className={primaryButton + " flex items-center justify-center"}>
            Add pocket
          </Link>
        </>
      )}
      <Link href="/goals" className={`${secondaryButton} ${card} text-[#0A5FC2]`}>
        Manage goals
      </Link>
    </>
  );
}
