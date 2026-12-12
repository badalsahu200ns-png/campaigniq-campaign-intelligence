import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { apiClient } from "../api/client";
import type { PerformanceResponse } from "../types/api";
import { formatDate, formatNumber, formatPct, formatUsd, humanizeSnake } from "../utils/format";
import { ColumnHistogram, FunnelConversionChart, HorizontalBarChart } from "../components/Charts";
import { EmptyState, ErrorState, KpiCard, LoadingState, PaginationBar, SideTabPanel, StatusBadge } from "../components/UiPrimitives";

export function PerformanceAnalysisView() {
  const [data, setData] = useState<PerformanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("charts");

  const [search, setSearch] = useState("");
  const [country, setCountry] = useState("");
  const [platform, setPlatform] = useState("");
  const [windowDays, setWindowDays] = useState<string>("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const load = () => {
    setLoading(true);
    setError(null);
    const ctrl = new AbortController();
    apiClient
      .getPerformance(
        {
          search,
          country: country || undefined,
          platform: platform || undefined,
          window_days: windowDays ? Number(windowDays) : undefined,
          status: status || undefined,
          page,
          page_size: 40,
        },
        ctrl.signal
      )
      .then(setData)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  };

  useEffect(() => load(), [search, country, platform, windowDays, status, page]);

  return (
    <div className="stack-md">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 className="editorial-title" style={{ fontSize: 24 }}>
            Performance Analysis
          </h1>
          <p className="panel-subtitle">
            Delivery funnel metrics, qualifying outcomes, cost per outcome, and secondary metric compliance across markets, placements, and creatives.
          </p>
        </div>
        <div className="notice-banner" style={{ padding: "7px 12px", fontSize: 12, maxWidth: 520 }}>
          <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1, color: "var(--status-pending-ink)" }} />
          <div>
            <strong>Window Discipline:</strong> 2–8 day secondary windows are strictly separated below.
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-body" style={{ padding: "10px 14px" }}>
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <input
              type="search"
              className="input input-search"
              placeholder="Search delivery_id, ad_id, case_id, brand..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              aria-label="Search performance records"
            />
            <select
              className="select"
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by country"
            >
              <option value="">All Countries</option>
              {(data?.filters.countries || []).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              className="select"
              value={platform}
              onChange={(e) => {
                setPlatform(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by platform"
            >
              <option value="">All Platforms</option>
              {(data?.filters.platforms || []).map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
            <select
              className="select"
              value={windowDays}
              onChange={(e) => {
                setWindowDays(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by observation window"
            >
              <option value="">All Measurement Windows</option>
              {(data?.filters.window_days || []).map((w) => (
                <option key={w} value={String(w)}>{w}-day window</option>
              ))}
            </select>
            <select
              className="select"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by reporting status"
            >
              <option value="">All Settlement Statuses</option>
              <option value="confirmed">Confirmed</option>
              <option value="partial_window">Partial Window</option>
              <option value="pending">Pending</option>
              <option value="unavailable">Unavailable</option>
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <LoadingState message="Aggregating delivery and outcome reports..." />
      ) : error || !data ? (
        <ErrorState message={error || "Failed to load performance"} onRetry={load} />
      ) : (
        <>
          <div className="kpi-grid">
            <KpiCard label="Filtered Deliveries" value={formatNumber(data.totals.deliveries)} />
            <KpiCard label="Impressions" value={formatNumber(data.totals.impressions)} />
            <KpiCard
              label="Clicks & CTR"
              value={formatNumber(data.totals.clicks)}
              sub={`CTR: ${formatPct(data.totals.ctr_pct)}`}
              tooltip="Clicks and CTR measure initial interaction only, not qualifying business outcomes."
            />
            <KpiCard
              label="Confirmed Outcomes"
              value={formatNumber(data.totals.confirmed_outcomes)}
              sub={`${data.totals.confirmed_count} confirmed · ${data.totals.pending_count} pending · ${data.totals.unavailable_count} unavail`}
            />
            <KpiCard
              label="Spend & Avg CPO"
              value={formatUsd(data.totals.spend_usd)}
              sub={`Confirmed CPO: ${formatUsd(data.totals.avg_cpo_usd)}`}
            />
          </div>

          <SideTabPanel
            activeId={activeTab}
            onChange={setActiveTab}
            railLabel="Performance Views"
            ariaLabel="Performance analysis sections"
            tabs={[
              {
                id: "charts",
                label: "Charts & Funnel",
                content: (
                  <div className="stack-md">
                    <div className="grid-2">
                      <div className="panel">
                        <div className="panel-header">
                          <div>
                            <h2 className="panel-title">Funnel Conversion &amp; Settlement Mix</h2>
                            <p className="panel-subtitle">Impressions through confirmed qualifying outcomes (clicks shown for context only)</p>
                          </div>
                        </div>
                        <div className="panel-body">
                          <FunnelConversionChart
                            impressions={data.totals.impressions}
                            clicks={data.totals.clicks}
                            ctrPct={data.totals.ctr_pct}
                            confirmedOutcomes={data.totals.confirmed_outcomes}
                            confirmedCount={data.totals.confirmed_count}
                            partialWindowCount={data.totals.partial_window_count}
                            pendingCount={data.totals.pending_count}
                            unavailableCount={data.totals.unavailable_count}
                          />
                        </div>
                      </div>

                      <div className="panel">
                        <div className="panel-header">
                          <div>
                            <h2 className="panel-title">Confirmed Outcomes by Placement</h2>
                            <p className="panel-subtitle">Top platforms and channels ranked by confirmed qualifying outcomes</p>
                          </div>
                        </div>
                        <div className="panel-body">
                          {data.placement_breakdown.length === 0 ? (
                            <EmptyState title="No placement data" description="Adjust filters to view placement charts." />
                          ) : (
                            <ColumnHistogram
                              data={data.placement_breakdown.slice(0, 6).map((p) => ({
                                label: `${p.platform || "—"}`.slice(0, 11),
                                count: p.confirmed_outcomes,
                              }))}
                              barColor="#1b523b"
                            />
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid-2">
                      <div className="panel">
                        <div className="panel-header">
                          <div>
                            <h2 className="panel-title">Top Markets by Ad Spend</h2>
                            <p className="panel-subtitle">Spend vs. confirmed cost per qualifying outcome</p>
                          </div>
                        </div>
                        <div className="panel-body">
                          <HorizontalBarChart
                            data={data.market_breakdown.slice(0, 8).map((m) => ({
                              label: `${m.country} · ${m.region}`,
                              sublabel: m.cpo_usd !== null ? `CPO ${formatUsd(m.cpo_usd)}` : "CPO Unavailable",
                              value: m.spend_usd,
                            }))}
                            valueFormatter={formatUsd}
                          />
                        </div>
                      </div>

                      <div className="panel">
                        <div className="panel-header">
                          <div>
                            <h2 className="panel-title">Top Creatives by Confirmed Outcomes</h2>
                            <p className="panel-subtitle">Highest-yielding creative variants with confirmed CPO</p>
                          </div>
                        </div>
                        <div className="panel-body">
                          <HorizontalBarChart
                            data={data.creative_breakdown
                              .filter((c) => c.confirmed_outcomes > 0)
                              .slice(0, 8)
                              .map((c) => ({
                                label: `${c.brand || "Client"} · ${c.ad_id}`,
                                sublabel: c.cpo_usd !== null ? `CPO ${formatUsd(c.cpo_usd)}` : "CPO Unavailable",
                                value: c.confirmed_outcomes,
                              }))}
                            valueFormatter={formatNumber}
                            accentColor="#11223a"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ),
              },
              {
                id: "windows",
                label: "Measurement Windows",
                count: data.window_groups.length,
                content: (
                  <div className="stack-md">
                    <div className="panel">
                      <div className="panel-header">
                        <div>
                          <h2 className="panel-title">Confirmed Secondary Rates by Measurement Window</h2>
                          <p className="panel-subtitle">Each (metric, window_days) bucket plotted independently without cross-window averaging</p>
                        </div>
                      </div>
                      <div className="panel-body">
                        <HorizontalBarChart
                          data={data.window_groups
                            .filter((wg) => wg.rate_pct !== null)
                            .slice(0, 12)
                            .map((wg) => ({
                              label: `${humanizeSnake(wg.metric)} (${wg.window_days ? `${wg.window_days}d` : "No Report"})`,
                              sublabel: `${wg.confirmed_deliveries}/${wg.deliveries} confirmed`,
                              value: wg.rate_pct || 0,
                            }))}
                          valueFormatter={(v) => formatPct(v)}
                          accentColor="#11223a"
                        />
                      </div>
                    </div>

                    <div className="panel">
                      <div className="panel-header">
                        <div>
                          <h2 className="panel-title">Secondary Metric Performance by Measurement Window</h2>
                          <p className="panel-subtitle">Grouped strictly by (metric, window_days) to avoid mixing incomparable observation windows</p>
                        </div>
                      </div>
                      <div className="table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Secondary Metric</th>
                              <th>Window</th>
                              <th>Deliveries</th>
                              <th>Confirmed</th>
                              <th>Pending</th>
                              <th>Unavailable</th>
                              <th>Counts (Num / Den)</th>
                              <th>Confirmed Rate</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.window_groups.map((wg) => (
                              <tr key={`${wg.metric}-${wg.window_days}`}>
                                <td style={{ fontWeight: 500 }}>{humanizeSnake(wg.metric)}</td>
                                <td className="mono">{wg.window_days ? `${wg.window_days} days` : "No Report"}</td>
                                <td className="num">{formatNumber(wg.deliveries)}</td>
                                <td className="num">{formatNumber(wg.confirmed_deliveries)}</td>
                                <td className="num">{formatNumber(wg.pending_deliveries)}</td>
                                <td className="num">{formatNumber(wg.unavailable_deliveries)}</td>
                                <td className="num">
                                  {wg.denominator > 0 ? `${formatNumber(wg.numerator)} / ${formatNumber(wg.denominator)}` : "Unavailable"}
                                </td>
                                <td className="num" style={{ fontWeight: 600 }}>{formatPct(wg.rate_pct)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ),
              },
              {
                id: "markets",
                label: "Markets & Placements",
                count: data.market_breakdown.length,
                content: (
                  <div className="grid-2">
                    <div className="panel">
                      <div className="panel-header">
                        <div>
                          <h2 className="panel-title">Market Comparisons</h2>
                          <p className="panel-subtitle">Top markets by ad spend and confirmed qualifying outcomes</p>
                        </div>
                      </div>
                      <div className="panel-body">
                        <HorizontalBarChart
                          data={data.market_breakdown.slice(0, 10).map((m) => ({
                            label: `${m.country} · ${m.region}`,
                            sublabel: m.cpo_usd !== null ? `CPO ${formatUsd(m.cpo_usd)}` : "CPO Unavailable",
                            value: m.spend_usd,
                          }))}
                          valueFormatter={formatUsd}
                        />
                      </div>
                    </div>

                    <div className="panel">
                      <div className="panel-header">
                        <div>
                          <h2 className="panel-title">Placement Comparisons</h2>
                          <p className="panel-subtitle">Platform and channel performance with confirmed outcome yield</p>
                        </div>
                      </div>
                      <div className="panel-body">
                        <HorizontalBarChart
                          data={data.placement_breakdown.slice(0, 10).map((p) => ({
                            label: `${p.platform} / ${p.channel}`,
                            sublabel: `${formatNumber(p.confirmed_outcomes)} outcomes`,
                            value: p.spend_usd,
                          }))}
                          valueFormatter={formatUsd}
                          accentColor="#132238"
                        />
                      </div>
                    </div>
                  </div>
                ),
              },
              {
                id: "creatives",
                label: "Creative Performance",
                count: data.creative_breakdown.length,
                content: (
                  <div className="stack-md">
                    {data.creative_breakdown.length > 0 && (
                      <div className="grid-2">
                        <div className="panel">
                          <div className="panel-header">
                            <div>
                              <h2 className="panel-title">Top Creatives by Confirmed Outcomes</h2>
                              <p className="panel-subtitle">Qualifying outcome volume across top 8 ad variants</p>
                            </div>
                          </div>
                          <div className="panel-body">
                            <HorizontalBarChart
                              data={data.creative_breakdown.slice(0, 8).map((cr) => ({
                                label: `${cr.brand || "Client"} · ${cr.ad_id}`,
                                sublabel: `${formatNumber(cr.deliveries)} deliv`,
                                value: cr.confirmed_outcomes,
                              }))}
                              valueFormatter={formatNumber}
                            />
                          </div>
                        </div>

                        <div className="panel">
                          <div className="panel-header">
                            <div>
                              <h2 className="panel-title">Creative Cost per Outcome (CPO)</h2>
                              <p className="panel-subtitle">Confirmed spend efficiency across active variants (lower is better)</p>
                            </div>
                          </div>
                          <div className="panel-body">
                            <HorizontalBarChart
                              data={[...data.creative_breakdown]
                                .filter((cr) => cr.cpo_usd !== null)
                                .sort((a, b) => (a.cpo_usd ?? 0) - (b.cpo_usd ?? 0))
                                .slice(0, 8)
                                .map((cr) => ({
                                  label: `${cr.brand || "Client"} · ${cr.ad_id}`,
                                  sublabel: `${formatNumber(cr.confirmed_outcomes)} outcomes`,
                                  value: cr.cpo_usd ?? 0,
                                }))}
                              valueFormatter={formatUsd}
                              accentColor="#11223a"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="panel">
                      <div className="panel-header">
                        <div>
                          <h2 className="panel-title">Creative Variant Performance ({data.creative_breakdown.length})</h2>
                          <p className="panel-subtitle">Delivery, CTR (non-qualifying), confirmed qualifying outcomes, and cost per outcome by ad variant</p>
                        </div>
                      </div>
                    {data.creative_breakdown.length === 0 ? (
                      <div className="panel-body">
                        <EmptyState title="No creative performance data" description="Try relaxing filters above." />
                      </div>
                    ) : (
                      <div className="table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Client &amp; Ad</th>
                              <th>CTA</th>
                              <th>Deliveries</th>
                              <th>Impr · Clicks · CTR</th>
                              <th>Spend · CPO</th>
                              <th>Outcomes</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.creative_breakdown.slice(0, 30).map((cr) => (
                              <tr key={cr.ad_id}>
                                <td>
                                  <div className="client-name">{cr.brand || "—"}</div>
                                  <div className="case-id-subtle">
                                    {cr.ad_id} · {cr.ad_source || "—"}
                                  </div>
                                </td>
                                <td style={{ fontSize: 12, maxWidth: 160 }}>{cr.cta || "—"}</td>
                                <td className="num">{formatNumber(cr.deliveries)}</td>
                                <td className="num" style={{ fontSize: 12 }}>
                                  <div>{formatNumber(cr.impressions)} impr</div>
                                  <div style={{ color: "var(--ink-muted)" }}>{formatNumber(cr.clicks)} clicks ({formatPct(cr.ctr_pct)})</div>
                                </td>
                                <td className="num" style={{ fontSize: 12 }}>
                                  <div>{formatUsd(cr.spend_usd)}</div>
                                  <div style={{ fontWeight: 600 }}>CPO: {formatUsd(cr.cpo_usd)}</div>
                                </td>
                                <td className="num">
                                  <strong>{formatNumber(cr.confirmed_outcomes)}</strong>
                                  {cr.pending_or_unavail > 0 && (
                                    <div style={{ fontSize: 11, color: "var(--status-pending-ink)" }}>{cr.pending_or_unavail} pending/unavail</div>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    </div>
                  </div>
                ),
              },
              {
                id: "ledger",
                label: "Delivery Ledger",
                count: data.count,
                content: (
                  <div className="panel">
                    <div className="panel-header">
                      <div>
                        <h2 className="panel-title">Delivery &amp; Funnel Ledger ({data.count})</h2>
                        <p className="panel-subtitle">Individual delivery impressions, clicks, funnel counts, qualifying outcomes, and settlement dates</p>
                      </div>
                    </div>
                    {data.items.length === 0 ? (
                      <div className="panel-body">
                        <EmptyState title="No delivery records" description="Try relaxing filters above." />
                      </div>
                    ) : (
                      <div className="table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Delivery / Ad</th>
                              <th>Market &amp; Placement</th>
                              <th>Date</th>
                              <th>Impr · Clicks · CTR</th>
                              <th>Funnel → Outcome</th>
                              <th>Spend · CPO</th>
                              <th>Secondary Metric</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.items.map((r) => (
                              <tr key={r.delivery_id}>
                                <td>
                                  <div className="mono" style={{ fontWeight: 600 }}>{r.delivery_id}</div>
                                  <div className="mono" style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                                    {r.ad_id} · {r.case_id || "—"}
                                  </div>
                                </td>
                                <td style={{ fontSize: 12 }}>
                                  <div>{r.country} · {r.region}</div>
                                  <div style={{ color: "var(--ink-muted)" }}>{r.platform} / {r.channel}</div>
                                </td>
                                <td className="mono" style={{ fontSize: 12 }}>{formatDate(r.delivery_date)}</td>
                                <td className="num" style={{ fontSize: 12 }}>
                                  <div>{formatNumber(r.impressions)} impr</div>
                                  <div>{formatNumber(r.clicks)} clicks ({formatPct(r.ctr)})</div>
                                </td>
                                <td className="num" style={{ fontSize: 12 }}>
                                  <div>Funnel: {formatNumber(r.funnel_count)}</div>
                                  <div>
                                    Qualifying: <strong>{r.qualifying_outcomes !== null ? formatNumber(r.qualifying_outcomes) : "—"}</strong>{" "}
                                    <StatusBadge status={r.outcome_status} />
                                  </div>
                                  {r.funnel_conversion_pct !== null && (
                                    <div style={{ color: "var(--ink-muted)" }}>Conv: {formatPct(r.funnel_conversion_pct)}</div>
                                  )}
                                </td>
                                <td className="num" style={{ fontSize: 12 }}>
                                  <div>{formatUsd(r.spend_usd)}</div>
                                  <div style={{ fontWeight: 600 }}>CPO: {formatUsd(r.cost_per_outcome)}</div>
                                </td>
                                <td className="num" style={{ fontSize: 12 }}>
                                  <div>{humanizeSnake(r.secondary_metric)}</div>
                                  <div>
                                    {r.secondary_rate_pct !== null ? formatPct(r.secondary_rate_pct) : "—"}{" "}
                                    <StatusBadge status={r.secondary_status} />
                                  </div>
                                  {r.secondary_window_days && (
                                    <div style={{ color: "var(--ink-muted)", fontSize: 11 }}>{r.secondary_window_days}d window</div>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <PaginationBar page={data.page} totalPages={data.total_pages} total={data.count} onPageChange={setPage} />
                  </div>
                ),
              },
            ]}
          />
        </>
      )}
    </div>
  );
}
