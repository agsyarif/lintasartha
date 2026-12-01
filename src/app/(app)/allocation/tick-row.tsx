"use client";
import { useActionState, useState } from "react";
import { formatMoney } from "@/domain";
import { tickItemAction, untickItemAction } from "@/server/actions/allocation";
import type { ActionState } from "@/server/validation";
import { ActionForm, FormError, SubmitButton } from "../form-ui";
import { AskIncluded } from "./ask-included";

export interface TickItem {
  id: string;
  label: string; // "BCA · Main account → Bank Jago · Main"
  note: string;
  amount: number;
  ticked: boolean;
  /** Mengapa belum bisa dicentang (aturan 6), atau null. */
  lockedMessage: string | null;
  /** Mengapa belum bisa dibatalkan (aturan 6), atau null. */
  untickBlocked: string | null;
}

export function TickRow({ item }: { item: TickItem }) {
  const [tickState, tickAction] = useActionState<ActionState, FormData>(tickItemAction, {});
  const [untickState, untickAction] = useActionState<ActionState, FormData>(untickItemAction, {});
  const [confirming, setConfirming] = useState(false);
  const asking = !!tickState.fieldErrors?.alreadyIncluded;
  const locked = !item.ticked && item.lockedMessage !== null;

  return (
    <li
      className={`flex flex-col gap-2.5 rounded-[22px] border p-4 ${item.ticked ? "border-[#0A5FC2] bg-white" : locked ? "border-[#E7E9EE] bg-[#E9EBEF]" : "border-[#E7E9EE] bg-white"}`}
      data-ticked={item.ticked}
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`flex size-6 shrink-0 items-center justify-center rounded-md border-2 text-sm font-bold ${item.ticked ? "border-[#0A5FC2] bg-[#0A5FC2] text-white" : "border-[#64748B] bg-white text-transparent"}`}
        >
          ✓
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-bold">{item.label}</span>
          <span className="text-xs text-[#4F5866]">{item.note}</span>
        </span>
        <span className="whitespace-nowrap text-sm font-extrabold">{formatMoney(item.amount)}</span>
      </div>

      {!item.ticked && (
        <ActionForm action={tickAction} className="flex flex-col gap-2.5">
          <input type="hidden" name="id" value={item.id} />
          <FormError message={tickState.error} />
          {asking && <AskIncluded error={tickState.fieldErrors?.alreadyIncluded} what="this transfer" />}
          {locked ? (
            <p className="text-[13px] font-bold text-[#7A4A00]">{item.lockedMessage}</p>
          ) : (
            <SubmitButton variant="danger" pendingText="Saving…">
              <span className="text-[#0A5FC2]">{asking ? "Confirm and tick" : "Tick: I transferred it"}</span>
            </SubmitButton>
          )}
        </ActionForm>
      )}

      {item.ticked &&
        (item.untickBlocked ? (
          <p className="text-xs font-semibold text-[#7A4A00]">{item.untickBlocked}</p>
        ) : confirming ? (
          <ActionForm action={untickAction} className="flex flex-col gap-2">
            <input type="hidden" name="id" value={item.id} />
            <FormError message={untickState.error} />
            <p className="text-[13px] leading-normal text-[#451A03]">Remove this record? Your real money does not move back.</p>
            <div className="grid grid-cols-2 gap-2">
              <SubmitButton variant="danger" pendingText="Removing…">
                Remove record
              </SubmitButton>
              <button type="button" onClick={() => setConfirming(false)} className="min-h-12 rounded-full border border-[#E7E9EE] bg-white text-sm font-bold">
                Cancel
              </button>
            </div>
          </ActionForm>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="min-h-11 self-start rounded-full px-3 text-sm font-bold text-[#0A5FC2]">
            Untick
          </button>
        ))}
    </li>
  );
}
