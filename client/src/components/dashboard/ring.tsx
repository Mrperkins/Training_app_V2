const PALETTE = {
  red: "#FF453A",
  orange: "#FF9F0A",
  green: "#30D158",
  border: "#1f1f1f",
  dim: "#444",
};

export function Ring({ value }: { value: number | null }) {
  const r = 28, circ = 2 * Math.PI * r;
  const c = value == null
    ? PALETTE.dim
    : value < 40 ? PALETTE.red : value < 65 ? PALETTE.orange : PALETTE.green;
  const fill = value == null ? 0 : (value / 100) * circ * 0.75;
  return (
    <svg width={72} height={72} viewBox="0 0 72 72" style={{ transform: "rotate(135deg)", flexShrink: 0 }}>
      <circle cx={36} cy={36} r={r} fill="none" stroke={PALETTE.border} strokeWidth={5}
        strokeDasharray={`${circ * 0.75} ${circ * 0.25}`} strokeLinecap="round" />
      {value != null && (
        <circle cx={36} cy={36} r={r} fill="none" stroke={c} strokeWidth={5}
          strokeDasharray={`${fill} ${circ - fill + circ * 0.25}`} strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 6px ${c})`, transition: "stroke-dasharray 1.2s ease" }} />
      )}
    </svg>
  );
}
