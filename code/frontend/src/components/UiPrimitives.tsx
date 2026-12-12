import React, { useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, HelpCircle, Inbox, Loader2 } from "lucide-react";

export function StatusBadge({ status }: { status: string | null | undefined }) {
  const norm = (status || "unavailable").toLowerCase();
  let cls = "badge badge-unavailable";
  let label = "Unavailable";

  if (norm === "confirmed" || norm === "pass" || norm === "funded" || norm === "analyzed" || norm === "feasible") {
    cls = "badge badge-confirmed";
    label =
      norm === "pass"
        ? "Pass"
        : norm === "funded"
        ? "Funded"
        : norm === "analyzed"
        ? "Completed"
        : norm === "feasible"
        ? "Feasible"
        : "Confirmed";
  } else if (norm === "pending" || norm === "partial_window" || norm === "projected" || norm === "proposed" || norm === "tight_window") {
    cls = "badge badge-pending";
    label =
      norm === "partial_window"
        ? "Partial Window"
        : norm === "projected"
        ? "Projected"
        : norm === "proposed"
        ? "Proposed"
        : norm === "tight_window"
        ? "Tight Window"
        : "Pending";
  } else if (norm === "fail" || norm === "rejected" || norm === "insufficient_budget" || norm === "insufficient_time" || norm.startsWith("rejected_")) {
    cls = "badge badge-fail";
    if (norm === "fail") label = "Fail";
    else if (norm === "insufficient_budget") label = "Over Budget";
    else if (norm === "insufficient_time") label = "Window Too Short";
    else label = norm.replace(/^rejected_/, "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  } else if (norm === "not_funded_budget_or_cap") {
    cls = "badge badge-neutral";
    label = "Cap / Budget Exhausted";
  } else if (norm === "cost_not_specified") {
    cls = "badge badge-unavailable";
    label = "Cost Not Specified";
  }

  return <span className={cls}>{label}</span>;
}

export function MetricTooltip({ label, definition }: { label: string; definition: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className="tooltip-wrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      tabIndex={0}
      aria-label={`${label}: ${definition}`}
    >
      <HelpCircle size={13} aria-hidden="true" />
      {open && (
        <span role="tooltip" className="tooltip-box">
          <strong>{label}:</strong> {definition}
        </span>
      )}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  tooltip,
}: {
  label: string;
  value: string | number;
  sub?: string;
  tooltip?: string;
}) {
  return (
    <div className="kpi-card">
      <div className="kpi-label">
        <span>{label}</span>
        {tooltip && <MetricTooltip label={label} definition={tooltip} />}
      </div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}

export function LoadingState({ message = "Loading campaign records..." }: { message?: string }) {
  return (
    <div className="state-box" role="status" aria-live="polite">
      <Loader2 size={22} style={{ animation: "spin 1s linear infinite", marginBottom: 8 }} />
      <div>{message}</div>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="state-box">
      <Inbox size={24} style={{ marginBottom: 8, opacity: 0.7 }} />
      <div style={{ fontWeight: 600, color: "var(--ink-primary)", marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: 13 }}>{description}</div>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-box" role="alert">
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600, marginBottom: 4 }}>
        <AlertCircle size={16} />
        <span>Unable to load records</span>
      </div>
      <div style={{ fontSize: 13, marginBottom: onRetry ? 10 : 0 }}>{message}</div>
      {onRetry && (
        <button type="button" className="btn" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function PaginationBar({
  page,
  totalPages,
  total,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (next: number) => void;
}) {
  return (
    <div className="pagination">
      <span className="tabular">
        Showing page <strong>{page}</strong> of <strong>{totalPages}</strong> ({total} total records)
      </span>
      <div style={{ display: "flex", gap: 6 }}>
        <button
          type="button"
          className="btn"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft size={14} /> Previous
        </button>
        <button
          type="button"
          className="btn"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          Next <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}

export interface SectionTabItem {
  id: string;
  label: string;
  count?: string | number;
  content: React.ReactNode;
}

export function SideTabPanel({
  tabs,
  activeId,
  onChange,
  railLabel = "Section Views",
  layout = "right",
  ariaLabel = "Section tabs",
}: {
  tabs: SectionTabItem[];
  activeId: string;
  onChange: (id: string) => void;
  railLabel?: string;
  layout?: "right" | "top";
  ariaLabel?: string;
}) {
  const activeTab = tabs.find((t) => t.id === activeId) || tabs[0];

  const tabButtons = tabs.map((tab) => {
    const selected = tab.id === activeTab.id;
    return (
      <button
        key={tab.id}
        type="button"
        role="tab"
        id={`tab-${tab.id}`}
        aria-selected={selected}
        aria-controls={`panel-${tab.id}`}
        className="side-tab-btn"
        onClick={() => onChange(tab.id)}
      >
        <span>{tab.label}</span>
        {tab.count !== undefined && <span className="side-tab-count">{tab.count}</span>}
      </button>
    );
  });

  if (layout === "top") {
    return (
      <div className="stack-md">
        <div className="subtab-strip" role="tablist" aria-label={ariaLabel}>
          {tabButtons}
        </div>
        <div
          role="tabpanel"
          id={`panel-${activeTab.id}`}
          aria-labelledby={`tab-${activeTab.id}`}
          className="side-tab-content"
        >
          {activeTab.content}
        </div>
      </div>
    );
  }

  return (
    <div className="side-tab-layout">
      <div
        role="tabpanel"
        id={`panel-${activeTab.id}`}
        aria-labelledby={`tab-${activeTab.id}`}
        className="side-tab-content"
      >
        {activeTab.content}
      </div>
      <aside className="side-tab-rail" role="tablist" aria-label={ariaLabel} aria-orientation="vertical">
        <div className="side-tab-rail-label">{railLabel}</div>
        {tabButtons}
      </aside>
    </div>
  );
}
