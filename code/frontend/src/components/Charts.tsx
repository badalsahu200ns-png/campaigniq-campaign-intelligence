import { formatUsd, formatNumber, formatPct } from "../utils/format";

export function HorizontalBarChart({
  data,
  valueFormatter = formatNumber,
  accentColor = "#1f513b",
  secondaryAccessor,
}: {
  data: { label: string; value: number; secondary?: number; sublabel?: string }[];
  valueFormatter?: (v: number) => string;
  accentColor?: string;
  secondaryAccessor?: boolean;
}) {
  if (!data.length) {
    return <div style={{ color: "var(--ink-muted)", fontSize: 13 }}>No chart data available.</div>;
  }
  const maxVal = Math.max(
    1,
    ...data.map((d) => d.value + (secondaryAccessor ? d.secondary || 0 : 0))
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {secondaryAccessor && (
        <div style={{ display: "flex", gap: 14, fontSize: 11.5, color: "var(--ink-muted)", paddingBottom: 4, borderBottom: "1px solid var(--border-hairline)" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: accentColor, display: "inline-block" }} />
            Allocated
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: "#c8b99a", display: "inline-block" }} />
            Unallocated Reserve
          </span>
        </div>
      )}
      {data.map((row) => {
        const total = row.value + (secondaryAccessor ? row.secondary || 0 : 0);
        const primaryPct = Math.min(100, (row.value / maxVal) * 100);
        const secPct = secondaryAccessor ? Math.min(100 - primaryPct, ((row.secondary || 0) / maxVal) * 100) : 0;
        return (
          <div key={row.label}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 4, gap: 8 }}>
              <span style={{ fontWeight: 500, color: "var(--ink-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {row.label}
                {row.sublabel && <span style={{ color: "var(--ink-muted)", fontWeight: 400 }}> · {row.sublabel}</span>}
              </span>
              <span className="num" style={{ color: "var(--ink-secondary)", flexShrink: 0 }}>
                {valueFormatter(row.value)}
                {secondaryAccessor && row.secondary !== undefined ? ` / ${valueFormatter(total)}` : ""}
              </span>
            </div>
            <div
              style={{
                height: 9,
                backgroundColor: "#ece9e1",
                borderRadius: 3,
                overflow: "hidden",
                display: "flex",
              }}
              aria-hidden="true"
            >
              <div style={{ width: `${primaryPct}%`, backgroundColor: accentColor }} />
              {secondaryAccessor && secPct > 0 && (
                <div style={{ width: `${secPct}%`, backgroundColor: "#c8b99a" }} />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ColumnHistogram({
  data,
  height = 160,
  barColor = "#132238",
}: {
  data: { label: string; count: number }[];
  height?: number;
  barColor?: string;
}) {
  if (!data.length) return null;
  const max = Math.max(1, ...data.map((d) => d.count));
  const width = 440;
  const padBottom = 26;
  const padTop = 22;
  const chartH = height - padBottom - padTop;
  const colW = width / data.length;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="Distribution chart">
      {[0.25, 0.5, 0.75, 1].map((frac) => {
        const gy = padTop + chartH * (1 - frac);
        return (
          <line key={frac} x1={0} y1={gy} x2={width} y2={gy} stroke="#eae6dc" strokeWidth={1} strokeDasharray="3 3" />
        );
      })}
      <line x1={0} y1={padTop + chartH} x2={width} y2={padTop + chartH} stroke="#d6d2c8" strokeWidth={1} />
      {data.map((d, idx) => {
        const barH = (d.count / max) * chartH;
        const x = idx * colW + colW * 0.22;
        const w = colW * 0.56;
        const y = padTop + chartH - barH;
        return (
          <g key={d.label}>
            <rect x={x} y={y} width={w} height={Math.max(2, barH)} fill={barColor} rx={2} />
            <text
              x={x + w / 2}
              y={y - 5}
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill="#132238"
              fontFamily="IBM Plex Mono, monospace"
            >
              {d.count}
            </text>
            <text
              x={x + w / 2}
              y={height - 7}
              textAnchor="middle"
              fontSize="10.5"
              fill="#66758a"
              fontFamily="IBM Plex Sans, sans-serif"
            >
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function StackedAllocationBar({
  allocated,
  unallocated,
}: {
  allocated: number;
  unallocated: number;
}) {
  const total = allocated + unallocated;
  const allocPct = total > 0 ? (allocated / total) * 100 : 0;
  const unallocPct = total > 0 ? 100 - allocPct : 0;
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: 12.5, marginBottom: 8 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: "#1f513b", display: "inline-block" }} />
          <strong style={{ color: "var(--accent-forest)" }}>Recommended Spend:</strong>{" "}
          <span className="num">{formatUsd(allocated)} ({allocPct.toFixed(1)}%)</span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: "#c8b99a", display: "inline-block" }} />
          <strong style={{ color: "var(--ink-muted)" }}>Unallocated Reserve:</strong>{" "}
          <span className="num">{formatUsd(unallocated)} ({unallocPct.toFixed(1)}%)</span>
        </span>
      </div>
      <div style={{ height: 13, borderRadius: 3, overflow: "hidden", display: "flex", backgroundColor: "#e6e2d8", border: "1px solid var(--border-hairline)" }}>
        <div style={{ width: `${allocPct}%`, backgroundColor: "#1f513b" }} title={`Allocated: ${formatUsd(allocated)}`} />
        <div style={{ width: `${unallocPct}%`, backgroundColor: "#c8b99a" }} title={`Unallocated: ${formatUsd(unallocated)}`} />
      </div>
    </div>
  );
}

export function FunnelConversionChart({
  impressions,
  clicks,
  ctrPct,
  confirmedOutcomes,
  confirmedCount,
  partialWindowCount,
  pendingCount,
  unavailableCount,
}: {
  impressions: number;
  clicks: number;
  ctrPct: number | null;
  confirmedOutcomes: number;
  confirmedCount: number;
  partialWindowCount: number;
  pendingCount: number;
  unavailableCount: number;
}) {
  const clickRateWidth = impressions > 0 ? Math.max(4, Math.min(100, (clicks / impressions) * 100 * 8)) : 0;
  const outcomeVsClicksPct = clicks > 0 ? (confirmedOutcomes / clicks) * 100 : null;
  const outcomeWidth = clicks > 0 ? Math.max(3, Math.min(100, (confirmedOutcomes / clicks) * clickRateWidth)) : 0;
  const totalDeliveries = confirmedCount + partialWindowCount + pendingCount + unavailableCount;
  const pct = (n: number) => (totalDeliveries > 0 ? (n / totalDeliveries) * 100 : 0);

  const stages = [
    {
      label: "Impressions",
      sub: "Total ad views",
      value: formatNumber(impressions),
      pctWidth: impressions > 0 ? 100 : 0,
      color: "#11223a",
    },
    {
      label: "Clicks (Non-Qualifying)",
      sub: ctrPct !== null ? `CTR ${formatPct(ctrPct)}` : "CTR Unavailable",
      value: formatNumber(clicks),
      pctWidth: clickRateWidth,
      color: "#3d5a80",
    },
    {
      label: "Confirmed Qualifying Outcomes",
      sub: outcomeVsClicksPct !== null ? `${formatPct(outcomeVsClicksPct)} of clicks` : "Awaiting settlement",
      value: formatNumber(confirmedOutcomes),
      pctWidth: outcomeWidth,
      color: "#1b523b",
    },
  ];

  const settlementSegments = [
    { label: "Confirmed", count: confirmedCount, color: "#1b523b" },
    { label: "Partial Window", count: partialWindowCount, color: "#c28518" },
    { label: "Pending", count: pendingCount, color: "#d9a441" },
    { label: "Unavailable", count: unavailableCount, color: "#9aa5b5" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {stages.map((st) => (
          <div key={st.label}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 4, gap: 8 }}>
              <span>
                <strong style={{ color: "var(--ink-primary)" }}>{st.label}</strong>{" "}
                <span style={{ color: "var(--ink-muted)", fontSize: 11.5 }}>· {st.sub}</span>
              </span>
              <span className="num" style={{ fontWeight: 700, color: "var(--ink-primary)" }}>
                {st.value}
              </span>
            </div>
            <div style={{ height: 10, backgroundColor: "#ece9e1", borderRadius: 3, overflow: "hidden" }} aria-hidden="true">
              <div style={{ width: `${st.pctWidth}%`, height: "100%", backgroundColor: st.color }} />
            </div>
          </div>
        ))}
      </div>

      <div style={{ borderTop: "1px solid var(--border-hairline)", paddingTop: 12 }}>
        <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--ink-muted)", textTransform: "uppercase", marginBottom: 6 }}>
          Delivery Settlement Mix ({formatNumber(totalDeliveries)} deliveries)
        </div>
        <div
          style={{
            height: 12,
            borderRadius: 3,
            overflow: "hidden",
            display: "flex",
            backgroundColor: "#ece9e1",
            border: "1px solid var(--border-hairline)",
            marginBottom: 8,
          }}
          aria-hidden="true"
        >
          {settlementSegments.map((seg) =>
            seg.count > 0 ? (
              <div
                key={seg.label}
                style={{ width: `${pct(seg.count)}%`, backgroundColor: seg.color }}
                title={`${seg.label}: ${formatNumber(seg.count)}`}
              />
            ) : null
          )}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 12 }}>
          {settlementSegments.map((seg) => (
            <span key={seg.label} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: seg.color, display: "inline-block" }} />
              <span style={{ color: "var(--ink-secondary)" }}>{seg.label}:</span>
              <strong className="num">{formatNumber(seg.count)}</strong>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
