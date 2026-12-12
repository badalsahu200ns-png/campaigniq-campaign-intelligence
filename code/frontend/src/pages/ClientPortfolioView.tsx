import { useEffect, useState } from "react";
import { ArrowUpDown, ExternalLink, X } from "lucide-react";
import { apiClient } from "../api/client";
import type { CampaignDetail, CampaignItem } from "../types/api";
import { formatDate, formatNumber, formatObjective, formatUsd, humanizeSnake } from "../utils/format";
import { EmptyState, ErrorState, LoadingState, PaginationBar, StatusBadge } from "../components/UiPrimitives";

export function ClientPortfolioView({
  onSelectCase,
}: {
  onSelectCase: (caseId: string) => void;
}) {
  const [items, setItems] = useState<CampaignItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [objective, setObjective] = useState("");
  const [sortBy, setSortBy] = useState("campaign_id");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadList = () => {
    setLoading(true);
    setError(null);
    const ctrl = new AbortController();
    apiClient
      .getCampaigns({ search, objective, sort_by: sortBy, sort_dir: sortDir, page, page_size: 30 }, ctrl.signal)
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
        setTotalPages(res.total_pages);
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  };

  useEffect(() => loadList(), [search, objective, sortBy, sortDir, page]);

  useEffect(() => {
    if (!selectedCampaignId) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    const ctrl = new AbortController();
    apiClient
      .getCampaignDetail(selectedCampaignId, ctrl.signal)
      .then(setDetail)
      .catch(() => setDetail(null))
      .finally(() => setDetailLoading(false));
    return () => ctrl.abort();
  }, [selectedCampaignId]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
    setPage(1);
  };

  return (
    <div className="stack-md">
      <div>
        <h1 className="editorial-title" style={{ fontSize: 26 }}>
          Client Portfolio
        </h1>
        <p className="panel-subtitle">
          All {total} client campaigns with contractual KPIs, secondary limits, brief budgets, and latest reporting dates. Click any row to open the campaign workspace.
        </p>
      </div>

      <div className="panel">
        <div className="panel-body">
          <div className="toolbar">
            <input
              type="search"
              className="input input-search"
              placeholder="Search brand, campaign ID, KPI..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              aria-label="Search client campaigns"
            />
            <select
              className="select"
              value={objective}
              onChange={(e) => {
                setObjective(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by business objective"
            >
              <option value="">All Business Objectives</option>
              <option value="cost_per_outcome">Minimize Cost per Outcome</option>
              <option value="net_value">Maximize Net Value</option>
              <option value="max_confirmed_outcomes">Maximize Confirmed Outcomes</option>
            </select>
            <select
              className="select"
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [sb, sd] = e.target.value.split(":");
                setSortBy(sb);
                setSortDir(sd as "asc" | "desc");
                setPage(1);
              }}
              aria-label="Sort campaigns"
            >
              <option value="campaign_id:asc">Sort: Campaign ID (A–Z)</option>
              <option value="brand:asc">Sort: Brand (A–Z)</option>
              <option value="budget:desc">Sort: Brief Budget (High–Low)</option>
              <option value="allocated:desc">Sort: Allocated Spend (High–Low)</option>
              <option value="requests:desc">Sort: Requests Count (High–Low)</option>
              <option value="latest_date:desc">Sort: Latest Reporting Date</option>
            </select>
          </div>

          {loading ? (
            <LoadingState message="Loading client portfolio..." />
          ) : error ? (
            <ErrorState message={error} onRetry={loadList} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No matching campaigns"
              description="Try clearing the search query or business objective filter."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>
                      <button type="button" className="btn" style={{ padding: "2px 6px", fontSize: 11 }} onClick={() => toggleSort("brand")}>
                        Client / Campaign <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th>Business Objective</th>
                    <th>Primary KPI</th>
                    <th>Secondary KPI &amp; Limit</th>
                    <th>
                      <button type="button" className="btn" style={{ padding: "2px 6px", fontSize: 11 }} onClick={() => toggleSort("budget")}>
                        Brief Budget <ArrowUpDown size={11} />
                      </button>
                    </th>
                    <th>Deadline</th>
                    <th>Requests</th>
                    <th>Latest Reporting</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((c) => (
                    <tr
                      key={c.campaign_id}
                      className="clickable"
                      onClick={() => setSelectedCampaignId(c.campaign_id)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedCampaignId(c.campaign_id);
                        }
                      }}
                    >
                      <td>
                        <div className="client-name">{c.brand}</div>
                        <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginTop: 2 }}>
                          <span className="mono">{c.campaign_id}</span> · {c.subtitle || c.name}
                        </div>
                      </td>
                      <td>{formatObjective(c.business_objective)}</td>
                      <td style={{ maxWidth: 230, fontSize: 12.5 }}>{c.primary_kpi}</td>
                      <td>
                        <div style={{ fontSize: 12.5 }}>{humanizeSnake(c.secondary_kpi)}</div>
                        {c.secondary_limit && (
                          <span className="mono" style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                            Limit: {c.secondary_limit}
                          </span>
                        )}
                      </td>
                      <td className="num">
                        {c.campaign_budget_usd !== null ? formatUsd(c.campaign_budget_usd) : "Unavailable"}
                      </td>
                      <td style={{ maxWidth: 190, fontSize: 12, color: "var(--ink-secondary)" }}>
                        {c.deadline || "Unavailable"}
                      </td>
                      <td className="num">{formatNumber(c.associated_requests)}</td>
                      <td className="mono">{formatDate(c.latest_reporting_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {!loading && !error && total > 0 && (
          <PaginationBar page={page} totalPages={totalPages} total={total} onPageChange={setPage} />
        )}
      </div>

      {selectedCampaignId && (
        <div
          className="drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Campaign Workspace"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedCampaignId(null);
          }}
        >
          <div className="drawer-panel">
            <div className="panel-header" style={{ position: "sticky", top: 0, background: "var(--bg-surface)", zIndex: 10 }}>
              <div>
                <h2 className="panel-title">{detail?.name || selectedCampaignId}</h2>
                <p className="panel-subtitle">
                  <span className="mono">{selectedCampaignId}</span> · Detailed Campaign Workspace
                </p>
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => setSelectedCampaignId(null)}
                aria-label="Close campaign workspace"
              >
                <X size={15} /> Close
              </button>
            </div>

            <div className="panel-body stack-md">
              {detailLoading || !detail ? (
                <LoadingState message="Loading campaign workspace..." />
              ) : (
                <>
                  {detail.brief_parsed && (
                    <div className="panel" style={{ backgroundColor: "var(--bg-subtle)" }}>
                      <div className="panel-body stack-md" style={{ gap: 10 }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>Campaign Brief</div>
                        <p style={{ margin: 0, fontSize: 13, color: "var(--ink-secondary)" }}>
                          {detail.brief_parsed.about}
                        </p>
                        <div className="grid-2" style={{ gap: 10, fontSize: 12.5 }}>
                          <div>
                            <strong>Primary Metric:</strong> {detail.brief_parsed.primary_metric_desc || "Unavailable"}
                          </div>
                          <div>
                            <strong>Qualifying Outcome:</strong> {detail.brief_parsed.qualifying_outcome_desc || "Unavailable"}
                          </div>
                          <div>
                            <strong>Total Budget:</strong> {detail.brief_parsed.total_budget_text || "Unavailable"}
                          </div>
                          <div>
                            <strong>Testing Allowance:</strong> {detail.brief_parsed.testing_allowance_text || "Unavailable"}
                          </div>
                          <div>
                            <strong>Decision Deadline:</strong> {detail.brief_parsed.decision_deadline_text || "Unavailable"}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <h3 className="panel-title" style={{ marginBottom: 8 }}>
                      Creative Variants ({detail.ads.length})
                    </h3>
                    <div className="grid-2">
                      {detail.ads.map((ad) => (
                        <div key={ad.ad_id} className="panel" style={{ padding: 12 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                            <span className="mono" style={{ fontWeight: 600 }}>{ad.ad_id}</span>
                            <span className="badge badge-neutral">{ad.ad_source || "campaign"}</span>
                          </div>
                          {ad.media_exists && ad.media_url ? (
                            <div className="media-frame" style={{ marginBottom: 8 }}>
                              {ad.media_type === "video" ? (
                                <video src={ad.media_url} controls preload="metadata" />
                              ) : (
                                <img src={ad.media_url} alt={`${ad.ad_id} creative`} loading="lazy" />
                              )}
                            </div>
                          ) : (
                            <div className="notice-banner" style={{ marginBottom: 8 }}>
                              {ad.media_path ? `Media asset unavailable (${ad.media_path})` : "Text-only creative variant"}
                            </div>
                          )}
                          <div style={{ fontSize: 12.5, color: "var(--ink-secondary)", marginBottom: 6 }}>
                            {ad.ad_copy}
                          </div>
                          <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--accent-forest)" }}>
                            CTA: {ad.cta || "None"}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="panel-title" style={{ marginBottom: 8 }}>
                      Associated Scored Requests ({detail.cases.length})
                    </h3>
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Case ID</th>
                            <th>Cutoff</th>
                            <th>Objective</th>
                            <th>Budget</th>
                            <th>Allocated</th>
                            <th>Unallocated</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.cases.map((cs) => (
                            <tr key={cs.case_id}>
                              <td className="mono" style={{ fontWeight: 600 }}>{cs.case_id}</td>
                              <td className="mono">{formatDate(cs.as_of)}</td>
                              <td>{formatObjective(cs.objective)}</td>
                              <td className="num">{formatUsd(cs.budget_usd)}</td>
                              <td className="num">{formatUsd(cs.allocated_usd)}</td>
                              <td className="num">{formatUsd(cs.unallocated_budget_usd)}</td>
                              <td>
                                <button
                                  type="button"
                                  className="btn"
                                  style={{ padding: "4px 8px", fontSize: 12 }}
                                  onClick={() => {
                                    setSelectedCampaignId(null);
                                    onSelectCase(cs.case_id);
                                  }}
                                >
                                  Inspect <ExternalLink size={12} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {detail.comparisons.length > 0 && (
                    <div>
                      <h3 className="panel-title" style={{ marginBottom: 8 }}>
                        Completed A/B Comparisons ({detail.comparisons.length})
                      </h3>
                      {detail.comparisons.map((comp) => (
                        <div key={comp.comparison_id} className="panel" style={{ padding: 12, marginBottom: 8 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                            <span className="mono" style={{ fontWeight: 600 }}>{comp.comparison_id}</span>
                            <StatusBadge status={comp.status} />
                          </div>
                          <div style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>{comp.changed_element}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
