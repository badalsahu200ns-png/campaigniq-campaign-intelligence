
import { useEffect, useState } from "react";
import { Film, Image as ImageIcon, Layers, Type, X } from "lucide-react";
import { apiClient, resolveMediaUrl } from "../api/client";
import type { CreativeAsset } from "../types/api";
import { formatNumber, formatPct, formatUsd } from "../utils/format";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PaginationBar,
} from "../components/UiPrimitives";

export function CreativeStudioView() {
  const [items, setItems] = useState<CreativeAsset[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [adSource, setAdSource] = useState("");
  const [mediaType, setMediaType] = useState("");
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const load = () => {
    setLoading(true);
    setError(null);

    const ctrl = new AbortController();

    apiClient
      .getCreatives(
        {
          search: search || undefined,
          ad_source: adSource || undefined,
          media_type: mediaType || undefined,
          page,
          page_size: 24,
        },
        ctrl.signal
      )
      .then((res) => {
        setItems(res.items);
        setTotal(res.total);
        setTotalPages(res.total_pages);
      })
      .catch((e) => {
        if (e.name !== "AbortError") {
          setError(e.message);
        }
      })
      .finally(() => setLoading(false));

    return () => ctrl.abort();
  };

  useEffect(() => load(), [search, adSource, mediaType, page]);

  const toggleCompare = (adId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(adId)) {
        return prev.filter((id) => id !== adId);
      }

      if (prev.length >= 3) {
        return [...prev.slice(1), adId];
      }

      return [...prev, adId];
    });
  };

  const comparedItems = items.filter((item) =>
    compareIds.includes(item.ad_id)
  );

  return (
    <div className="stack-md">
      <div>
        <h1 className="editorial-title" style={{ fontSize: 26 }}>
          Creative Studio
        </h1>

        <p className="panel-subtitle">
          Supplied campaign and peer creative variants ({total} total), local
          media assets, delivery rollups, and video segment timestamps. Select
          up to 3 variants to compare side by side.
        </p>
      </div>

      {comparedItems.length > 0 && (
        <div
          className="panel"
          style={{ borderColor: "var(--accent-forest-border)" }}
        >
          <div
            className="panel-header"
            style={{ backgroundColor: "var(--accent-forest-soft)" }}
          >
            <div>
              <h2 className="panel-title">
                Side-by-Side Creative Comparison ({comparedItems.length}/3)
              </h2>

              <p className="panel-subtitle">
                Direct variant inspection across copy, CTA, asset type,
                delivery metrics, and video retention
              </p>
            </div>

            <button
              type="button"
              className="btn"
              onClick={() => setCompareIds([])}
            >
              <X size={14} />
              Clear Comparison
            </button>
          </div>

          <div className="panel-body">
            <div className="grid-3">
              {comparedItems.map((ad) => {
                const mediaUrl = resolveMediaUrl(ad.media_url);

                return (
                  <div key={ad.ad_id} className="panel" style={{ padding: 12 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginBottom: 6,
                      }}
                    >
                      <span className="mono" style={{ fontWeight: 700 }}>
                        {ad.ad_id}
                      </span>

                      <span className="badge badge-neutral">
                        {ad.ad_source}
                      </span>
                    </div>

                    <div style={{ marginBottom: 6 }}>
                      <span className="client-name">{ad.brand}</span>{" "}
                      <span className="case-id-subtle">
                        · {ad.campaign_id}
                      </span>
                    </div>

                    {ad.media_exists && mediaUrl ? (
                      <div
                        className="media-frame"
                        style={{ marginBottom: 8 }}
                      >
                        {ad.media_type === "video" ? (
                          <video
                            src={mediaUrl}
                            controls
                            preload="metadata"
                          />
                        ) : (
                          <img
                            src={mediaUrl}
                            alt={`${ad.ad_id} preview`}
                            loading="lazy"
                          />
                        )}
                      </div>
                    ) : (
                      <div
                        className="notice-banner"
                        style={{ marginBottom: 8 }}
                      >
                        {ad.media_path
                          ? `Missing asset: ${ad.media_path}`
                          : "Text-only creative"}
                      </div>
                    )}

                    <p
                      style={{
                        fontSize: 12.5,
                        margin: "0 0 8px",
                        color: "var(--ink-secondary)",
                      }}
                    >
                      {ad.ad_copy}
                    </p>

                    <div style={{ fontSize: 12, marginBottom: 6 }}>
                      <strong>CTA:</strong> {ad.cta || "None"}
                    </div>

                    {ad.delivery_summary && (
                      <div
                        className="num"
                        style={{
                          fontSize: 12,
                          padding: 8,
                          background: "var(--bg-subtle)",
                          borderRadius: 4,
                        }}
                      >
                        <div>
                          Impr: {formatNumber(ad.delivery_summary.impressions)}
                          {" · "}
                          CTR: {formatPct(ad.delivery_summary.ctr_pct)}
                        </div>

                        <div>
                          Spend: {formatUsd(ad.delivery_summary.spend_usd)}
                          {" · "}
                          Outcomes:{" "}
                          {ad.delivery_summary.qualifying_outcomes ??
                            "Unavailable"}
                        </div>

                        <div>
                          CPO: {formatUsd(ad.delivery_summary.cpo_usd)}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-body">
          <div className="toolbar">
            <input
              type="search"
              className="input input-search"
              placeholder="Search ad_id, brand, copy, CTA..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              aria-label="Search creatives"
            />

            <select
              className="select"
              value={adSource}
              onChange={(e) => {
                setAdSource(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by creative source"
            >
              <option value="">All Sources (Client &amp; Peer)</option>
              <option value="campaign">Client Campaign Ads</option>
              <option value="peer">Competitor / Peer Reference Ads</option>
            </select>

            <select
              className="select"
              value={mediaType}
              onChange={(e) => {
                setMediaType(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by media type"
            >
              <option value="">All Formats</option>
              <option value="video">Video</option>
              <option value="image">Static Image</option>
              <option value="text">Text Only</option>
            </select>
          </div>

          {loading ? (
            <LoadingState message="Loading creative catalog and media descriptors..." />
          ) : error ? (
            <ErrorState message={error} onRetry={load} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No creatives match"
              description="Adjust search or format filters."
            />
          ) : (
            <div className="grid-3">
              {items.map((ad) => {
                const isSelected = compareIds.includes(ad.ad_id);
                const mediaUrl = resolveMediaUrl(ad.media_url);

                return (
                  <div
                    key={ad.ad_id}
                    className="panel"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      borderColor: isSelected
                        ? "var(--accent-forest)"
                        : undefined,
                    }}
                  >
                    <div
                      className="panel-header"
                      style={{ padding: "10px 14px" }}
                    >
                      <div>
                        <span className="client-name">{ad.brand}</span>{" "}
                        <span className="case-id-subtle">· {ad.ad_id}</span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          gap: 6,
                          alignItems: "center",
                        }}
                      >
                        <span className="badge badge-neutral">
                          {ad.media_type === "video" ? (
                            <Film size={11} />
                          ) : ad.media_type === "image" ? (
                            <ImageIcon size={11} />
                          ) : (
                            <Type size={11} />
                          )}
                          {ad.media_type}
                        </span>

                        <span className="badge badge-neutral">
                          {ad.ad_source}
                        </span>
                      </div>
                    </div>

                    <div
                      className="panel-body"
                      style={{
                        padding: 14,
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                      }}
                    >
                      {ad.media_exists && mediaUrl ? (
                        <div className="media-frame">
                          {ad.media_type === "video" ? (
                            <video
                              src={mediaUrl}
                              controls
                              preload="metadata"
                            />
                          ) : (
                            <img
                              src={mediaUrl}
                              alt={`${ad.ad_id} preview`}
                              loading="lazy"
                            />
                          )}
                        </div>
                      ) : (
                        <div className="notice-banner">
                          {ad.media_path
                            ? `Supplied asset missing on disk (${ad.media_path}). No substitute image displayed.`
                            : "Text-only variant (no visual asset attached)."}
                        </div>
                      )}

                      <div
                        style={{
                          fontSize: 12.5,
                          color: "var(--ink-primary)",
                          lineHeight: 1.45,
                        }}
                      >
                        {ad.ad_copy || (
                          <span style={{ color: "var(--ink-muted)" }}>
                            No ad copy recorded.
                          </span>
                        )}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          fontSize: 12,
                          color: "var(--ink-secondary)",
                        }}
                      >
                        <span>
                          <strong>CTA:</strong> {ad.cta || "None"}
                        </span>

                        <span className="mono">{ad.campaign_id}</span>
                      </div>

                      {ad.delivery_summary && (
                        <div
                          className="num"
                          style={{
                            padding: 8,
                            background: "var(--bg-subtle)",
                            borderRadius: 4,
                            fontSize: 11.5,
                          }}
                        >
                          <div>
                            {formatNumber(
                              ad.delivery_summary.delivery_count
                            )}{" "}
                            deliveries ·{" "}
                            {formatNumber(ad.delivery_summary.impressions)}{" "}
                            impr · CTR{" "}
                            {formatPct(ad.delivery_summary.ctr_pct)}
                          </div>

                          <div>
                            Spend {formatUsd(ad.delivery_summary.spend_usd)} ·
                            Outcomes{" "}
                            {ad.delivery_summary.qualifying_outcomes ?? "—"} ·
                            CPO {formatUsd(ad.delivery_summary.cpo_usd)}
                          </div>
                        </div>
                      )}

                      {ad.video_segments && ad.video_segments.length > 0 && (
                        <div
                          style={{
                            borderTop: "1px solid var(--border-hairline)",
                            paddingTop: 8,
                          }}
                        >
                          <div
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              textTransform: "uppercase",
                              color: "var(--ink-muted)",
                              marginBottom: 4,
                            }}
                          >
                            Video Segment Telemetry (
                            {ad.video_segments[0].delivery_id})
                          </div>

                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 4,
                            }}
                          >
                            {ad.video_segments[0].segments.map((seg) => (
                              <span
                                key={seg.segment_report_id}
                                className="mono"
                                style={{
                                  fontSize: 11,
                                  padding: "2px 6px",
                                  border: "1px solid var(--border-hairline)",
                                  borderRadius: 3,
                                  backgroundColor: "var(--bg-canvas)",
                                }}
                              >
                                {seg.window}: {seg.retention_pct ?? "—"}% ·{" "}
                                {seg.cta_clicks} CTA
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {ad.creative_recommendations &&
                        ad.creative_recommendations.length > 0 && (
                          <div
                            className="notice-banner"
                            style={{ fontSize: 11.5 }}
                          >
                            <strong>Recommendation:</strong>{" "}
                            {ad.creative_recommendations[0].proposed_change}
                          </div>
                        )}

                      <div style={{ marginTop: "auto", paddingTop: 6 }}>
                        <button
                          type="button"
                          className={`btn ${isSelected ? "btn-primary" : ""}`}
                          style={{
                            width: "100%",
                            justifyContent: "center",
                          }}
                          onClick={() => toggleCompare(ad.ad_id)}
                        >
                          <Layers size={13} />
                          {isSelected
                            ? "Selected for Comparison"
                            : "Compare Variant"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {!loading && !error && total > 0 && (
          <PaginationBar
            page={page}
            totalPages={totalPages}
            total={total}
            onPageChange={setPage}
          />
        )}
      </div>
    </div>
  );
}
