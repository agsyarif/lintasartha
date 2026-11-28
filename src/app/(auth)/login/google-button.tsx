"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function GoogleButton() {
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        // Gagal sebelum redirect (mis. jaringan): tombol aktif lagi. Error OAuth kembali lewat ?error=.
        const res = await authClient.signIn.social({ provider: "google", callbackURL: "/", errorCallbackURL: "/login" });
        if (res?.error) setPending(false);
      }}
      className="min-h-12 w-full rounded-full bg-gradient-to-br from-[#1273DE] to-[#0A4FA8] px-6 text-base font-semibold text-white disabled:opacity-60"
    >
      {pending ? "Opening Google…" : "Continue with Google"}
    </button>
  );
}
