"use server";

import { redirect } from "next/navigation";
import { archivePocket, createGoal, createPocket, updateGoal, updatePocket } from "../services/pockets";
import {
  createPocketSchema,
  goalSchema,
  idSchema,
  updatePocketSchema,
  type ActionState,
} from "../validation";
import { runAction } from "./run";

export async function createPocketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, createPocketSchema, (tx, input) => createPocket(tx, input));
  if (!res.ok) return res.state;
  redirect("/accounts");
}

export async function updatePocketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, updatePocketSchema, (tx, input) => updatePocket(tx, input));
  if (!res.ok) return res.state;
  redirect("/accounts");
}

export async function archivePocketAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, idSchema, (tx, input) => archivePocket(tx, input.id));
  if (!res.ok) return res.state;
  redirect("/accounts");
}

export async function createGoalAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, goalSchema, (tx, input) => createGoal(tx, input));
  if (!res.ok) return res.state;
  redirect("/goals");
}


export async function updateGoalAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  // id divalidasi terpisah; sisanya oleh goalSchema.
  const id = idSchema.safeParse({ id: formData.get("id") });
  if (!id.success) return { error: "Goal not found." };
  const res = await runAction(formData, goalSchema, (tx, input) => updateGoal(tx, id.data.id, input));
  if (!res.ok) return res.state;
  redirect("/goals");
}
