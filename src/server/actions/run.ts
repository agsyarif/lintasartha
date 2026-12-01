import { ZodError, type ZodType } from "zod";
import { withUser, type Tx } from "../db/with-user";
import { friendlyDbMessage, ServiceError } from "../services/errors";
import { formValues, toFieldErrors, type ActionState } from "../validation";

// Pola semua Server Action: validasi zod -> withUser (cek session) -> service -> pesan aman.
// Tanpa session, withUser melempar "Unauthorized" dan itu dibiarkan naik (bukan pesan form).
export async function runAction<T, R = unknown>(
  formData: FormData,
  schema: ZodType<T>,
  work: (tx: Tx, input: T) => Promise<R>,
): Promise<{ ok: true; result: R } | { ok: false; state: ActionState }> {
  const values = formValues(formData);
  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    return { ok: false, state: { fieldErrors: toFieldErrors(parsed.error), values } };
  }
  try {
    const result = await withUser((tx) => work(tx, parsed.data));
    return { ok: true, result };
  } catch (err) {
    if (err instanceof ServiceError) {
      return {
        ok: false,
        state: err.field ? { fieldErrors: { [err.field]: err.message }, values } : { error: err.message, values },
      };
    }
    if (err instanceof ZodError) return { ok: false, state: { fieldErrors: toFieldErrors(err), values } };
    if (err instanceof Error && err.message === "Unauthorized") throw err;
    const friendly = friendlyDbMessage(err);
    if (friendly) return { ok: false, state: { error: friendly, values } };
    console.error("Server Action gagal:", err);
    return { ok: false, state: { error: "Something went wrong. Please try again.", values } };
  }
}
