import { redirect } from "next/navigation";
import { getAppSession } from "@/server/session";
import { BottomNav } from "./nav";

// Data keuangan tidak boleh ikut static render atau cache bersama.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getAppSession();
  if (!session) redirect("/login");
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[390px] flex-col gap-4 pt-6">
      <div className="flex flex-col gap-4 px-5">{children}</div>
      <BottomNav />
    </div>
  );
}
