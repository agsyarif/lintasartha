import Link from "next/link";
import { withUser } from "@/server/db/with-user";
import { loadPortfolio } from "@/server/queries/portfolio";
import { PocketForm } from "../pocket-form";

export default async function NewPocketPage() {
  const { goals, pockets } = await withUser(loadPortfolio);
  const platforms = [...new Set(pockets.map((p) => p.platform))].sort();
  return (
    <>
      <header className="flex items-center gap-3.5">
        <Link href="/accounts" aria-label="Back" className="flex size-11 items-center justify-center rounded-full border border-[#E7E9EE] bg-white">
          ←
        </Link>
        <h1 className="text-[21px] font-extrabold">Add pocket</h1>
      </header>
      <PocketForm mode="new" goals={goals.map((g) => ({ id: g.id, name: g.name }))} platforms={platforms} />
    </>
  );
}
