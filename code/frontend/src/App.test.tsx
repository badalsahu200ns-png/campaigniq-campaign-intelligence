import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const mockSummary = {
  total_client_campaigns: 30,
  total_scored_requests: 500,
  total_proposed_allocations: 721,
  total_request_budget_usd: 75000,
  total_allocated_budget_usd: 71000,
  total_unallocated_budget_usd: 4000,
  cases_with_allocations: 483,
  cases_without_allocations: 17,
  decisions_insufficient_evidence: 11,
  decisions_requiring_further_testing: 11,
  cases_insufficient_evidence: 25,
  cases_requiring_further_testing: 99,
  data_cutoff: "2026-12-20",
  earliest_cutoff: "2026-01-13",
  objective_breakdown: [
    { objective: "cost_per_outcome", cases: 418, budget_usd: 60000, allocated_usd: 57000, unallocated_usd: 3000, funded_cases: 405 },
  ],
  secondary_status_breakdown: { confirmed: 1055, pending: 11 },
  cpo_distribution: [{ label: "$0–$5", count: 120 }],
  campaign_allocations: [
    { campaign_id: "campaign_03", brand: "Starbucks", name: "Starbucks", requests: 18, budget_usd: 3000, allocated_usd: 2800, unallocated_usd: 200 },
  ],
  recent_activity: [
    {
      case_id: "case_36",
      campaign_id: "campaign_02",
      brand: "Target",
      as_of: "2026-12-16",
      objective: "net_value",
      budget_usd: 125,
      allocated_usd: 0,
      unallocated_budget_usd: 125,
      allocation_count: 0,
      verdict: "pass",
      rationale: "No allocation committed.",
    },
  ],
  evaluator_summary: {
    total: 500,
    passed: 500,
    failed: 0,
    header_ok: true,
    row_count_ok: true,
    cutoff_discipline: "as_of enforced",
    method_notes: [],
  },
};

const mockCampaigns = {
  items: [
    {
      campaign_id: "campaign_03",
      brand: "Starbucks",
      name: "Starbucks · From ad click to first app order",
      subtitle: "From ad click to first app order",
      about: "App installs and first order.",
      business_objective: "cost_per_outcome",
      objectives: ["cost_per_outcome"],
      primary_kpi: "Cost per first fulfilled in-app order",
      secondary_kpi: "seven_day_uninstall_rate",
      secondary_limit: "<= 10%",
      campaign_budget_usd: 580,
      campaign_budget_text: "USD 580.",
      deadline: "Within 48 hours",
      associated_requests: 18,
      latest_reporting_date: "2026-06-15",
      ad_count: 6,
      peer_ad_count: 0,
      total_request_budget_usd: 3000,
      total_allocated_usd: 2800,
      total_unallocated_usd: 200,
    },
  ],
  page: 1,
  page_size: 30,
  total: 30,
  total_pages: 1,
};

const mockSystemInfo = {
  product_name: "CAMPAIGNIQ",
  subtitle: "Enterprise Marketing Control Room",
  creator: { name: "Badal Kumar Sahu", linkedin: "https://www.linkedin.com/in/badalsahu200ns" },
  read_only_mode: true,
  output_protection: {
    output_csv_present: true,
    output_csv_rows: 500,
    output_csv_bytes: 706831,
    output_csv_sha256: "abc123",
    code_zip_protected: true,
    chat_transcript_zip_protected: true,
  },
  dataset_counts: { campaigns: 30, marketing_requests: 500 },
  status_definitions: [{ status: "confirmed", description: "Settled by cutoff." }],
};

const mockCaseDetail = {
  case_id: "case_36",
  campaign_id: "campaign_02",
  brand: "Target",
  campaign_name: "Target · Sell more Apple gifts",
  brief_parsed: {
    slug: "target",
    campaign_id: "campaign_02",
    brand: "Target",
    title: "Target · Sell more Apple gifts",
    subtitle: "Sell more Apple gifts",
    about: "Sell featured Apple gifts.",
    primary_metric_desc: "Net value",
    qualifying_outcome_desc: "Fulfilled featured unit",
    total_budget_text: "USD 500",
    total_budget_usd: 500,
    testing_allowance_text: "USD 200",
    decision_deadline_text: "3 days",
  },
  question: "Which product should lead?",
  as_of: "2026-12-16",
  decision_deadline: "2026-12-19",
  budget_usd: 125,
  allocated_usd: 0,
  unallocated_budget_usd: 125,
  objective: "net_value",
  success_event: "net_fulfilled_featured_apple_unit",
  outcome_value_usd: null,
  incentive_cost_usd: null,
  secondary_metric: "late_gift_fulfillment_rate",
  secondary_operator: "<=",
  secondary_limit_pct: 6,
  allocations: [],
  decision_metrics: [],
  evidence_refs: [{ source_id: "case_36", detail: "Budget $125" }],
  comparisons: [],
  linked_ab_tests: [],
  proposed_test: null,
  creative_recommendations: [],
  video_insights: [],
  rationale: "No allocation committed.",
  scopes: [],
  candidate_evaluations: [],
  evaluator_verdict: { case_id: "case_36", verdict: "pass", reason: "Matches evidence" },
};

