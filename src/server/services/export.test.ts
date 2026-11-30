import { describe, expect, it } from "vitest";
import { normalizeTimestamps } from "./export";

describe("normalizeTimestamps", () => {
  it("mengubah timestamptz pg ke ISO 8601 UTC", () => {
    expect(normalizeTimestamps({ a: "2026-11-30 08:32:10.080923+00" }).a).toBe("2026-11-30T08:32:10.080Z");
    expect(normalizeTimestamps({ a: "2026-11-26 09:00:00+07" }).a).toBe("2026-11-26T02:00:00.000Z");
    expect(normalizeTimestamps({ a: "2026-11-26 09:00:00+07:00" }).a).toBe("2026-11-26T02:00:00.000Z");
    expect(normalizeTimestamps({ a: "2026-11-26 09:00:00-0330" }).a).toBe("2026-11-26T12:30:00.000Z");
    expect(normalizeTimestamps({ a: "2026-11-26 09:00:00" }).a).toBe("2026-11-26T09:00:00.000Z");
  });
  it("tidak menyentuh tanggal murni, angka, null, boolean, dan teks biasa", () => {
    const row = { due: "2027-02-10", period: "2026-11-01", n: 5, x: null, b: true, name: "Bibit 2026-11-30 08:00" };
    expect(normalizeTimestamps(row)).toEqual(row);
  });
});
