"use client";
import { useState } from "react";

// Pertanyaan aturan 1: salah satu kantong punya saldo berumur < 24 jam.
export function AskIncluded({ error, what = "this" }: { error?: string; what?: string }) {
  const [v, setV] = useState("");
  return (
    <fieldset className="flex flex-col gap-2 rounded-2xl border border-[#E8981A] bg-[#FFF1D6] p-3.5 text-[#451A03]">
      <legend className="px-1 text-sm font-extrabold">Already included in the balance you entered?</legend>
      <p className="text-xs leading-normal">If you made {what} before entering the balance, the balance already has it.</p>
      {[
        { v: "yes", t: "Yes, it is already included" },
        { v: "no", t: "No, it happened after" },
      ].map((o) => (
        <label
          key={o.v}
          className="flex min-h-11 items-center gap-3 rounded-full border-2 border-[#78350F] px-4 text-sm font-bold"
          style={{ background: v === o.v ? "#78350F" : "transparent", color: v === o.v ? "#FFF" : "#451A03" }}
        >
          <input type="radio" name="alreadyIncluded" value={o.v} checked={v === o.v} onChange={() => setV(o.v)} required className="size-4 accent-[#451A03]" />
          {o.t}
        </label>
      ))}
      {error && (
        <span role="alert" className="text-xs font-semibold text-[#991B1B]">
          {error}
        </span>
      )}
    </fieldset>
  );
}
