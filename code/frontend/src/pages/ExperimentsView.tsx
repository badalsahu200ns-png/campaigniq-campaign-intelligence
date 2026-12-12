import { useEffect, useState } from "react";
import { CheckCircle2, FlaskConical, ShieldAlert } from "lucide-react";
import { apiClient } from "../api/client";
import type { CompletedComparison, ProposedExperiment } from "../types/api";
import { formatDate, formatNumber, formatPct, formatUsd, humanizeSnake } from "../utils/format";
import { EmptyState, ErrorState, LoadingState, PaginationBar, StatusBadge } from "../components/UiPrimitives";

export function ExperimentsView({ onSelectCase }: { onSelectCase: (caseId: string) => void }) {
  const [tab, setTab] = useState<"completed" | "proposed">("completed");
  const [completed, setCompleted] = useState<CompletedComparison[]>([]);
  const [proposed, setProposed] = useState<ProposedExperiment[]>([]);
  const [completedCount, setCompletedCount] = useState(0);
  const [proposedCount, setProposedCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [proposedTotalPages, setProposedTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    const ctrl = new AbortController();
    apiClient
      .getComparisons({ search: search || undefined, page, page_size: 12 }, ctrl.signal)
      .then((res) => {
        setCompleted(res.items);
        setCompletedCount(res.count);
        setTotalPages(res.total_pages);
        setProposed(res.proposed_items);
        setProposedCount(res.proposed_count);
        setProposedTotalPages(res.proposed_total_pages);
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  };

  useEffect(() => load(), [search, page]);

  return (
    <div className="stack-md">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 className="editorial-title" style={{ fontSize: 26 }}>
            Experiments &amp; A/B Comparisons
          </h1>
          <p className="panel-subtitle">
            Strict separation between settled historical A/B comparisons ({completedCount}) and proposed future test designs ({proposedCount}).
          </p>
        </div>

        <div className="tab-bar" role="tablist" aria-label="Experiment status tabs">
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={tab === "completed"}
            onClick={() => {
              setTab("completed");
              setPage(1);
            }}
          >
            Completed Tests ({completedCount})
          </button>
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={tab === "proposed"}
            onClick={() => {
              setTab("proposed");
              setPage(1);
            }}
          >
            Proposed Future Tests ({proposedCount})
          </button>
        </div>
      </div>

      <div className="panel">
        <div className="panel-body">
          <div className="toolbar">
            <input
              type="search"
              className="input input-search"
              placeholder="Search comparison_id, case_id, brand, element..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              aria-label="Search experiments"
            />
          </div>

          {loading ? (
            <LoadingState message="Loading experiment arms and feasibility checks..." />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : tab === "completed" ? (
            completed.length === 0 ? (
              <EmptyState title="No completed comparisons" description="Adjust search query." />
            ) : (
              <div className="stack-md">
                {completed.map((comp) => (
                  <div key={comp.comparison_id} className="panel" style={{ borderColor: "var(--border-strong)" }}>
                    <div className="panel-header">
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          {comp.brand && <span className="client-name">{comp.brand}</span>}
                          <span className="mono" style={{ fontWeight: 600, fontSize: 12.5, color: "var(--ink-secondary)" }}>{comp.comparison_id}</span>
                          <StatusBadge status="analyzed" />
                          {comp.case_id && (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: "1px 7px", fontSize: 11 }}
                              onClick={() => onSelectCase(comp.case_id!)}
                            >
                              {comp.case_id}
                            </button>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 2 }}>
                          Reported on {formatDate(comp.reported_on)} · {comp.decision_impact}
                        </div>
                      </div>
                      {comp.compliant_winner_arm && (
                        <span className="badge badge-confirmed">Compliant Lead: {comp.compliant_winner_arm}</span>
                      )}
                    </div>

                    <div className="panel-body stack-md" style={{ gap: 12 }}>
                      <div className="grid-2" style={{ fontSize: 12.5 }}>
                        <div style={{ padding: 10, backgroundColor: "var(--bg-subtle)", borderRadius: 4 }}>
                          <strong>Varied Element:</strong> {comp.changed_element || "Unavailable"}
                        </div>
                        <div style={{ padding: 10, backgroundColor: "var(--bg-subtle)", borderRadius: 4 }}>
                          <strong>Held Fixed:</strong> {comp.held_fixed || "Unavailable"}
                        </div>
                      </div>

                      <div className="grid-2">
                        {comp.arm_details.map((arm) => (
                          <div
                            key={arm.arm_id}
                            style={{
                              padding: 12,
                              borderRadius: 4,
                              border: arm.funded_in_case ? "1px solid var(--accent-forest)" : "1px solid var(--border-hairline)",
                              backgroundColor: arm.funded_in_case ? "var(--accent-forest-soft)" : "var(--bg-surface)",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                              <span className="mono" style={{ fontWeight: 700 }}>
                                {arm.arm_id} · {arm.ad_id} ({arm.delivery_id})
                              </span>
                              {arm.funded_in_case && <span className="badge badge-funded">Funded</span>}
                            </div>
                            <div style={{ fontSize: 12, color: "var(--ink-secondary)", marginBottom: 6 }}>
                              {arm.country} · {arm.region} · {arm.platform} / {arm.channel}
                            </div>
                            <div className="num" style={{ fontSize: 12.5, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                              <div>Spend: <strong>{formatUsd(arm.spend_usd)}</strong></div>
                              <div>Impr / Clicks: {formatNumber(arm.impressions)} / {formatNumber(arm.clicks)}</div>
                              <div>
                                Qualifying Outcomes: <strong>{arm.qualifying_outcomes ?? "—"}</strong>{" "}
                                <StatusBadge status={arm.outcome_status} />
                              </div>
                              <div>CPO: <strong>{formatUsd(arm.cost_per_outcome)}</strong></div>
                              <div style={{ gridColumn: "1 / -1" }}>
                                Secondary ({humanizeSnake(arm.secondary_metric)}):{" "}
                                {arm.secondary_rate_pct !== null ? (
                                  <>
                                    <strong>{formatPct(arm.secondary_rate_pct)}</strong> ({arm.secondary_numerator}/{arm.secondary_denominator}
                                    {arm.secondary_window_days ? `, ${arm.secondary_window_days}d` : ""})
                                  </>
                                ) : (
                                  <StatusBadge status={arm.secondary_status} />
                                )}{" "}
                                {arm.meets_limit === true && <CheckCircle2 size={13} style={{ color: "var(--accent-forest)", verticalAlign: "middle" }} />}
                                {arm.meets_limit === false && <ShieldAlert size={13} style={{ color: "var(--status-fail-ink)", verticalAlign: "middle" }} />}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : proposed.length === 0 ? (
            <EmptyState title="No proposed experiments" description="Adjust search query." />
          ) : (
            <div className="stack-md">
              <div className="notice-banner">
                <FlaskConical size={16} style={{ flexShrink: 0, color: "var(--status-pending-ink)" }} />
                <span>
                  Proposed tests below are forward-looking experiment plans derived from request specifications and unallocated budgets. They do not alter today&apos;s settled rollout allocations.
                </span>
              </div>
              {proposed.map((pt) => (
                <div key={pt.case_id} className="panel" style={{ borderColor: "var(--status-pending-border)" }}>
                  <div className="panel-header">
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span className="client-name">{pt.brand}</span>
                        <span className="case-id-subtle">{pt.case_id}</span>
                        <StatusBadge status="proposed" />
                      </div>
                      <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                        Cutoff {formatDate(pt.as_of)} · Decision Deadline {formatDate(pt.decision_deadline)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => onSelectCase(pt.case_id)}
                    >
                      Inspect Case
                    </button>
                  </div>
                  <div className="panel-body stack-md" style={{ gap: 10, fontSize: 12.5 }}>
                    <div><strong>Hypothesis:</strong> {pt.hypothesis}</div>
                    <div className="grid-3" style={{ gap: 10 }}>
                      <div style={{ padding: 10, background: "var(--bg-subtle)", borderRadius: 4 }}>
                        <div><strong>Test Arms:</strong></div>
                        <div>{pt.arms.join(" vs. ")}</div>
                        <div style={{ marginTop: 4 }}><strong>Variable Changed:</strong> {pt.varied.join(", ")}</div>
                      </div>
                      <div style={{ padding: 10, background: "var(--bg-subtle)", borderRadius: 4 }}>
                        <div><strong>Held Constant:</strong> {pt.held_fixed.join(", ")}</div>
                        <div style={{ marginTop: 4 }}><strong>Primary Success:</strong> {pt.primary_success_metric}</div>
                        <div><strong>Secondary Protection:</strong> {pt.secondary_protection_metric}</div>
                      </div>
                      <div style={{ padding: 10, background: "var(--bg-subtle)", borderRadius: 4 }}>
                        <div>
                          <strong>Est. Cost:</strong> {pt.estimated_cost_usd !== null ? formatUsd(pt.estimated_cost_usd) : "Not specified"}
                        </div>
                        <div><strong>Unallocated Budget:</strong> {formatUsd(pt.available_for_test_usd)}</div>
                        <div style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <StatusBadge status={pt.budget_feasibility} />
                          <StatusBadge status={pt.deadline_feasibility} />
                        </div>
                      </div>
                    </div>
                    <div style={{ padding: 8, borderLeft: "3px solid var(--accent-forest)", background: "var(--bg-canvas)" }}>
                      <strong>Decision Rule:</strong> {pt.decision_rule}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {!loading && !error && (
          <PaginationBar
            page={page}
            totalPages={tab === "completed" ? totalPages : proposedTotalPages}
            total={tab === "completed" ? completedCount : proposedCount}
            onPageChange={setPage}
          />
        )}
      </div>
    </div>
  );
}
