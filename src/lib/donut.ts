// Geometri donut (r = 56 pada viewBox 132). Murni, jadi bisa diuji.
export const RADIUS = 56;
export const CIRCUMFERENCE = 2 * Math.PI * RADIUS; // ~351.9

// Tanpa ungu (SPEC bagian 7).
export const CHART_COLORS = ["#0A5FC2", "#3B9BF0", "#52C8F2", "#33415C", "#F0A52E", "#1FA893", "#9AA9C2", "#7A4A00"];
export const chartColor = (i: number) => CHART_COLORS[i % CHART_COLORS.length];

export interface DonutSegment {
  /** Panjang busur (dasharray) dikurangi celah antar irisan. */
  length: number;
  /** Sudut awal dalam derajat; busur pertama mulai dari jam 12. */
  rotate: number;
}

/** Irisan donut dari jumlah uang. Nilai <= 0 tidak digambar (panjang 0). */
export function donutSegments(amounts: readonly number[], gap = 2.5): DonutSegment[] {
  const sum = amounts.reduce((s, a) => s + Math.max(0, a), 0);
  let acc = 0;
  return amounts.map((a) => {
    const share = sum > 0 && a > 0 ? a / sum : 0;
    const seg = { length: share > 0 ? Math.max(share * CIRCUMFERENCE - gap, 2) : 0, rotate: acc * 360 - 90 };
    acc += share;
    return seg;
  });
}
