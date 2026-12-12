
import type {
  BudgetAllocationsResponse,
  CampaignDetail,
  CampaignItem,
  CaseDetail,
  CaseSummary,
  CompletedComparison,
  CreativeAsset,
  DashboardSummary,
  EvaluationOverviewResponse,
  PaginatedResponse,
  PerformanceResponse,
  ProposedExperiment,
  SystemInfoResponse,
} from "../types/api";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

/**
 * Resolves creative image and video URLs against the deployed backend.
 * Supports absolute URLs, root-relative paths, and relative paths.
 */
export function resolveMediaUrl(
  mediaUrl: string | null | undefined
): string | null {
  if (!mediaUrl) return null;

  if (/^https?:\/\//i.test(mediaUrl)) {
    return mediaUrl;
  }

  return `${API_BASE_URL}${mediaUrl.startsWith("/") ? "" : "/"}${mediaUrl}`;
}

async function fetchJson<T>(
  url: string,
  signal?: AbortSignal
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${url}`, { signal });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;

    try {
      const err = await res.json();
      if (err?.detail) {
        detail = String(err.detail);
      }
    } catch {
      // Ignore JSON parsing errors
    }

    throw new Error(detail);
  }

  return (await res.json()) as T;
}

function buildQuery(
  params: Record<string, string | number | undefined | null>
): string {
  const sp = new URLSearchParams();

  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      sp.set(k, String(v));
    }
  }

  const s = sp.toString();
  return s ? `?${s}` : "";
}

export const apiClient = {
  getSummary: (signal?: AbortSignal) =>
    fetchJson<DashboardSummary>("/api/dashboard/summary", signal),

  getCampaigns: (
    params: {
      search?: string;
      objective?: string;
      sort_by?: string;
      sort_dir?: string;
      page?: number;
      page_size?: number;
    },
    signal?: AbortSignal
  ) =>
    fetchJson<PaginatedResponse<CampaignItem>>(
      `/api/campaigns${buildQuery(params)}`,
      signal
    ),

  getCampaignDetail: (campaignId: string, signal?: AbortSignal) =>
    fetchJson<CampaignDetail>(
      `/api/campaigns/${encodeURIComponent(campaignId)}`,
      signal
    ),

  getCases: (
    params: {
      search?: string;
      campaign_id?: string;
      objective?: string;
      status?: string;
      sort_by?: string;
      sort_dir?: string;
      page?: number;
      page_size?: number;
    },
    signal?: AbortSignal
  ) =>
    fetchJson<PaginatedResponse<CaseSummary>>(
      `/api/cases${buildQuery(params)}`,
      signal
    ),

  getCaseDetail: (caseId: string, signal?: AbortSignal) =>
    fetchJson<CaseDetail>(
      `/api/cases/${encodeURIComponent(caseId)}`,
      signal
    ),

  getPerformance: (
    params: {
      case_id?: string;
      campaign_id?: string;
      country?: string;
      platform?: string;
      window_days?: number;
      status?: string;
      search?: string;
      page?: number;
      page_size?: number;
    },
    signal?: AbortSignal
  ) =>
    fetchJson<PerformanceResponse>(
      `/api/performance${buildQuery(params)}`,
      signal
    ),

  getCreatives: (
    params: {
      campaign_id?: string;
      ad_id?: string;
      ad_source?: string;
      media_type?: string;
      search?: string;
      page?: number;
      page_size?: number;
    },
    signal?: AbortSignal
  ) =>
    fetchJson<{
      count: number;
      items: CreativeAsset[];
      page: number;
      page_size: number;
      total: number;
      total_pages: number;
    }>(`/api/creatives${buildQuery(params)}`, signal),

  getComparisons: (
    params: {
      campaign_id?: string;
      case_id?: string;
      status?: string;
      search?: string;
      page?: number;
      page_size?: number;
    },
    signal?: AbortSignal
  ) =>
    fetchJson<{
      count: number;
      items: CompletedComparison[];
      total_pages: number;
      page: number;
      proposed_count: number;
      proposed_items: ProposedExperiment[];
      proposed_total_pages: number;
    }>(`/api/comparisons${buildQuery(params)}`, signal),

  getBudgetAllocations: (
    params: {
      case_id?: string;
      campaign_id?: string;
      page?: number;
      page_size?: number;
    },
    signal?: AbortSignal
  ) =>
    fetchJson<BudgetAllocationsResponse>(
      `/api/budget/allocations${buildQuery(params)}`,
      signal
    ),

  simulateBudget: (
    caseId: string,
    budgetUsd: number,
    signal?: AbortSignal
  ) =>
    fetchJson<{
      is_simulation: boolean;
      note: string;
      case_id: string;
      simulated_budget_usd: number;
      simulated_allocated_usd: number;
      simulated_unallocated_usd: number;
      allocations: {
        ad_variant_id: string;
        scope: { scope_id: string };
        allocation_usd: number;
      }[];
    }>(
      `/api/budget/simulate${buildQuery({
        case_id: caseId,
        budget_usd: budgetUsd,
      })}`,
      signal
    ),

  getEvaluationOverview: (
    params: {
      verdict?: string;
      search?: string;
      page?: number;
      page_size?: number;
    },
    signal?: AbortSignal
  ) =>
    fetchJson<EvaluationOverviewResponse>(
      `/api/evaluation${buildQuery(params)}`,
      signal
    ),

  getEvaluationCase: (caseId: string, signal?: AbortSignal) =>
    fetchJson<{
      case_id: string;
      verdict: string;
      reason: string;
      audit: {
        as_of: string | null;
        evidence_ref_count: number;
        eligible_scopes_count: number;
        total_scopes_count: number;
        budget_usd: number | null;
        allocated_usd: number | null;
        unallocated_budget_usd: number | null;
        budget_verified: boolean | null;
        comparisons_count: number;
        video_insights_count: number;
        secondary_metric: string | null;
        secondary_operator: string | null;
        secondary_limit_pct: number | null;
      };
    }>(
      `/api/evaluation/${encodeURIComponent(caseId)}`,
      signal
    ),

  getSystemInfo: (signal?: AbortSignal) =>
    fetchJson<SystemInfoResponse>("/api/system/info", signal),
};
