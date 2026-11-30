"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { ServiceError } from "../services/errors";
import { saveFullCheckin, updateCheckinBalances } from "../services/checkins";
import { checkinSchema, type ActionState } from "../validation";
import { runAction } from "./run";

export async function saveCheckinAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, checkinSchema, (tx, input) => saveFullCheckin(tx, input.balances));
  if (!res.ok) return res.state;
  redirect(`/check-in/${res.result}`);
}

export async function updateCheckinAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const res = await runAction(formData, checkinSchema, async (tx, input) => {
    const id = z.uuid().safeParse(input.id);
    if (!id.success) throw new ServiceError("NOT_FOUND", "Check-in not found.");
    await updateCheckinBalances(tx, id.data, input.balances);
    return id.data;
  });
  if (!res.ok) return res.state;
  redirect(`/check-in/${res.result}`);
}
