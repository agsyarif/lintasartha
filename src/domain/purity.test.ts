import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// CLAUDE.md: rumus di src/domain/ murni, tanpa akses DB atau waktu sistem.
describe("src/domain murni", () => {
  const dir = new URL(".", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

  it("ada file domain yang diperiksa", () => expect(files.length).toBeGreaterThan(5));

  it.each(files)("%s tidak memakai waktu sistem, DB, atau Next", (file) => {
    const src = readFileSync(new URL(file, dir), "utf8");
    expect(src).not.toMatch(/Date\.now\s*\(/);
    expect(src).not.toMatch(/new Date\s*\(\s*\)/);
    expect(src).not.toMatch(/from\s+["'](pg|drizzle-orm[^"']*|next[^"']*|better-auth[^"']*)["']/);
    expect(src).not.toMatch(/from\s+["']\.\.\/server/);
  });
});
