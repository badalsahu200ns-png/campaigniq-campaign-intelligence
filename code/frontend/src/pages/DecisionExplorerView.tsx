import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { apiClient } from "../api/client";
import type { CaseDetail, CaseSummary } from "../types/api";
import { formatDate, formatNumber, formatObjective, formatPct, formatUsd, humanizeSnake } from "../utils/format";
import { EmptyState, ErrorState, KpiCard, LoadingState, PaginationBar, SideTabPanel, StatusBadge } from "../components/UiPrimitives";

export function DecisionExplorerView({
  initialCaseId,
  onCaseSelected,
}: {
  initialCaseId?: string | null;
  onCaseSelected?: (caseId: string) => void;
}) {
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [objective, setObjective] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(initialCaseId || "case_36");
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("summary");

  useEffect(() => {
    if (initialCaseId) setSelectedId(initialCaseId);
  }, [initialCaseId]);

  const loadList = () => {
    setListLoading(true);
    setListError(null);
    const ctrl = new AbortController();
    apiClient
      .getCases({ search, objective, status: statusFilter, page, page_size: 25 }, ctrl.signal)
      .then((res) => {
        setCases(res.items);
        setTotal(res.total);
        setTotalPages(res.total_pages);
        if (!selectedId && res.items.length > 0) {
          setSelectedId(res.items[0].case_id);
        }
      })
      .catch((e) => {
        if (e.name !== "AbortError") setListError(e.message);
      })
      .finally(() => setListLoading(false));
    return () => ctrl.abort();
  };

  useEffect(() => loadList(), [search, objective, statusFilter, page]);

  useEffect(() => {
    if (!selectedId) return;
    setDetailLoading(true);
    setDetailError(null);
    const ctrl = new AbortController();
    apiClient
      .getCaseDetail(selectedId, ctrl.signal)
      .then(setDetail)
      .catch((e) => {
        if (e.name !== "AbortError") setDetailError(e.message);
      })
      .finally(() => setDetailLoading(false));
    return () => ctrl.abort();
  }, [selectedId]);

  const selectCase = (cid: string) => {
    setSelectedId(cid);
    onCaseSelected?.(cid);
  };

  return (
    <div className="stack-md">
      <div>
        <h1 className="editorial-title" style={{ fontSize: 26 }}>
          Campaign Decision Explorer
        </h1>
        <p className="panel-subtitle">
          Inspect every scored request, cutoff rule, primary KPI calculation, secondary constraint verification, candidate rejection reason, and supporting source records.
        </p>
      </div>

      <div className="explorer-layout">
        {/* Left Master Case Selector */}
        <div className="panel" style={{ overflow: "hidden" }}>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Scored Requests ({total})</h2>
              <p className="panel-subtitle">Select a case_id to audit</p>
            </div>
          </div>
          <div style={{ padding: 12, borderBottom: "1px solid var(--border-hairline)", display: "flex", flexDirection: "column", gap: 8 }}>
            <input
              type="search"
              className="input"
              placeholder="Search case_id, brand, event..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              aria-label="Search scored cases"
            />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <select
                className="select"
                value={objective}
                onChange={(e) => {
                  setObjective(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by objective"
              >
                <option value="">All Objectives</option>
                <option value="cost_per_outcome">Cost / Outcome</option>
                <option value="net_value">Net Value</option>
                <option value="max_confirmed_outcomes">Max Outcomes</option>
              </select>
              <select
                className="select"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filter by allocation status"
              >
                <option value="">All Statuses</option>
                <option value="funded">Funded</option>
                <option value="unallocated">Held / $0 Allocated</option>
                <option value="pending_evidence">Pending Secondary</option>
                <option value="has_comparison">Has A/B Test</option>
                <option value="test_proposed">Requests Test</option>
              </select>
            </div>
          </div>

          {listLoading ? (
            <div style={{ padding: 16 }}>
              <LoadingState message="Loading cases..." />
            </div>
          ) : listError ? (
            <div style={{ padding: 16 }}>
              <ErrorState message={listError} onRetry={loadList} />
            </div>
          ) : cases.length === 0 ? (
            <div style={{ padding: 16 }}>
              <EmptyState title="No cases match" description="Adjust filters to view scored requests." />
            </div>
          ) : (
            <>
              <div style={{ maxHeight: 680, overflowY: "auto" }}>
                {cases.map((c) => (
                  <button
                    key={c.case_id}
                    type="button"
                    className={`case-list-item ${selectedId === c.case_id ? "active" : ""}`}
                    onClick={() => selectCase(c.case_id)}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3, gap: 6 }}>
                      <span style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0 }}>
                        <span className="client-name">{c.brand}</span>
                        <span className="case-id-subtle">{c.case_id}</span>
                      </span>
                      <StatusBadge status={c.allocation_count > 0 ? "funded" : "unavailable"} />
                    </div>
                    <div style={{ fontSize: 12, color: "var(--ink-secondary)", display: "flex", justifyContent: "space-between" }}>
                      <span>{formatObjective(c.objective)}</span>
                      <span className="num">
                        {formatUsd(c.allocated_usd)} / {formatUsd(c.budget_usd)}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--ink-muted)", marginTop: 2 }}>
                      Cutoff {formatDate(c.as_of)} · {c.allocation_count} placement(s)
                    </div>
                  </button>
                ))}
              </div>
              <PaginationBar page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
            </>
          )}
        </div>

        {/* Right Detail Workspace */}
        <div className="stack-md">
          {detailLoading ? (
            <LoadingState message={`Loading decision workspace for ${selectedId}...`} />
          ) : detailError ? (
            <ErrorState message={detailError} />
          ) : !detail ? (
            <EmptyState title="Select a Case" description="Choose any scored request on the left to inspect its full audit trail." />
          ) : (
            <>
              {/* Case Header & Key Metrics */}
              <div className="panel">
                <div className="panel-header">
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <h2 className="client-name client-name-lg" style={{ margin: 0 }}>
                        {detail.brand}
                      </h2>
                      <span className="case-id-subtle" style={{ fontSize: 12.5 }}>{detail.case_id}</span>
                      <StatusBadge status={detail.evaluator_verdict?.verdict} />
                    </div>
                    <p className="panel-subtitle">
                      <span className="mono">{detail.campaign_id}</span> · {detail.campaign_name}
                    </p>
                  </div>
                  <div className="mono" style={{ fontSize: 12, color: "var(--ink-secondary)", textAlign: "right" }}>
                    <div>Cutoff (as_of): <strong>{formatDate(detail.as_of)}</strong></div>
                    <div>Decision Deadline: <strong>{formatDate(detail.decision_deadline)}</strong></div>
                  </div>
                </div>

                <div className="panel-body">
                  <div className="kpi-grid" style={{ marginBottom: 0 }}>
                    <KpiCard label="Request Budget" value={formatUsd(detail.budget_usd)} />
                    <KpiCard
                      label="Allocated Spend"
                      value={formatUsd(detail.allocated_usd)}
                      sub={`${detail.allocations.length} funded placement(s)`}
                    />
                    <KpiCard
                      label="Unallocated Budget"
                      value={formatUsd(detail.unallocated_budget_usd)}
                      sub="Preserved when records are incomplete"
                    />
                    <KpiCard
                      label="Secondary Limit"
                      value={`${detail.secondary_operator} ${detail.secondary_limit_pct ?? "—"}%`}
                      sub={humanizeSnake(detail.secondary_metric)}
                    />
                  </div>
                </div>
              </div>

              <SideTabPanel
                layout="top"
                activeId={activeTab}
                onChange={setActiveTab}
                ariaLabel="Decision case sections"
                tabs={[
                  {
                    id: "summary",
                    label: "Summary & Rationale",
                    content: (
                      <div className="panel">
                        <div className="panel-body stack-md">
                          <div className="grid-2">
                            <div style={{ padding: 14, backgroundColor: "var(--bg-subtle)", borderRadius: 4, border: "1px solid var(--border-hairline)" }}>
                              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-muted)", marginBottom: 6 }}>
                                Original Marketing Request
                              </div>
                              <p style={{ margin: 0, fontSize: 13, color: "var(--ink-primary)" }}>{detail.question}</p>
                              <div style={{ marginTop: 10, fontSize: 12, color: "var(--ink-secondary)" }}>
                                <strong>Primary Objective:</strong> {formatObjective(detail.objective)} · Qualifying Event:{" "}
                                <span className="mono">{detail.success_event}</span>
                              </div>
                            </div>

                            <div style={{ padding: 14, backgroundColor: "var(--bg-subtle)", borderRadius: 4, border: "1px solid var(--border-hairline)" }}>
                              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-muted)", marginBottom: 6 }}>
                                Campaign Brief &amp; Rationale
                              </div>
                              {detail.brief_parsed && (
                                <p style={{ margin: "0 0 8px", fontSize: 12.5, color: "var(--ink-secondary)" }}>
                                  {detail.brief_parsed.about}
                                </p>
                              )}
                              <div style={{ padding: 10, backgroundColor: "var(--bg-surface)", border: "1px solid var(--border-hairline)", borderRadius: 4, fontSize: 12.5 }}>
                                <strong>Decision Rationale:</strong> {detail.rationale}
                              </div>
                            </div>
                          </div>

                          <div className="notice-banner">
                            <Info size={16} style={{ flexShrink: 0, marginTop: 1, color: "var(--accent-forest)" }} />
                            <div>
                              <strong>Qualifying Outcome Discipline:</strong> Clicks and CTR are shown only for delivery context.
                              Funding eligibility requires confirmed qualifying <span className="mono">{detail.success_event}</span> outcomes and verified{" "}
                              <span className="mono">{detail.secondary_metric}</span> compliance ({detail.secondary_operator} {detail.secondary_limit_pct}%) settled on or before{" "}
                              <span className="mono">{detail.as_of}</span>.
                            </div>
                          </div>
                        </div>
                      </div>
                    ),
                  },
                  {
                    id: "allocations",
                    label: "Allocations",
                    count: detail.allocations.length,
                    content: (
                      <div className="panel">
                        <div className="panel-header">
                          <div>
                            <h3 className="panel-title">Recommended Allocations ({detail.allocations.length})</h3>
                            <p className="panel-subtitle">Funded advertisements, placements, markets, and cap-constrained USD amounts</p>
                          </div>
                        </div>
                        {detail.allocations.length === 0 ? (
                          <div className="panel-body">
                            <EmptyState
                              title="No Budget Committed ($0 Allocated)"
                              description={`All ${formatUsd(detail.budget_usd)} remains unallocated because no eligible placement satisfied both the primary objective and confirmed secondary constraint at cutoff ${detail.as_of}.`}
                            />
                          </div>
                        ) : (
                          <div className="table-wrap">
                            <table className="data-table">
                              <thead>
                                <tr>
                                  <th>Ad Variant</th>
                                  <th>Market &amp; Placement</th>
                                  <th>Allocation</th>
                                  <th>Scope / Ad Caps</th>
                                  <th>Primary KPI</th>
                                  <th>Secondary Check</th>
                                  <th>Creative CTA</th>
                                </tr>
                              </thead>
                              <tbody>
                                {detail.allocations.map((a) => (
                                  <tr key={`${a.ad_variant_id}-${a.scope.scope_id}`}>
                                    <td>
                                      <div className="mono" style={{ fontWeight: 700, color: "var(--accent-forest)" }}>{a.ad_variant_id}</div>
                                      <div style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>{a.scope.scope_id}</div>
                                    </td>
                                    <td>
                                      <div style={{ fontWeight: 500 }}>{a.country} · {a.region}</div>
                                      <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>{a.platform} / {a.channel}</div>
                                    </td>
                                    <td className="num" style={{ fontWeight: 700, fontSize: 14, color: "var(--accent-forest)" }}>
                                      {formatUsd(a.allocation_usd)}
                                    </td>
                                    <td className="num" style={{ fontSize: 12 }}>
                                      <div>Scope Cap: {a.scope_cap_usd !== null ? formatUsd(a.scope_cap_usd) : "None"}</div>
                                      <div>Ad Limit: {a.ad_limit_usd !== null ? formatUsd(a.ad_limit_usd) : "None"}</div>
                                    </td>
                                    <td className="num" style={{ fontSize: 12 }}>
                                      <div>{a.qualifying_outcomes ?? "—"} outcomes</div>
                                      <div>CPO: {a.cpo !== null ? formatUsd(a.cpo) : "Unavailable"}</div>
                                    </td>
                                    <td className="num" style={{ fontSize: 12 }}>
                                      <div>{a.sec_rate !== null ? formatPct(a.sec_rate) : "—"}</div>
                                      <StatusBadge status="confirmed" />
                                    </td>
                                    <td style={{ fontSize: 12, maxWidth: 180 }}>
                                      <strong>{a.cta || "—"}</strong>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ),
                  },
                  {
                    id: "candidates",
                    label: "Candidate Audit",
                    count: detail.candidate_evaluations.length,
                    content: (
                      <div className="panel">
                        <div className="panel-header">
                          <div>
                            <h3 className="panel-title">Candidate Evaluation Matrix — Funded vs. Rejected ({detail.candidate_evaluations.length})</h3>
                            <p className="panel-subtitle">
                              Full primary KPI math and secondary constraint verification across every scope (eligible and ineligible)
                            </p>
                          </div>
                        </div>
                        <div className="table-wrap">
                          <table className="data-table">
                            <thead>
                              <tr>
                                <th>Ad &amp; Scope</th>
                                <th>Market / Placement</th>
                                <th>Delivery (Spend · Clicks)</th>
                                <th>Primary KPI Calculation</th>
                                <th>Secondary Constraint Check</th>
                                <th>Verdict &amp; Rationale</th>
                              </tr>
                            </thead>
                            <tbody>
                              {detail.candidate_evaluations.map((c) => (
                                <tr key={`${c.ad_id}-${c.scope_id}`}>
                                  <td>
                                    <div className="mono" style={{ fontWeight: 600 }}>{c.ad_id}</div>
                                    <div className="mono" style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>{c.scope_id}</div>
                                    <div style={{ marginTop: 4 }}>
                                      {c.eligible ? (
                                        <span className="badge badge-confirmed">Eligible</span>
                                      ) : (
                                        <span className="badge badge-fail">Ineligible</span>
                                      )}
                                    </div>
                                  </td>
                                  <td style={{ fontSize: 12 }}>
                                    <div style={{ fontWeight: 500 }}>{c.country} · {c.region}</div>
                                    <div style={{ color: "var(--ink-muted)" }}>{c.platform} / {c.channel}</div>
                                    <div style={{ color: "var(--ink-muted)" }}>{c.device} · {c.os} · {c.language}</div>
                                  </td>
                                  <td className="num" style={{ fontSize: 12 }}>
                                    <div>Spend: {formatUsd(c.spend_usd)}</div>
                                    <div>Impr: {formatNumber(c.impressions)}</div>
                                    <div style={{ color: "var(--ink-muted)" }}>Clicks: {formatNumber(c.clicks)} (non-qualifying)</div>
                                  </td>
                                  <td className="num" style={{ fontSize: 12 }}>
                                    <div>
                                      Outcomes: <strong>{c.qualifying_outcomes}</strong> <StatusBadge status={c.outcome_status} />
                                    </div>
                                    {c.cpo !== null && (
                                      <div>
                                        CPO: {formatUsd(c.spend_usd)} / {c.qualifying_outcomes} = <strong>{formatUsd(c.cpo)}</strong>
                                      </div>
                                    )}
                                    {c.net_per_dollar !== null && (
                                      <div>Net/USD: <strong>{c.net_per_dollar.toFixed(2)}</strong></div>
                                    )}
                                  </td>
                                  <td className="num" style={{ fontSize: 12 }}>
                                    <div style={{ marginBottom: 3 }}>
                                      <StatusBadge status={c.sec_status} />
                                    </div>
                                    {c.sec_rate !== null ? (
                                      <div>
                                        {c.sec_numerator}/{c.sec_denominator} = <strong>{formatPct(c.sec_rate)}</strong>{" "}
                                        ({detail.secondary_operator} {detail.secondary_limit_pct}%)
                                        {c.meets_limit === true ? (
                                          <CheckCircle2 size={13} style={{ color: "var(--accent-forest)", marginLeft: 4, verticalAlign: "middle" }} />
                                        ) : (
                                          <ShieldAlert size={13} style={{ color: "var(--status-fail-ink)", marginLeft: 4, verticalAlign: "middle" }} />
                                        )}
                                      </div>
                                    ) : (
                                      <span style={{ color: "var(--ink-muted)" }}>Rate {c.sec_status}</span>
                                    )}
                                    {c.sec_window_days.length > 0 && (
                                      <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>Window: {c.sec_window_days.join(", ")}d</div>
                                    )}
                                  </td>
                                  <td style={{ maxWidth: 280, fontSize: 12 }}>
                                    <div style={{ marginBottom: 4 }}>
                                      <StatusBadge status={c.decision_status} />
                                    </div>
                                    <div style={{ color: "var(--ink-secondary)" }}>{c.decision_reason}</div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ),
                  },
                  {
                    id: "evidence",
                    label: "Tests & Records",
                    count: detail.evidence_refs.length + detail.linked_ab_tests.length,
                    content: (
                      <div className="grid-2">
                        <div className="panel">
                          <div className="panel-header">
                            <div>
                              <h3 className="panel-title">Completed Comparisons &amp; Proposed Experiments</h3>
                              <p className="panel-subtitle">Linked A/B tests settled by cutoff and follow-up test proposals</p>
                            </div>
                          </div>
                          <div className="panel-body stack-md">
                            {detail.linked_ab_tests.length === 0 && !detail.proposed_test ? (
                              <EmptyState
                                title="No Linked Comparisons"
                                description="No completed A/B comparisons in ab_tests.sqlite or follow-up test requests apply to this case."
                              />
                            ) : (
                              <>
                                {detail.linked_ab_tests.map((comp) => (
                                  <div key={comp.comparison_id} style={{ padding: 12, border: "1px solid var(--border-hairline)", borderRadius: 4 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                                      <span className="mono" style={{ fontWeight: 700 }}>{comp.comparison_id}</span>
                                      <StatusBadge status="analyzed" />
                                    </div>
                                    <p style={{ margin: "0 0 8px", fontSize: 12.5 }}>{comp.changed_element}</p>
                                    <div style={{ fontSize: 12, color: "var(--ink-muted)", marginBottom: 8 }}>
                                      <strong>Held fixed:</strong> {comp.held_fixed}
                                    </div>
                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                                      {comp.arm_details.map((arm) => (
                                        <div key={arm.arm_id} style={{ padding: 8, background: "var(--bg-subtle)", borderRadius: 4, fontSize: 12 }}>
                                          <div className="mono" style={{ fontWeight: 600 }}>
                                            {arm.arm_id} ({arm.ad_id})
                                          </div>
                                          <div>Spend: {formatUsd(arm.spend_usd)} · Outcomes: {arm.qualifying_outcomes ?? "Pending"}</div>
                                          <div>CPO: {arm.cost_per_outcome !== null ? formatUsd(arm.cost_per_outcome) : "Unavailable"}</div>
                                          <div>
                                            Secondary: {arm.secondary_rate_pct !== null ? formatPct(arm.secondary_rate_pct) : arm.secondary_status}{" "}
                                            {arm.meets_limit === true ? "✓" : arm.meets_limit === false ? "✗" : ""}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                                {detail.proposed_test && (
                                  <div style={{ padding: 12, border: "1px solid var(--status-pending-border)", backgroundColor: "var(--status-pending-bg)", borderRadius: 4 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                                      <span style={{ fontWeight: 700, fontSize: 13 }}>Proposed Follow-Up Test</span>
                                      <StatusBadge status="proposed" />
                                    </div>
                                    <div style={{ fontSize: 12.5, marginBottom: 6 }}>{detail.proposed_test.hypothesis}</div>
                                    <div style={{ fontSize: 12, color: "var(--ink-secondary)" }}>
                                      <div><strong>Decision rule:</strong> {detail.proposed_test.decision_rule}</div>
                                      <div>
                                        <strong>Budget feasibility:</strong> Available unallocated {formatUsd(detail.proposed_test.available_for_test_usd)} ·{" "}
                                        {detail.proposed_test.estimated_cost_usd !== null
                                          ? `Est. cost ${formatUsd(detail.proposed_test.estimated_cost_usd)}`
                                          : "Test cost not specified in request"}{" "}
                                        (<StatusBadge status={detail.proposed_test.budget_feasibility} />)
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>

                        <div className="panel">
                          <div className="panel-header">
                            <div>
                              <h3 className="panel-title">Source Records &amp; Creative Insights</h3>
                              <p className="panel-subtitle">Source citations from output.csv and linked video segment telemetry</p>
                            </div>
                          </div>
                          <div className="panel-body stack-md">
                            <div>
                              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-muted)", marginBottom: 6, textTransform: "uppercase" }}>
                                Submitted Source Citations ({detail.evidence_refs.length})
                              </div>
                              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5 }}>
                                {detail.evidence_refs.map((ref, idx) => (
                                  <li key={`${ref.source_id}-${idx}`} style={{ marginBottom: 4 }}>
                                    <span className="mono" style={{ fontWeight: 600 }}>{ref.source_id}</span>: {ref.detail}
                                  </li>
                                ))}
                              </ul>
                            </div>

                            {detail.creative_recommendations.length > 0 && (
                              <div>
                                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-muted)", marginBottom: 6, textTransform: "uppercase" }}>
                                  Creative Recommendations
                                </div>
                                {detail.creative_recommendations.map((cr, idx) => (
                                  <div key={idx} style={{ padding: 8, background: "var(--bg-subtle)", borderRadius: 4, fontSize: 12.5, marginBottom: 6 }}>
                                    <strong>{cr.ad_variant_id || "New Creative"}</strong> ({cr.element}): {cr.proposed_change}
                                    {cr.reference && <span className="mono"> [{cr.reference}]</span>}
                                  </div>
                                ))}
                              </div>
                            )}

                            {detail.video_insights.length > 0 && (
                              <div>
                                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-muted)", marginBottom: 6, textTransform: "uppercase" }}>
                                  Video Segment Telemetry
                                </div>
                                {detail.video_insights.slice(0, 2).map((vi) => (
                                  <div key={vi.delivery_id} style={{ marginBottom: 8 }}>
                                    <div className="mono" style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 4 }}>
                                      {vi.delivery_id} · {vi.ad_id} ({vi.scope_id})
                                    </div>
                                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                      {vi.segments.map((seg) => (
                                        <div key={seg.segment_report_id} style={{ padding: "4px 8px", border: "1px solid var(--border-hairline)", borderRadius: 4, fontSize: 11.5 }}>
                                          <span className="mono">{seg.window}</span>: {seg.retention_pct ?? "—"}% retained · {seg.cta_clicks} CTA clicks
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {detail.allocations.length === 0 && (
                              <div className="notice-banner">
                                <AlertTriangle size={15} style={{ flexShrink: 0, color: "var(--status-pending-ink)" }} />
                                <span>No placements passed all constraints at cutoff {detail.as_of}.</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ),
                  },
                ]}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