describe("CAMPAIGNIQ Dashboard", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url.includes("/api/dashboard/summary")) {
          return Promise.resolve(new Response(JSON.stringify(mockSummary), { status: 200 }));
        }
        if (url.includes("/api/campaigns?")) {
          return Promise.resolve(new Response(JSON.stringify(mockCampaigns), { status: 200 }));
        }
        if (url.includes("/api/cases/")) {
          return Promise.resolve(new Response(JSON.stringify(mockCaseDetail), { status: 200 }));
        }
        if (url.includes("/api/cases?")) {
          return Promise.resolve(new Response(JSON.stringify({ items: [{ case_id: "case_36", campaign_id: "campaign_02", brand: "Target", campaign_name: "Target", objective: "net_value", success_event: "unit", secondary_metric: "rate", secondary_operator: "<=", secondary_limit_pct: 6, budget_usd: 125, allocated_usd: 0, unallocated_budget_usd: 125, as_of: "2026-12-16", decision_deadline: "2026-12-19", allocation_count: 0, has_pending_secondary: false, has_comparison: false, test_proposed: false, verdict: "pass", rationale: "Held" }], total: 1, total_pages: 1, page: 1, page_size: 25 }), { status: 200 }));
        }
        if (url.includes("/api/performance")) {
          return Promise.resolve(new Response(JSON.stringify({ count: 0, page: 1, page_size: 40, total_pages: 1, totals: { deliveries: 0, impressions: 0, clicks: 0, spend_usd: 0, confirmed_outcomes: 0, confirmed_count: 0, partial_window_count: 0, pending_count: 0, unavailable_count: 0, ctr_pct: null, avg_cpo_usd: null }, items: [], window_groups: [], market_breakdown: [], placement_breakdown: [], creative_breakdown: [], filters: { countries: [], platforms: [], window_days: [] } }), { status: 200 }));
        }
        if (url.includes("/api/comparisons")) {
          return Promise.resolve(new Response(JSON.stringify({ count: 0, items: [], total_pages: 1, page: 1, proposed_count: 0, proposed_items: [], proposed_total_pages: 1 }), { status: 200 }));
        }
        if (url.includes("/api/budget/allocations")) {
          return Promise.resolve(new Response(JSON.stringify({ count: 0, page: 1, page_size: 40, total: 0, total_pages: 1, items: [], summary: { total_budget_usd: 0, total_allocated_usd: 0, total_unallocated_usd: 0, utilization_pct: 0, all_eligible: true, all_within_caps: true }, by_ad: [], by_market: [], by_placement: [] }), { status: 200 }));
        }
        if (url.includes("/api/evaluation")) {
          return Promise.resolve(new Response(JSON.stringify({ summary: mockSummary.evaluator_summary, usage_report: { pipeline: "deterministic", total_requests: 500, total_tokens: 0, avg_tokens_per_request: 0, est_total_cost: "$0.00", est_cost_per_request: "$0.00" }, reason_breakdown: [], total: 0, page: 1, page_size: 25, total_pages: 1, items: [] }), { status: 200 }));
        }
        if (url.includes("/api/system/info")) {
          return Promise.resolve(new Response(JSON.stringify(mockSystemInfo), { status: 200 }));
        }
        return Promise.resolve(new Response(JSON.stringify({ count: 0, items: [], total: 0, total_pages: 1, page: 1, page_size: 25 }), { status: 200 }));
      })
    );
  });

  it("renders CAMPAIGNIQ branding without AI labels and shows creator LinkedIn in footer", async () => {
    render(<App />);
    expect(screen.getAllByText("CAMPAIGNIQ").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/\bAI\b/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /badalsahu200ns/i })).toHaveAttribute(
      "href",
      "https://www.linkedin.com/in/badalsahu200ns"
    );
    await waitFor(() => {
      expect(screen.getByText("Agency Portfolio Overview")).toBeInTheDocument();
    });
  });

  it("navigates across all 9 required sections", async () => {
    render(<App />);
    const navLabels = [
      "Client Portfolio",
      "Campaign Decisions",
      "Performance Analysis",
      "Creative Studio",
      "Experiments",
      "Budget Allocation",
      "Results",
      "Settings",
      "Overview",
    ];
    for (const label of navLabels) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      await waitFor(() => {
        expect(screen.getByRole("button", { name: label })).toHaveAttribute("aria-current", "page");
      });
    }
  });

  it("displays client portfolio data when switching to Client Portfolio", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Client Portfolio" }));
    await waitFor(() => {
      expect(screen.getByText("Starbucks")).toBeInTheDocument();
    });
  });

  it("shows creator credit and output protection in Settings", async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    await waitFor(() => {
      expect(screen.getByText("Settings & About CAMPAIGNIQ")).toBeInTheDocument();
      expect(screen.getByText("500 rows", { exact: false })).toBeInTheDocument();
    });
  });

  it("switches right-side section tabs in Overview without stacking all panels", async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText("Portfolio Budget Utilization")).toBeInTheDocument();
    });
    expect(screen.queryByText("Recent Decision Activity")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Recent Activity/i }));
    await waitFor(() => {
      expect(screen.getByText("Recent Decision Activity")).toBeInTheDocument();
    });
    expect(screen.queryByText("Portfolio Budget Utilization")).not.toBeInTheDocument();
  });
});
