import { localDate } from "@/domain";
import { withUser } from "@/server/db/with-user";
import { loadTimezone } from "@/server/queries/portfolio";
import { buildExport } from "@/server/services/export";

export const dynamic = "force-dynamic";

// Ekspor seluruh data milik user yang login. withUser memeriksa session dan membatasi baris lewat RLS.
export async function GET() {
  try {
    const now = new Date();
    const { body, timezone } = await withUser(async (tx) => ({
      body: await buildExport(tx, now),
      timezone: await loadTimezone(tx),
    }));
    const filename = `lintas-artha-export-${localDate(now, timezone)}.json`;
    return new Response(JSON.stringify(body, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message === "Unauthorized") {
      return Response.json({ error: "Unauthorized" }, { status: 401, headers: { "cache-control": "no-store" } });
    }
    console.error("Ekspor gagal:", err);
    return Response.json({ error: "Export failed" }, { status: 500, headers: { "cache-control": "no-store" } });
  }
}
