import { useEffect, useState } from "react";
import { apiClient } from "../api/client";
import type { DashboardSummary } from "../types/api";
import { formatDate, formatNumber, formatObjective, formatUsd } from "../utils/format";
import { ColumnHistogram, HorizontalBarChart, StackedAllocationBar } from "../components/Charts";
import { ErrorState, KpiCard, LoadingState, SideTabPanel, StatusBadge } from "../components/UiPrimitives";

export function OverviewView({
  onSelectCase,
  onNavigate,
}: {
  onSelectCase: (caseId: string) => void;
  onNavigate: (tab: "portfolio" | "decisions" | "evidence" | "budget") => void;
}) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("budget");

  const load = () => {
    setLoading(true);
    setError(null);
    const ctrl = new AbortController();
    apiClient
      .getSummary(ctrl.signal)
      .then(setData)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  };

  useEffect(() => load(), []);

  if (loading) return <LoadingState message="Loading agency control room metrics..." />;
  if (error || !data) return <ErrorState message={error || "Missing summary data"} onRetry={load} />;

  const statusEntries = Object.entries(data.secondary_status_breakdown || {});

  return (
    <div className="stack-md">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 className="editorial-title" style={{ fontSize: 26 }}>
            Agency Portfolio Overview
          </h1>
          <p className="panel-subtitle">
            Cross-client budget allocation summary derived from verified campaign records ({formatDate(data.earliest_cutoff)} – {formatDate(data.data_cutoff)}).
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn" onClick={() => onNavigate("portfolio")}>
            View 30 Campaigns
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate("decisions")}>
            Open Decision Explorer
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <KpiCard
          label="Client Campaigns"
          value={formatNumber(data.total_client_campaigns)}
          sub="Active campaign briefs in repository"
          tooltip="Count of distinct client campaign briefs under dataset/campaign_briefs/."
        />
        <KpiCard
          label="Scored Requests"
          value={formatNumber(data.total_scored_requests)}
          sub={`${data.cases_with_allocations} funded · ${data.cases_without_allocations} held`}
          tooltip="Total requests in marketing_requests.csv verified against output.csv."
        />
        <KpiCard
          label="Proposed Allocations"
          value={formatNumber(data.total_proposed_allocations)}
          sub={`${formatUsd(data.total_allocated_budget_usd)} committed`}
          tooltip="Total funded (ad, scope) line items across all 500 scored requests."
        />
        <KpiCard
          label="Unallocated Budget"
          value={formatUsd(data.total_unallocated_budget_usd)}
          sub={`Of ${formatUsd(data.total_request_budget_usd)} total requested`}
          tooltip="Funds held back where verification data was incomplete, secondary limits failed, or caps were reached."
        />
        <KpiCard
          label="Incomplete Records"
          value={formatNumber(data.decisions_insufficient_evidence)}
          sub={`${data.cases_insufficient_evidence} cases impacted`}
          tooltip="Candidate decision metrics with pending or unavailable secondary metric records at cutoff."
        />
        <KpiCard
          label="Further Testing Needed"
          value={formatNumber(data.cases_requiring_further_testing)}
          sub={`${data.decisions_requiring_further_testing} pending secondary checks`}
          tooltip="Cases with pending reporting windows or requests asking for follow-up A/B experiments."
        />
      </div>

      <SideTabPanel
        activeId={activeTab}
        onChange={setActiveTab}
        railLabel="Overview Views"
        ariaLabel="Overview sections"
        tabs={[
          {
            id: "budget",
            label: "Budget & Objectives",
            count: data.objective_breakdown.length,
            content: (
              <div className="stack-md">
                <div className="panel">
                  <div className="panel-header">
                    <div>
                      <h2 className="panel-title">Portfolio Budget Utilization</h2>
                      <p className="panel-subtitle">Committed rollout allocations vs. conservative unallocated reserves</p>
                    </div>
                    <button type="button" className="btn" onClick={() => onNavigate("budget")}>
                      Inspect Budget Ledger
                    </button>
                  </div>
                  <div className="panel-body">
                    <StackedAllocationBar
                      allocated={data.total_allocated_budget_usd}
                      unallocated={data.total_unallocated_budget_usd}
                    />
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-header">
                    <div>
                      <h2 className="panel-title">Campaign Objective Breakdown</h2>
                      <p className="panel-subtitle">Request counts, funding rates, and budget reconciliation by primary objective</p>
                    </div>
                    <button type="button" className="btn" onClick={() => onNavigate("evidence")}>
                      Evaluator: {data.evaluator_summary.passed}/{data.evaluator_summary.total} Passed
                    </button>
                  </div>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Objective</th>
                          <th>Scored Cases</th>
                          <th>Funded Cases</th>
                          <th>Total Budget</th>
                          <th>Allocated</th>
                          <th>Unallocated</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.objective_breakdown.map((row) => (
                          <tr key={row.objective}>
                            <td style={{ fontWeight: 600 }}>{formatObjective(row.objective)}</td>
                            <td className="num">{formatNumber(row.cases)}</td>
                            <td className="num">{formatNumber(row.funded_cases)}</td>
                            <td className="num">{formatUsd(row.budget_usd)}</td>
                            <td className="num" style={{ color: "var(--accent-forest)", fontWeight: 600 }}>
                              {formatUsd(row.allocated_usd)}
                            </td>
                            <td className="num">{formatUsd(row.unallocated_usd)}</td>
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
            id: "performance",
            label: "Performance & Status",
            count: data.cpo_distribution.length,
            content: (
              <div className="panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title">Campaign Performance Distribution</h2>
                    <p className="panel-subtitle">Confirmed cost-per-qualifying-outcome distribution across evaluated candidates</p>
                  </div>
                </div>
                <div className="panel-body stack-md">
                  <ColumnHistogram data={data.cpo_distribution} barColor="#132238" />
                  <div style={{ borderTop: "1px solid var(--border-hairline)", paddingTop: 12 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-muted)", marginBottom: 8, textTransform: "uppercase" }}>
                      Settlement Status Breakdown
                    </div>
                    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                      {statusEntries.length === 0 ? (
                        <span style={{ color: "var(--ink-muted)" }}>Unavailable</span>
                      ) : (
                        statusEntries.map(([st, count]) => (
                          <div
                            key={st}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              padding: "6px 10px",
                              border: "1px solid var(--border-hairline)",
                              borderRadius: 4,
                              backgroundColor: "var(--bg-subtle)",
                            }}
                          >
                            <StatusBadge status={st} />
                            <span className="num" style={{ fontWeight: 600 }}>{formatNumber(count)}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ),
          },
          {
            id: "clients",
            label: "Top Client Allocations",
            count: Math.min(10, data.campaign_allocations.length),
            content: (
              <div className="panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title">Top Client Allocations</h2>
                    <p className="panel-subtitle">Committed spend vs. unallocated reserve across top 10 campaigns</p>
                  </div>
                </div>
                <div className="panel-body">
                  <HorizontalBarChart
                    data={data.campaign_allocations.slice(0, 10).map((c) => ({
                      label: c.brand,
                      sublabel: `${c.requests} reqs`,
                      value: c.allocated_usd,
                      secondary: c.unallocated_usd,
                    }))}
                    valueFormatter={formatUsd}
                    secondaryAccessor
                  />
                </div>
              </div>
            ),
          },
          {
            id: "activity",
            label: "Recent Activity",
            count: data.recent_activity.length,
            content: (
              <div className="panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title">Recent Decision Activity</h2>
                    <p className="panel-subtitle">Most recent scored requests ordered by reporting cutoff date (click a row to inspect)</p>
                  </div>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Case ID</th>
                        <th>Client / Brand</th>
                        <th>Cutoff (as_of)</th>
                        <th>Objective</th>
                        <th>Budget</th>
                        <th>Allocated</th>
                        <th>Unallocated</th>
                        <th>Evaluator</th>
                        <th>Rationale</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.recent_activity.map((item) => (
                        <tr
                          key={item.case_id}
                          className="clickable"
                          onClick={() => onSelectCase(item.case_id)}
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onSelectCase(item.case_id);
                            }
                          }}
                        >
                          <td className="case-id-subtle" style={{ color: "var(--accent-forest)", fontWeight: 600 }}>
                            {item.case_id}
                          </td>
                          <td className="client-name">{item.brand}</td>
                          <td className="mono">{formatDate(item.as_of)}</td>
                          <td>{formatObjective(item.objective)}</td>
                          <td className="num">{formatUsd(item.budget_usd)}</td>
                          <td className="num" style={{ fontWeight: 600 }}>{formatUsd(item.allocated_usd)}</td>
                          <td className="num">{formatUsd(item.unallocated_budget_usd)}</td>
                          <td>
                            <StatusBadge status={item.verdict} />
                          </td>
                          <td style={{ maxWidth: 340, color: "var(--ink-secondary)", fontSize: 12.5 }}>
                            {item.rationale}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
