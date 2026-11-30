import Link from "next/link";
import { z } from "zod";
import { formatMoney } from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadPortfolio } from "@/server/queries/portfolio";
import { card, primaryButton } from "../ui";
import { GoalForm, type GoalDefaults } from "./goal-form";

const blank: GoalDefaults = { name: "", color: "#0A5FC2", targetAmount: null, targetMonths: null, dueDate: null, isCommitted: false };

export default async function GoalsPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const { goals, pockets, estimates } = await withUser(loadPortfolio);

  const editing = edit === "new" ? blank : z.uuid().safeParse(edit).success ? goals.find((g) => g.id === edit) : undefined;

  if (editing) {
    const g = editing as GoalDefaults & { id?: string };
    return (
      <>
        <header className="flex items-center gap-3.5">
          <Link href="/goals" aria-label="Back" className="flex size-11 items-center justify-center rounded-full border border-[#E7E9EE] bg-white">
            ←
          </Link>
          <h1 className="text-[21px] font-extrabold">{g.id ? "Edit goal" : "Add goal"}</h1>
        </header>
        <GoalForm goal={g} />
      </>
    );
  }

  return (
    <>
      <header className="flex items-center gap-3.5">
        <Link href="/accounts" aria-label="Back" className="flex size-11 items-center justify-center rounded-full border border-[#E7E9EE] bg-white">
          ←
        </Link>
        <h1 className="text-[21px] font-extrabold">Goals</h1>
      </header>
      {goals.length === 0 && <p className="text-sm text-[#4F5866]">No goals yet. A goal is what your money is for, like an emergency fund.</p>}
      {goals.map((g) => {
        const own = pockets.filter((p) => p.goalId === g.id && !p.archived);
        const balance = own.reduce((s, p) => s + (estimates.get(p.id) ?? 0), 0);
        return (
          <Link key={g.id} href={`/goals?edit=${g.id}`} className={`${card} flex min-h-[64px] items-center justify-between gap-3 p-4`}>
            <span className="flex items-center gap-3">
              <span aria-hidden="true" className="size-3 rounded-full" style={{ background: g.color }} />
              <span className="flex flex-col">
                <span className="text-sm font-bold">{g.name}</span>
                <span className="text-xs text-[#4F5866]">
                  {g.targetAmount ? `Target ${formatMoney(g.targetAmount)}` : g.targetMonths ? `${g.targetMonths} months runway` : "No target"}
                  {g.isCommitted ? " · Committed" : ""} · {own.length} {own.length === 1 ? "pocket" : "pockets"}
                </span>
              </span>
            </span>
            <span className="text-sm font-bold">{formatMoney(balance)}</span>
          </Link>
        );
      })}
      <Link href="/goals?edit=new" className={`${primaryButton} flex items-center justify-center`}>
        Add goal
      </Link>
    </>
  );
}
