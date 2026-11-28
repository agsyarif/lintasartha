import { redirect } from "next/navigation";
import { getAppSession } from "@/server/session";
import { GoogleButton } from "./google-button";

export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  email_not_allowed: "This email is not allowed to use this app.",
  access_denied: "Sign-in was cancelled.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getAppSession()) redirect("/");
  const { error } = await searchParams;
  const message = error ? (messages[error] ?? "Could not sign in. Please try again.") : null;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[390px] flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-bold">Lintas Artha</h1>
        <p className="mt-1 text-sm text-[#4F5866]">See your total money, where it is, and how your salary is split.</p>
      </div>
      {message && (
        <p role="alert" className="rounded-2xl bg-[#FFF1D6] px-4 py-3 text-sm text-[#7A4A00]">
          {message}
        </p>
      )}
      <GoogleButton />
    </main>
  );
}
