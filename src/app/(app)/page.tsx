import { getAppSession } from "@/server/session";
import { SignOutButton } from "./sign-out-button";

// Placeholder M1. Home yang sebenarnya dibuat di M5.
export default async function Home() {
  const session = await getAppSession();
  return (
    <main className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Lintas Artha</h1>
      <p className="text-sm text-[#4F5866]">Signed in as {session?.email}</p>
      <SignOutButton />
    </main>
  );
}
