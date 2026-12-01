import Link from "next/link";
import { withUser } from "@/server/db/with-user";
import { loadSettings } from "@/server/queries/portfolio";
import { getAppSession } from "@/server/session";
import { card, hint, secondaryButton } from "../ui";
import { SignOutButton } from "../sign-out-button";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const session = await getAppSession();
  const settings = await withUser(loadSettings);
  return (
    <>
      <header className="flex items-center gap-3.5">
        <Link href="/" aria-label="Back" className="flex size-11 shrink-0 items-center justify-center rounded-full border border-[#E7E9EE] bg-white">
          ←
        </Link>
        <div>
          <h1 className="text-[21px] font-extrabold">Settings</h1>
          <p className="text-xs text-[#4F5866]">Signed in as {session?.email}</p>
        </div>
      </header>

      {saved && (
        <p role="status" className="rounded-2xl bg-[#E3F4F1] px-4 py-3 text-sm font-semibold text-[#0B6A5D]">
          Settings saved.
        </p>
      )}

      <section className={`${card} flex flex-col gap-3 p-5`}>
        <h2 className="text-[15px] font-extrabold">Payday and time zone</h2>
        <SettingsForm paydayDay={settings.paydayDay} timezone={settings.timezone} />
      </section>

      <section className={`${card} flex flex-col gap-3 p-5`}>
        <h2 className="text-[15px] font-extrabold">Your data</h2>
        <p className="text-sm text-[#4F5866]">
          Download everything you have saved here (goals, pockets, check-ins and balances) as a JSON file. Keep it somewhere safe: it contains your financial data.
        </p>
        {/* Tautan biasa (bukan next/link): ini unduhan file, bukan navigasi halaman. */}
        <a href="/api/export" download className={`${secondaryButton} text-[#0A5FC2]`}>
          Download my data (JSON)
        </a>
        <p className={hint}>The file never includes your sign-in details.</p>
      </section>

      <section className={`${card} flex flex-col gap-3 p-5`}>
        <h2 className="text-[15px] font-extrabold">Account</h2>
        <SignOutButton />
      </section>
    </>
  );
}
