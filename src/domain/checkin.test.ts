import { describe, expect, it } from "vitest";
import { checkinChanges } from "./checkin";
import { closing, opening, toMap } from "../../tests/helpers/november";

const sumDeltas = (c: ReturnType<typeof checkinChanges>) => c.changes.reduce((s, x) => s + x.delta, 0);

describe("checkinChanges", () => {
  it("fixture November: Oct -> Nov naik 2,670,000", () => {
    const c = checkinChanges({ previous: toMap(opening.balances), current: toMap(closing.balances) });
    expect(c).toMatchObject({ totalPrevious: 14_150_000, totalCurrent: 16_820_000, delta: 2_670_000, newlyTracked: 0 });
    expect(c.changes.find((x) => x.pocketId === "Bibit/Emergency Fund")).toMatchObject({ previous: 3_800_000, current: 4_830_000, delta: 1_030_000 });
    expect(sumDeltas(c) + c.newlyTracked).toBe(c.delta);
  });

  it("kantong baru: opening jadi saldo awal, masuk newlyTracked, identitas terpenuhi", () => {
    const previous = new Map([["a", 100]]);
    const current = new Map([["a", 150], ["b", 700]]);
    const c = checkinChanges({ previous, current, openings: new Map([["b", 500]]) });
    expect(c.newlyTracked).toBe(500);
    expect(c.changes.find((x) => x.pocketId === "b")).toMatchObject({ isNew: true, previous: 500, delta: 200 });
    expect(c.delta).toBe(750);
    expect(sumDeltas(c) + c.newlyTracked).toBe(c.delta);
  });

  it("kantong baru tanpa catatan opening: delta 0, tetap konsisten", () => {
    const c = checkinChanges({ previous: new Map([["a", 100]]), current: new Map([["a", 100], ["b", 40]]) });
    expect(c.newlyTracked).toBe(40);
    expect(c.delta).toBe(40);
    expect(sumDeltas(c) + c.newlyTracked).toBe(c.delta);
  });

  it("kantong yang diarsip (hilang dari check-in baru) dihitung turun ke 0", () => {
    const c = checkinChanges({ previous: new Map([["a", 100], ["gone", 30]]), current: new Map([["a", 100]]) });
    expect(c.changes.find((x) => x.pocketId === "gone")).toMatchObject({ current: 0, delta: -30 });
    expect(c.delta).toBe(-30);
    expect(sumDeltas(c) + c.newlyTracked).toBe(c.delta);
  });

  it("kantong arsip berisi 0: delta tepat 0, bukan -0", () => {
    const c = checkinChanges({ previous: new Map([["a", 5], ["gone", 0]]), current: new Map([["a", 5]]) });
    expect(c.changes.find((x) => x.pocketId === "gone")?.delta).toBe(0);
  });
});
