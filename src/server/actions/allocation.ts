"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  addItem, confirmSalary, createFromTemplate, deleteItem, recordFreelance, tickItem, untickItem, updateItem,
} from "../services/allocation";
import { recordMovement } from "../services/movements";
import {
  addItemSchema, confirmSalarySchema, deleteItemSchema, freelanceSchema, idSchema, inlineTransferSchema,
  tickItemSchema, updateItemSchema, type ActionState,
} from "../validation";
import { runAction } from "./run";

const to = (formData: FormData, msg: string, extra: Record<string, string> = {}) => {
  const q = new URLSearchParams({ ...(formData.get("edit") === "1" ? { edit: "1" } : {}), msg, ...extra });
  return `/allocation?${q.toString()}`;
};

export async function confirmSalaryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, confirmSalarySchema, (tx, input) => confirmSalary(tx, input));
  if (!res.ok) return res.state;
  redirect(to(formData, "salary"));
}

export async function createFromTemplateAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, z.object({}), (tx) => createFromTemplate(tx));
  if (!res.ok) return res.state;
  redirect(to(formData, "created", { n: String(res.result.created), s: String(res.result.skipped.length) }));
}

export async function addItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, addItemSchema, (tx, input) => addItem(tx, input));
  if (!res.ok) return res.state;
  redirect(to(formData, "added"));
}

export async function updateItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, updateItemSchema, (tx, input) => updateItem(tx, input.id, input));
  if (!res.ok) return res.state;
  redirect(to(formData, "updated", { scope: String(formData.get("scope") ?? "month") }));
}

export async function deleteItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, deleteItemSchema, (tx, input) => deleteItem(tx, input.id, input.scope));
  if (!res.ok) return res.state;
  redirect(to(formData, "deleted", { scope: String(formData.get("scope") ?? "month") }));
}

export async function tickItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, tickItemSchema, (tx, input) =>
    tickItem(tx, input.id, { amount: input.amount, alreadyIncluded: input.alreadyIncluded }),
  );
  if (!res.ok) return res.state;
  redirect(to(formData, "ticked", { item: String(formData.get("id")) }));
}

export async function untickItemAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, idSchema, (tx, input) => untickItem(tx, input.id));
  if (!res.ok) return res.state;
  redirect(to(formData, "unticked", { item: String(formData.get("id")) }));
}

/** Freelance: catat pemasukan, kembalikan saran transfer (tanpa redirect; saran tidak disimpan). */
export async function recordFreelanceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, freelanceSchema, (tx, input) => recordFreelance(tx, input));
  if (!res.ok) return res.state;
  return { data: { ...res.result, income: Number(String(formData.get("amount")).replace(/[,\s]/g, "")) } };
}

/** Satu transfer saran freelance; dicatat sendiri-sendiri. */
export async function freelanceTransferAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, inlineTransferSchema, (tx, input) =>
    recordMovement(tx, {
      amount: input.amount, from: input.from, to: input.to, incomeSource: undefined,
      alreadyIncluded: input.alreadyIncluded, note: input.note, allocationItemId: undefined, occurredAt: undefined,
    }),
  );
  if (!res.ok) return res.state;
  return { data: { saved: true, kind: res.result.kind } };
}
