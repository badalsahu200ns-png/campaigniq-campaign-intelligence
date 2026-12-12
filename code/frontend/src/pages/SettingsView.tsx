import { useEffect, useState } from "react";
import { Database, ExternalLink, Lock, ShieldCheck } from "lucide-react";
import { apiClient } from "../api/client";
import type { SystemInfoResponse } from "../types/api";
import { formatNumber, humanizeSnake } from "../utils/format";
import { ErrorState, LoadingState, StatusBadge } from "../components/UiPrimitives";

export function SettingsView() {
  const [info, setInfo] = useState<SystemInfoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    const ctrl = new AbortController();
    apiClient
      .getSystemInfo(ctrl.signal)
      .then(setInfo)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  };

  useEffect(() => load(), []);

  if (loading) return <LoadingState message="Loading platform configuration and integrity status..." />;
  if (error || !info) return <ErrorState message={error || "Failed to load system info"} onRetry={load} />;

  return (
    <div className="stack-md">
      <div>
        <h1 className="editorial-title" style={{ fontSize: 26 }}>
          Settings &amp; About CAMPAIGNIQ
        </h1>
        <p className="panel-subtitle">
          Platform governance, read-only submission protection, dataset inventory, metric definitions, and creator attribution.
        </p>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">About CAMPAIGNIQ</h2>
              <p className="panel-subtitle">Marketing Performance &amp; Budget Allocation Platform</p>
            </div>
          </div>
          <div className="panel-body stack-md" style={{ gap: 12, fontSize: 13 }}>
            <p style={{ margin: 0, color: "var(--ink-secondary)" }}>
              CAMPAIGNIQ is an enterprise marketing intelligence and decision-support control room built to audit campaign allocations, verify secondary safety constraints, inspect creative and video segment metrics, and compare A/B test arms strictly within reporting cutoffs.
            </p>
            <div style={{ padding: 12, backgroundColor: "var(--bg-subtle)", borderRadius: 4, border: "1px solid var(--border-hairline)" }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", color: "var(--ink-muted)", marginBottom: 4 }}>
                Creator &amp; Architect
              </div>
              <div style={{ fontWeight: 600, fontSize: 14, color: "var(--ink-primary)" }}>
                {info.creator.name}
              </div>
              <a
                href={info.creator.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 4, fontSize: 13 }}
              >
                {info.creator.linkedin} <ExternalLink size={13} />
              </a>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Lock size={17} style={{ color: "var(--accent-forest)" }} />
              <h2 className="panel-title">Artifact &amp; Output Protection</h2>
            </div>
          </div>
          <div className="panel-body stack-md" style={{ gap: 10, fontSize: 12.5 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Dashboard Access Mode</span>
              <span className="badge badge-confirmed">
                <ShieldCheck size={12} /> Read-Only
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>output.csv Presence</span>
              <span className="mono">{info.output_protection.output_csv_present ? "Present (500 rows)" : "Missing"}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>output.csv File Size</span>
              <span className="mono">{formatNumber(info.output_protection.output_csv_bytes)} bytes</span>
            </div>
            <div>
              <div style={{ color: "var(--ink-muted)", marginBottom: 2 }}>output.csv SHA-256 Digest</div>
              <div className="mono" style={{ fontSize: 11.5, wordBreak: "break-all", padding: 8, background: "var(--bg-subtle)", borderRadius: 4 }}>
                {info.output_protection.output_csv_sha256 || "Unavailable"}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-header">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Database size={17} />
              <h2 className="panel-title">Dataset Inventory</h2>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Repository Table / Store</th>
                  <th>Record Count</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(info.dataset_counts).map(([k, v]) => (
                  <tr key={k}>
                    <td style={{ fontWeight: 500 }}>{humanizeSnake(k)}</td>
                    <td className="num">{formatNumber(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Measurement Status Glossary</h2>
              <p className="panel-subtitle">Definitions applied uniformly across all dashboard tables</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Meaning at Cutoff (as_of)</th>
                </tr>
              </thead>
              <tbody>
                {info.status_definitions.map((sd) => (
                  <tr key={sd.status}>
                    <td>
                      <StatusBadge status={sd.status} />
                    </td>
                    <td style={{ fontSize: 12.5 }}>{sd.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
