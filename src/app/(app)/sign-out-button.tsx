"use client";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={async () => {
        await authClient.signOut();
        router.replace("/login");
      }}
      className="min-h-11 rounded-full border border-[#E7E9EE] bg-white px-5 text-sm font-semibold"
    >
      Sign out
    </button>
  );
}
