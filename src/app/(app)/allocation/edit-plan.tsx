"use client";
import { useActionState, useState } from "react";
import { formatMoney } from "@/domain";
import { addItemAction, deleteItemAction, updateItemAction } from "@/server/actions/allocation";
import type { ActionState } from "@/server/validation";
import { ActionForm, Field, FormError, SubmitButton } from "../form-ui";
import { card, input } from "../ui";

export interface EditableItem {
  id: string;
  label: string;
  amount: number;
  step: 1 | 2;
  ticked: boolean;
  isTopup: boolean;
}

function ScopePicker({ name = "scope", defaultValue = "month" }: { name?: string; defaultValue?: string }) {
  const [scope, setScope] = useState(defaultValue);
  return (
    <div role="group" aria-label="Change scope" className="grid grid-cols-2 gap-1 rounded-full bg-[#EBEDF1] p-1">
      {[
        { v: "month", t: "This month only" },
        { v: "template", t: "Also template" },
      ].map((o) => (
        <label
          key={o.v}
          className={`flex min-h-11 cursor-pointer items-center justify-center rounded-full text-[13px] font-bold ${scope === o.v ? "bg-white" : ""}`}
        >
          <input type="radio" name={name} value={o.v} checked={scope === o.v} onChange={() => setScope(o.v)} className="sr-only" />
          {o.t}
        </label>
      ))}
    </div>
  );
}

function EditCard({ item }: { item: EditableItem }) {
  const [state, action] = useActionState<ActionState, FormData>(updateItemAction, {});
  const [delState, delAction] = useActionState<ActionState, FormData>(deleteItemAction, {});
  return (
    <li className={`${card} flex flex-col gap-3 !rounded-[22px] px-4 py-3.5`}>
      <div className="flex justify-between gap-2 text-sm font-bold">
        <span>
          {item.label} <span className="text-xs font-semibold text-[#4F5866]">(step {item.step})</span>
        </span>
        <span className="whitespace-nowrap">{formatMoney(item.amount)}</span>
      </div>
      {item.ticked ? (
        <p className="text-xs text-[#4F5866]">Already ticked. Untick it first to edit.</p>
      ) : (
        <>
          <ActionForm action={action} className="flex flex-col gap-2.5" noValidate>
            <input type="hidden" name="edit" value="1" />
            <input type="hidden" name="id" value={item.id} />
            <FormError message={state.error ?? state.fieldErrors?.form} />
            <Field label={item.isTopup ? "Amount in Rp (top-up: this month only)" : "Amount in Rp"} error={state.fieldErrors?.amount}>
              <input name="amount" inputMode="numeric" defaultValue={state.values?.amount ?? item.amount} className={input} />
            </Field>
            <ScopePicker />
            <SubmitButton pendingText="Saving…">Save change</SubmitButton>
          </ActionForm>
          <ActionForm action={delAction} className="flex flex-col gap-2">
            <input type="hidden" name="edit" value="1" />
            <input type="hidden" name="id" value={item.id} />
            <FormError message={delState.error} />
            <ScopePicker defaultValue="month" />
            <SubmitButton variant="danger" pendingText="Removing…">
              Remove item
            </SubmitButton>
          </ActionForm>
        </>
      )}
    </li>
  );
}

export function EditPlan({ items }: { items: EditableItem[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((i) => (
        <EditCard key={i.id} item={i} />
      ))}
    </ul>
  );
}

export function AddItemForm({ pockets }: { pockets: { id: string; label: string }[] }) {
  const [state, action] = useActionState<ActionState, FormData>(addItemAction, {});
  const e = state.fieldErrors ?? {};
  const v = state.values ?? {};
  const [topup, setTopup] = useState(v.topup === "on");
  return (
    <ActionForm action={action} className={`${card} flex flex-col gap-3.5 p-[18px]`} noValidate>
      <input type="hidden" name="edit" value="1" />
      <h2 className="text-[15px] font-extrabold">Add an item</h2>
      <FormError message={state.error ?? e.form} />
      <Field label="Step" error={e.step}>
        <select name="step" defaultValue={v.step ?? "2"} className={input}>
          <option value="1">Step 1: fill a transit pocket</option>
          <option value="2">Step 2: split from it</option>
        </select>
      </Field>
      <Field label="From" error={e.from}>
        <select name="from" defaultValue={v.from ?? ""} className={input}>
          <option value="" disabled>
            Choose…
          </option>
          {pockets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="To" error={e.to}>
        <select name="to" defaultValue={v.to ?? ""} className={input}>
          <option value="" disabled>
            Choose…
          </option>
          {pockets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex min-h-11 items-center gap-3 text-sm font-bold">
        <input name="topup" type="checkbox" checked={topup} onChange={(ev) => setTopup(ev.target.checked)} className="size-5" />
        Fill up to the monthly limit
      </label>
      {!topup && (
        <Field label="Amount in Rp" error={e.amount}>
          <input name="amount" inputMode="numeric" defaultValue={v.amount ?? ""} className={input} placeholder="200000" />
        </Field>
      )}
      <ScopePicker />
      <SubmitButton pendingText="Adding…">Add item</SubmitButton>
    </ActionForm>
  );
}
