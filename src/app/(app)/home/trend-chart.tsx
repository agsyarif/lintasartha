import { formatMonthShort, type TrendPoint } from "@/domain";

const W = 312;
const X0 = 18;
const X1 = 294;
const TOP = 28;
const BOTTOM = 96;

const inMillions = (n: number) => String(Math.round(n / 100_000) / 10);

export function TrendChart({ points }: { points: TrendPoint[] }) {
  if (points.length < 2) {
    return (
      <p className="text-sm text-[#4F5866]">
        Your trend appears after check-ins in two different months. Right now there is {points.length === 0 ? "no check-in" : "one month"} to show.
      </p>
    );
  }
  const totals = points.map((p) => p.total);
  const min = Math.min(...totals);
  const max = Math.max(...totals);
  const xs = points.map((_, i) => X0 + (i * (X1 - X0)) / (points.length - 1));
  const ys = totals.map((t) => (max === min ? (TOP + BOTTOM) / 2 : TOP + ((max - t) / (max - min)) * (BOTTOM - TOP)));
  const line = xs.map((x, i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${ys[i].toFixed(1)}`).join("");
  const area = `${line}V110H${X0}Z`;
  const label = points.map((p) => `${formatMonthShort(p.month)} ${inMillions(p.total)}`).join(", ");

  return (
    <svg role="img" aria-label={`Total trend in millions: ${label}`} width="100%" viewBox={`0 0 ${W} 130`} className="block overflow-visible">
      <defs>
        <linearGradient id="trend-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1273DE" stopOpacity=".30" />
          <stop offset="1" stopColor="#1273DE" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path className="fade" d={area} fill="url(#trend-area)" />
      <path className="line" d={line} fill="none" stroke="#0A5FC2" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <g className="fade" fill="#FFFFFF" stroke="#0A5FC2" strokeWidth="2.5">
        {xs.map((x, i) =>
          i === xs.length - 1 ? (
            <circle key={i} cx={x} cy={ys[i]} r="6" fill="#0A5FC2" stroke="#FFFFFF" />
          ) : (
            <circle key={i} cx={x} cy={ys[i]} r="4" />
          ),
        )}
      </g>
      <g fontSize="11" fontWeight="700" fill="#111827" textAnchor="middle">
        {xs.map((x, i) => (
          <text key={i} x={x} y={ys[i] - 13}>
            {inMillions(totals[i])}
          </text>
        ))}
      </g>
      <g fontSize="11" fill="#4F5866" textAnchor="middle">
        {xs.map((x, i) => (
          <text key={i} x={x} y="127">
            {formatMonthShort(points[i].month)}
          </text>
        ))}
      </g>
    </svg>
  );
}
