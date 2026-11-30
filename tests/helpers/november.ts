import fixture from "../fixtures/november.json";
import type { BalanceSnapshot, GoalInfo, MovementInfo, PocketInfo } from "@/domain";

// Memetakan fixture JSON ke tipe domain. id kantong = key fixture ("Bibit/Savings").
const goalDefs: Record<string, Omit<GoalInfo, "id" | "name">> = {
  "Daily needs": { isCommitted: false, targetAmount: null, targetMonths: null },
  "Emergency fund": { isCommitted: false, targetAmount: 12_000_000, targetMonths: null },
  Savings: { isCommitted: false, targetAmount: null, targetMonths: null },
  Investments: { isCommitted: false, targetAmount: null, targetMonths: null },
  Arisan: { isCommitted: true, targetAmount: 600_000, targetMonths: null },
  Business: { isCommitted: false, targetAmount: null, targetMonths: 3 },
};

export const goals: GoalInfo[] = Object.entries(goalDefs).map(([name, d]) => ({ id: name, name, ...d }));

export const pockets: PocketInfo[] = fixture.pockets.map((p) => ({
  id: p.key,
  platform: p.platform,
  name: p.name,
  goalId: p.goal,
  group: p.pocketGroup as PocketInfo["group"],
  kind: p.kind as PocketInfo["kind"],
  monthlyLimit: p.key === "Bank Jago/SaaS" ? 500_000 : null,
  archived: false,
}));

const snaps = (c: { takenAt: string; balances: Record<string, number> }): BalanceSnapshot[] =>
  Object.entries(c.balances).map(([pocketId, balance]) => ({ pocketId, balance, takenAt: new Date(c.takenAt) }));

export const opening = { takenAt: new Date(fixture.openingCheckin.takenAt), snapshots: snaps(fixture.openingCheckin), balances: fixture.openingCheckin.balances };
export const quick = { takenAt: new Date(fixture.quickCheckin.takenAt), snapshots: snaps(fixture.quickCheckin) };
export const closing = { takenAt: new Date(fixture.closingCheckin.takenAt), snapshots: snaps(fixture.closingCheckin), balances: fixture.closingCheckin.balances };

export const movements: MovementInfo[] = fixture.movements.map((m) => ({
  from: m.from,
  to: m.to,
  amount: m.amount,
  occurredAt: new Date(m.occurredAt),
}));

export const expected = fixture.expected;
export const toMap = (o: Record<string, number>) => new Map(Object.entries(o));
