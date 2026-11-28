import { redirect } from "next/navigation";
import { getAppSession } from "@/server/session";

// Data keuangan tidak boleh ikut static render atau cache bersama.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getAppSession();
  if (!session) redirect("/login");
  return <div className="mx-auto w-full max-w-[390px] p-6">{children}</div>;
}
