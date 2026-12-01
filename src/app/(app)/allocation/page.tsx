import Link from "next/link";
import {
  allocationSummary, allocationWarnings, canTick, canUntick, formatDateLabel, formatMoney, formatMoneyShort, isStep2Locked,
} from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadItems, loadRules, loadSalaryInPeriod } from "@/server/queries/allocation";
import { loadPortfolio } from "@/server/queries/portfolio";
import { getPeriodContext } from "@/server/services/allocation";
import { card, glass, primaryButton, secondaryButton } from "../ui";
import { AddItemForm, EditPlan, type EditableItem } from "./edit-plan";
import { FreelanceWizard, type FreelanceOptions } from "./freelance-wizard";
import { SalaryForm } from "./salary-form";
import { TemplateButton } from "./template-button";
import { TickRow, type TickItem } from "./tick-row";

type SP = { tab?: string; edit?: string; msg?: string; item?: string; n?: string; s?: string; scope?: string };

export default async function AllocationPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const tab = sp.tab === "freelance" ? "freelance" : "salary";
  const editing = sp.edit === "1" && tab === "salary";

  const data = await withUser(async (tx) => {
    const ctx = await getPeriodContext(tx);
    return {
      ctx,
      portfolio: await loadPortfolio(tx),
      rules: await loadRules(tx),
      items: await loadItems(tx, ctx.period),
      salary: await loadSalaryInPeriod(tx, ctx.period, ctx.paydayDay, ctx.timezone),
    };
  });
  const { ctx, portfolio, rules, items, salary } = data;
  const active = portfolio.pockets.filter((p) => !p.archived);
  const label = new Map(portfolio.pockets.map((p) => [p.id, `${p.platform} · ${p.name}`]));
  const poc = new Map(portfolio.pockets.map((p) => [p.id, p]));
  const goalName = new Map(portfolio.goals.map((g) => [g.id, g.name]));
  const itemLabel = (i: { fromId: string; toId: string }) => `${label.get(i.fromId) ?? "Removed pocket"} → ${label.get(i.toId) ?? "Removed pocket"}`;
  const ruleById = new Map(rules.map((r) => [r.id, r]));

  const summary = allocationSummary(items, salary.amount > 0 ? salary.amount : null);
  const warnings = allocationWarnings(items, portfolio.pockets);
  const step1 = items.filter((i) => i.step === 1);
  const step2 = items.filter((i) => i.step === 2);
  const locked = isStep2Locked(items);
  const transitLabel = [...new Set(step1.map((i) => label.get(i.toId)))].filter(Boolean).join(", ") || "the transit pocket";

  const msgItem = sp.item ? items.find((i) => i.id === sp.item) : undefined;
  const message = (() => {
    switch (sp.msg) {
      case "salary": return "Salary confirmed.";
      case "created": return `Plan created from the template: ${sp.n ?? 0} ${Number(sp.n) === 1 ? "item" : "items"}${Number(sp.s) > 0 ? `, ${sp.s} skipped (top-up already full, no limit, or archived pocket)` : ""}.`;
      case "added": return "Item added.";
      case "updated": return sp.scope === "template" ? "Changes saved for this month and the template." : "Changes saved for this month.";
      case "deleted": return sp.scope === "template" ? "Item removed from this month and the template." : "Item removed for this month.";
      case "ticked": return msgItem ? `${itemLabel(msgItem)} recorded: ${formatMoney(msgItem.amount)}.` : "Recorded.";
      case "unticked": return msgItem ? `Record for ${itemLabel(msgItem)} removed. Your real money does not move back.` : "Record removed. Your real money does not move back.";
      default: return null;
    }
  })();

  const tickItems: TickItem[] = items.map((i) => {
    const t = canTick(i, items);
    const u = canUntick(i, items);
    const target = poc.get(i.toId);
    return {
      id: i.id,
      label: itemLabel(i),
      note: [i.step === 2 && target ? (goalName.get(target.goalId) ?? "") : "", i.ruleId && ruleById.get(i.ruleId)?.isTopup ? "Top-up to the monthly limit" : ""].filter(Boolean).join(" · ") || (i.ruleId ? "From the template" : "This month only"),
      amount: i.amount,
      ticked: i.ticked,
      lockedMessage: !i.ticked && !t.ok ? t.reason : null,
      untickBlocked: i.ticked && !u.ok ? u.reason : null,
    };
  });

  const editable: EditableItem[] = items.map((i) => ({
    id: i.id, label: itemLabel(i), amount: i.amount, step: i.step, ticked: i.ticked,
    isTopup: !!(i.ruleId && ruleById.get(i.ruleId)?.isTopup),
  }));
  const options = active.map((p) => ({ id: p.id, label: `${p.platform} · ${p.name}` }));
  const dailyOptions = active.filter((p) => p.kind === "daily" && p.group === "personal").map((p) => ({ id: p.id, label: `${p.platform} · ${p.name}` }));

  const targetMonths = (goalId: string) => portfolio.goals.find((g) => g.id === goalId)?.targetMonths ?? 0;
  const fp = (p: (typeof active)[number]) => ({ id: p.id, label: `${p.platform} · ${p.name}`, name: p.name });
  const business = active.filter((p) => p.group === "business" && p.kind !== "investment");
  const reserves = business.filter((p) => p.monthlyLimit !== null);
  const selves = active.filter((p) => p.group === "personal" && p.kind === "daily");
  const emergencies = active.filter((p) => p.group === "personal" && p.kind !== "daily");
  const freelanceOptions: FreelanceOptions = {
    business: business.map(fp),
    reserves: reserves.map(fp),
    selves: selves.map(fp),
    emergencies: emergencies.map(fp),
    defaults: {
      freelance: (business.find((p) => p.monthlyLimit === null) ?? business[0])?.id ?? "",
      reserve: (reserves.find((p) => targetMonths(p.goalId) > 0) ?? reserves[0])?.id ?? "",
      self: selves[0]?.id ?? "",
      // Nama kantong didahulukan (mis. "Emergency Fund"); nama goal hanya cadangan, karena beberapa
      // kantong (mis. tabungan cash) bisa memakai goal "Emergency fund" yang sama.
      emergency:
        (emergencies.find((p) => /emergency/i.test(p.name)) ?? emergencies.find((p) => /emergency/i.test(goalName.get(p.goalId) ?? "")))?.id ?? "",
    },
  };

  const tabLink = (t: string, text: string) => (
    <Link
      href={t === "salary" ? "/allocation" : `/allocation?tab=${t}`}
      aria-current={tab === t ? "page" : undefined}
      className={`flex min-h-11 items-center justify-center rounded-full text-[13px] font-bold ${tab === t ? "bg-white" : ""}`}
    >
      {text}
    </Link>
  );

  return (
    <>
      <header className="flex min-h-[46px] items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-extrabold">Allocation</h1>
          <p className="text-xs text-[#4F5866]">{formatDateLabel(ctx.today)}</p>
        </div>
        {tab === "salary" && (
          <Link href={editing ? "/allocation" : "/allocation?edit=1"} className={`${card} flex min-h-11 items-center rounded-full px-4 text-[13px] font-bold text-[#0A5FC2]`}>
            {editing ? "Done editing" : "Edit plan"}
          </Link>
        )}
      </header>

      <div role="group" aria-label="Income source" className="grid grid-cols-2 gap-1 rounded-full bg-[#EBEDF1] p-1">
        {tabLink("salary", "Salary")}
        {tabLink("freelance", "Freelance")}
      </div>

      {message && (
        <p role="status" className="rounded-[18px] bg-[#E3EFFD] px-4 py-3 text-[13px] leading-normal text-[#0A3D7A]">
          {message}
        </p>
      )}

      {active.length === 0 && (
        <section className={`${card} flex flex-col gap-3 p-5`}>
          <p className="text-sm text-[#4F5866]">You need pockets before you can plan an allocation.</p>
          <Link href="/pockets/new" className={`${primaryButton} flex items-center justify-center`}>
            Add your first pocket
          </Link>
        </section>
      )}

      {active.length > 0 && tab === "freelance" && <FreelanceWizard options={freelanceOptions} />}

      {active.length > 0 && tab === "salary" && (
        <>
          {salary.amount > 0 ? (
            <section className={`${glass} flex flex-col gap-3 p-5`}>
              <div className="text-[13px] font-semibold text-[#4F5866]">
                Salary received in {salary.toId ? (label.get(salary.toId) ?? "your pocket") : "your pocket"}, confirmed
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-[32px] font-extrabold tracking-tight">{formatMoney(salary.amount)}</span>
                {summary.planned > 0 && <span className="text-[22px] font-extrabold text-[#0A5FC2]">{summary.percentMoved}%</span>}
              </div>
              {summary.planned > 0 && (
                <>
                  <div className="h-3.5 rounded-full bg-[#E3EFFD]">
                    <div className="grow h-3.5 rounded-full bg-gradient-to-r from-[#0A4FA8] to-[#2BBEF0]" style={{ width: `${summary.percentMoved}%` }} />
                  </div>
                  <div className="text-xs text-[#4F5866]">
                    Moved {formatMoney(summary.moved)} of {formatMoney(summary.planned)}
                  </div>
                </>
              )}
            </section>
          ) : (
            <SalaryForm pockets={dailyOptions} edit={editing} />
          )}

          {items.length > 0 &&
            warnings.map((w, k) =>
              w.kind === "OVER_TRANSIT" ? (
                <div key={k} role="alert" className="rounded-[18px] bg-[#FEE2E2] px-4 py-3 text-[13px] text-[#7F1D1D]">
                  Step 2 totals {formatMoney(w.step2Total)}, more than the {formatMoney(w.step1Total)} you move in step 1. Lower the amounts.
                </div>
              ) : (
                <div key={k} role="alert" className="rounded-[18px] bg-[#FFF1D6] px-4 py-3 text-[13px] text-[#6B4100]">
                  {label.get(w.pocketId)} is over the {formatMoney(w.limit)} monthly limit ({formatMoneyShort(w.amount)} planned).
                </div>
              ),
            )}

          {items.length === 0 ? (
            <section className={`${card} flex flex-col gap-3 p-5`}>
              <h2 className="text-[15px] font-extrabold">No plan for this month yet</h2>
              {rules.length > 0 ? (
                <>
                  <p className="text-sm text-[#4F5866]">Your template has {rules.length} {rules.length === 1 ? "item" : "items"}. Top-up amounts are worked out when you create the plan.</p>
                  <TemplateButton />
                </>
              ) : (
                <p className="text-sm text-[#4F5866]">There is no template yet. Use Edit plan to add items, and choose &ldquo;Also template&rdquo; to reuse them every month.</p>
              )}
            </section>
          ) : editing ? (
            <>
              <h2 className="text-sm font-extrabold">Apply each change to</h2>
              <p className="-mt-2 text-xs text-[#4F5866]">Choose &ldquo;This month only&rdquo; or &ldquo;Also template&rdquo; on every change.</p>
              <EditPlan items={editable} />
              <section className={`${card} flex flex-col gap-2 p-4 text-sm`}>
                <div className="flex justify-between"><span>Total planned (step 2)</span><b>{formatMoney(summary.planned)}</b></div>
                <div className="flex justify-between"><span>Left for daily needs</span><b>{summary.leftForNeeds === null ? "—" : formatMoney(summary.leftForNeeds)}</b></div>
              </section>
            </>
          ) : (
            <>
              {step1.length > 0 && (
                <>
                  <h2 className="mt-1.5 text-sm font-extrabold">Step 1: fill {transitLabel}</h2>
                  <ul className="flex flex-col gap-3">{tickItems.filter((_, k) => items[k].step === 1).map((t) => <TickRow key={t.id} item={t} />)}</ul>
                </>
              )}
              {step2.length > 0 && (
                <>
                  <h2 className="mt-1.5 text-sm font-extrabold">Step 2: split{step1.length > 0 ? ` from ${transitLabel}` : ""}</h2>
                  {locked && <p className="text-[13px] font-bold text-[#7A4A00]">Tick step 1 first.</p>}
                  <ul className="flex flex-col gap-3">{tickItems.filter((_, k) => items[k].step === 2).map((t) => <TickRow key={t.id} item={t} />)}</ul>
                  <p className="text-xs text-[#4F5866]">For auto-invest (SIP), tick after the money is debited.</p>
                </>
              )}
              <section className={`${card} flex flex-col gap-2 p-4 text-sm`}>
                <div className="flex justify-between"><span>Left for daily needs</span><b>{summary.leftForNeeds === null ? "Confirm salary first" : formatMoney(summary.leftForNeeds)}</b></div>
                {step1.length > 0 && (
                  <div className="flex justify-between text-[13px] text-[#4F5866]"><span>Left in {transitLabel} after the split</span><span>{formatMoney(summary.leftInTransit)}</span></div>
                )}
              </section>
              <Link href="/quick-update" className={`${primaryButton} flex items-center justify-center`}>
                See money left for daily needs
              </Link>
            </>
          )}

          {editing && <AddItemForm pockets={options} />}
          {editing && items.length > 0 && (
            <Link href="/allocation" className={`${secondaryButton}`}>
              Done editing
            </Link>
          )}
        </>
      )}
    </>
  );
}
