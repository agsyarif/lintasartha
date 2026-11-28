import { describe, expect, it } from "vitest";
import { describeRoleProblems } from "./role-guard";

const ok = { role: "app_user", superuser: false, bypassRls: false, ownedTables: [] };

describe("describeRoleProblems", () => {
  it("role aplikasi biasa aman", () => {
    expect(describeRoleProblems(ok)).toEqual([]);
  });
  it("menolak superuser, BYPASSRLS, dan pemilik tabel", () => {
    expect(describeRoleProblems({ ...ok, superuser: true })).toHaveLength(1);
    expect(describeRoleProblems({ ...ok, bypassRls: true })).toHaveLength(1);
    const owner = describeRoleProblems({ ...ok, ownedTables: ["goals", "pockets"] });
    expect(owner).toHaveLength(1);
    expect(owner[0]).toContain("goals, pockets");
  });
  it("melaporkan semua masalah sekaligus", () => {
    expect(describeRoleProblems({ ...ok, superuser: true, bypassRls: true, ownedTables: ["x"] })).toHaveLength(3);
  });
});
