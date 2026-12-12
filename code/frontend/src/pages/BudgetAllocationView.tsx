import React, { useEffect, useState } from "react";
import { CheckCircle2, Lock, SlidersHorizontal } from "lucide-react";
import { apiClient } from "../api/client";
import type { BudgetAllocationsResponse } from "../types/api";
import { formatNumber, formatObjective, formatUsd } from "../utils/format";
import { HorizontalBarChart, StackedAllocationBar } from "../components/Charts";
import { ErrorState, KpiCard, LoadingState, PaginationBar, SideTabPanel, StatusBadge } from "../components/UiPrimitives";

export function BudgetAllocationView({ onSelectCase }: { onSelectCase: (caseId: string) => void }) {
  const [data, setData] = useState<BudgetAllocationsResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("ledger");

  // Read-only What-If Simulator state (explicitly separated from output.csv)
  const [simCaseId, setSimCaseId] = useState("case_37");
  const [simBudget, setSimBudget] = useState(250);
  const [simResult, setSimResult] = useState<{
    is_simulation: boolean;
    note: string;
    case_id: string;
    simulated_budget_usd: number;
    simulated_allocated_usd: number;
    simulated_unallocated_usd: number;
    allocations: { ad_variant_id: string; scope: { scope_id: string }; allocation_usd: number }[];
  } | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    const ctrl = new AbortController();
    apiClient
      .getBudgetAllocations({ page, page_size: 40 }, ctrl.signal)
      .then(setData)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  };

  useEffect(() => load(), [page]);

  const runSimulation = (e: React.FormEvent) => {
    e.preventDefault();
    setSimLoading(true);
    apiClient
      .simulateBudget(simCaseId, simBudget)
      .then(setSimResult)
      .catch(() => setSimResult(null))
      .finally(() => setSimLoading(false));
  };

  if (loading) return <LoadingState message="Loading read-only budget ledger..." />;
  if (error || !data) return <ErrorState message={error || "Failed to load budget allocations"} onRetry={load} />;

  return (
    <div className="stack-md">
      <div>
        <h1 className="editorial-title" style={{ fontSize: 26 }}>
          Budget Allocation Ledger
        </h1>
        <p className="panel-subtitle">
          Submitted allocation commitments across {formatNumber(data.count)} funded placements, with scope cap, ad limit, and eligibility verification.
        </p>
      </div>

      <div className="notice-banner">
        <Lock size={16} style={{ flexShrink: 0, color: "var(--accent-forest)" }} />
        <div>
          <strong>Read-Only Allocation Ledger:</strong> These figures reflect the verified <span className="mono">output.csv</span> recommendations. The dashboard cannot alter submitted allocations.
        </div>
      </div>

      <div className="kpi-grid">
        <KpiCard label="Total Available Budget" value={formatUsd(data.summary.total_budget_usd)} />
        <KpiCard
          label="Recommended Spending"
          value={formatUsd(data.summary.total_allocated_usd)}
          sub={`${data.summary.utilization_pct}% utilization`}
        />
        <KpiCard label="Unallocated Reserve" value={formatUsd(data.summary.total_unallocated_usd)} />
        <KpiCard
          label="Cap & Eligibility Checks"
          value={data.summary.all_eligible && data.summary.all_within_caps ? "100% Verified" : "Violations Found"}
          sub={`${data.count} funded placements checked`}
        />
      </div>

      <div className="panel">
        <div className="panel-body">
          <StackedAllocationBar
            allocated={data.summary.total_allocated_usd}
            unallocated={data.summary.total_unallocated_usd}
          />
        </div>
      </div>

      <SideTabPanel
        activeId={activeTab}
        onChange={setActiveTab}
        railLabel="Budget Views"
        ariaLabel="Budget allocation sections"
        tabs={[
          {
            id: "ledger",
            label: "Verification Ledger",
            count: data.total,
            content: (
              <div className="panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title">Allocation Verification Table ({data.total})</h2>
                    <p className="panel-subtitle">Click a case_id to open the full decision audit</p>
                  </div>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Case / Client</th>
                        <th>Objective</th>
                        <th>Ad &amp; Scope</th>
                        <th>Market &amp; Placement</th>
                        <th>Allocation</th>
                        <th>Scope Cap / Ad Limit</th>
                        <th>Compliance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((row, idx) => (
                        <tr key={`${row.case_id}-${row.ad_variant_id}-${row.scope_id}-${idx}`}>
                          <td>
                            <div className="client-name">{row.brand}</div>
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: "1px 7px", fontSize: 11, marginTop: 3 }}
                              onClick={() => onSelectCase(row.case_id)}
                            >
                              <span className="mono">{row.case_id}</span>
                            </button>
                          </td>
                          <td style={{ fontSize: 12 }}>{formatObjective(row.objective)}</td>
                          <td className="mono" style={{ fontSize: 12 }}>
                            <div style={{ fontWeight: 600 }}>{row.ad_variant_id}</div>
                            <div style={{ color: "var(--ink-muted)" }}>{row.scope_id}</div>
                          </td>
                          <td style={{ fontSize: 12 }}>
                            <div>{row.country} · {row.region}</div>
                            <div style={{ color: "var(--ink-muted)" }}>{row.platform} / {row.channel}</div>
                          </td>
                          <td className="num" style={{ fontWeight: 700, color: "var(--accent-forest)" }}>
                            {formatUsd(row.allocation_usd)}
                            <div style={{ fontSize: 11, fontWeight: 400, color: "var(--ink-muted)" }}>
                              of {formatUsd(row.budget_usd)}
                            </div>
                          </td>
                          <td className="num" style={{ fontSize: 12 }}>
                            <div>Scope: {row.scope_cap_usd !== null ? formatUsd(row.scope_cap_usd) : "None"}</div>
                            <div>Ad: {row.ad_limit_usd !== null ? formatUsd(row.ad_limit_usd) : "None"}</div>
                          </td>
                          <td style={{ fontSize: 12 }}>
                            {row.eligible && row.within_scope_cap && row.within_ad_limit && row.within_case_budget ? (
                              <span className="badge badge-confirmed">
                                <CheckCircle2 size={11} /> Eligible &amp; Within Caps
                              </span>
                            ) : (
                              <StatusBadge status="fail" />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginationBar page={data.page} totalPages={data.total_pages} total={data.total} onPageChange={setPage} />
              </div>
            ),
          },
          {
            id: "breakdowns",
            label: "Spend Breakdowns",
            count: 3,
            content: (
              <div className="grid-3">
                <div className="panel">
                  <div className="panel-header">
                    <h2 className="panel-title">By Advertisement (Top 10)</h2>
                  </div>
                  <div className="panel-body">
                    <HorizontalBarChart
                      data={data.by_ad.slice(0, 10).map((a) => ({
                        label: `${a.ad_id} · ${a.brand || ""}`,
                        sublabel: `${a.allocations}x`,
                        value: a.total_usd,
                      }))}
                      valueFormatter={formatUsd}
                    />
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-header">
                    <h2 className="panel-title">By Market (Top 10)</h2>
                  </div>
                  <div className="panel-body">
                    <HorizontalBarChart
                      data={data.by_market.slice(0, 10).map((m) => ({
                        label: m.market,
                        sublabel: `${m.allocations}x`,
                        value: m.total_usd,
                      }))}
                      valueFormatter={formatUsd}
                      accentColor="#132238"
                    />
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-header">
                    <h2 className="panel-title">By Placement</h2>
                  </div>
                  <div className="panel-body">
                    <HorizontalBarChart
                      data={data.by_placement.slice(0, 10).map((p) => ({
                        label: p.placement,
                        sublabel: `${p.allocations}x`,
                        value: p.total_usd,
                      }))}
                      valueFormatter={formatUsd}
                      accentColor="#3d5a80"
                    />
                  </div>
                </div>
              </div>
            ),
          },
          {
            id: "simulator",
            label: "What-If Simulator",
            content: (
              <div className="panel" style={{ borderColor: "var(--status-pending-border)" }}>
                <div className="panel-header" style={{ backgroundColor: "var(--status-pending-bg)" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <SlidersHorizontal size={16} />
                      <h2 className="panel-title">What-If Budget Simulator</h2>
                      <StatusBadge status="projected" />
                    </div>
                    <p className="panel-subtitle">
                      Simulation only — runs cap-constrained allocation in memory without modifying submitted <span className="mono">output.csv</span>.
                    </p>
                  </div>
                </div>
                <div className="panel-body">
                  <form onSubmit={runSimulation} className="toolbar" style={{ marginBottom: simResult ? 14 : 0 }}>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                      <span>Case ID:</span>
                      <input
                        type="text"
                        className="input mono"
                        value={simCaseId}
                        onChange={(e) => setSimCaseId(e.target.value)}
                        style={{ width: 120 }}
                      />
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                      <span>Simulated Budget ($):</span>
                      <input
                        type="number"
                        className="input mono"
                        min={0}
                        max={100000}
                        step={5}
                        value={simBudget}
                        onChange={(e) => setSimBudget(Number(e.target.value))}
                        style={{ width: 120 }}
                      />
                    </label>
                    <button type="submit" className="btn btn-primary" disabled={simLoading}>
                      {simLoading ? "Simulating..." : "Run Read-Only Simulation"}
                    </button>
                  </form>

                  {simResult && (
                    <div style={{ padding: 12, backgroundColor: "var(--bg-subtle)", borderRadius: 4, border: "1px solid var(--border-hairline)" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                        <div>
                          <strong>Simulated Result ({simResult.case_id}):</strong>{" "}
                          Allocated <span className="mono">{formatUsd(simResult.simulated_allocated_usd)}</span> · Unallocated{" "}
                          <span className="mono">{formatUsd(simResult.simulated_unallocated_usd)}</span>
                        </div>
                        <span className="badge badge-pending">SIMULATION — NOT WRITTEN TO OUTPUT.CSV</span>
                      </div>
                      {simResult.allocations.length === 0 ? (
                        <div style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>No eligible passing placements for this case.</div>
                      ) : (
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          {simResult.allocations.map((a) => (
                            <span key={`${a.ad_variant_id}-${a.scope.scope_id}`} className="mono" style={{ fontSize: 12, padding: "4px 8px", background: "#fff", border: "1px solid var(--border-hairline)", borderRadius: 4 }}>
                              {a.ad_variant_id} @ {a.scope.scope_id}: <strong>{formatUsd(a.allocation_usd)}</strong>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
