import { describe, expect, it } from "vitest";
import { CIRCUMFERENCE, chartColor, donutSegments } from "./donut";

describe("donutSegments", () => {
  it("irisan mengisi lingkaran penuh dikurangi celah", () => {
    const segs = donutSegments([6_030_000, 4_180_000, 3_760_000, 2_050_000, 500_000, 300_000]);
    expect(segs).toHaveLength(6);
    expect(segs[0].rotate).toBeCloseTo(-90);
    const totalLen = segs.reduce((s, x) => s + x.length, 0);
    expect(totalLen).toBeCloseTo(CIRCUMFERENCE - 6 * 2.5, 0);
    // sudut berikutnya = sudut sebelumnya + porsi sebelumnya
    expect(segs[1].rotate).toBeCloseTo(-90 + (6_030_000 / 16_820_000) * 360, 5);
  });
  it("nilai nol atau negatif tidak digambar dan tidak menggeser irisan lain", () => {
    const segs = donutSegments([100, 0, -50, 100]);
    expect(segs[1].length).toBe(0);
    expect(segs[2].length).toBe(0);
    expect(segs[3].rotate).toBeCloseTo(-90 + 180);
  });
  it("semua nol: tidak ada irisan, tanpa NaN", () => {
    expect(donutSegments([0, 0]).every((s) => s.length === 0 && Number.isFinite(s.rotate))).toBe(true);
    expect(donutSegments([])).toEqual([]);
  });
  it("irisan sangat kecil tetap terlihat (minimal 2)", () => {
    expect(donutSegments([1_000_000, 1])[1].length).toBe(2);
  });
  it("warna berputar", () => {
    expect(chartColor(0)).toBe(chartColor(8));
  });
  it("tanpa ungu: tidak ada warna dengan hue 255-320 derajat dan saturasi berarti", () => {
    const hue = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      if (max === min) return { h: 0, s: 0 };
      const d = max - min;
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return { h: (h * 60 + 360) % 360, s: d / (1 - Math.abs(max + min - 1)) };
    };
    for (let i = 0; i < 8; i++) {
      const { h, s } = hue(chartColor(i));
      expect(s < 0.15 || h < 255 || h > 320, chartColor(i)).toBe(true);
    }
  });
});
