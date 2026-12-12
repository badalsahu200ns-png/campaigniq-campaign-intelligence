export type NavSection =
  | "overview"
  | "portfolio"
  | "decisions"
  | "performance"
  | "creatives"
  | "experiments"
  | "budget"
  | "evidence"
  | "settings";

export interface PaginatedResponse<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface DashboardSummary {
  total_client_campaigns: number;
  total_scored_requests: number;
  total_proposed_allocations: number;
  total_request_budget_usd: number;
  total_allocated_budget_usd: number;
  total_unallocated_budget_usd: number;
  cases_with_allocations: number;
  cases_without_allocations: number;
  decisions_insufficient_evidence: number;
  decisions_requiring_further_testing: number;
  cases_insufficient_evidence: number;
  cases_requiring_further_testing: number;
  data_cutoff: string | null;
  earliest_cutoff: string | null;
  objective_breakdown: {
    objective: string;
    cases: number;
    budget_usd: number;
    allocated_usd: number;
    unallocated_usd: number;
    funded_cases: number;
  }[];
  secondary_status_breakdown: Record<string, number>;
  cpo_distribution: { label: string; count: number }[];
  campaign_allocations: {
    campaign_id: string;
    brand: string;
    name: string;
    requests: number;
    budget_usd: number;
    allocated_usd: number;
    unallocated_usd: number;
  }[];
  recent_activity: {
    case_id: string;
    campaign_id: string;
    brand: string;
    as_of: string;
    objective: string;
    budget_usd: number;
    allocated_usd: number;
    unallocated_budget_usd: number;
    allocation_count: number;
    verdict: string;
    rationale: string;
  }[];
  evaluator_summary: {
    total: number;
    passed: number;
    failed: number;
    header_ok: boolean;
    row_count_ok: boolean;
    cutoff_discipline: string;
    method_notes: string[];
  };
}

export interface CampaignItem {
  campaign_id: string;
  brand: string;
  name: string;
  subtitle: string;
  about: string;
  business_objective: string;
  objectives: string[];
  primary_kpi: string;
  secondary_kpi: string | null;
  secondary_limit: string | null;
  campaign_budget_usd: number | null;
  campaign_budget_text: string;
  deadline: string | null;
  associated_requests: number;
  latest_reporting_date: string | null;
  ad_count: number;
  peer_ad_count: number;
  total_request_budget_usd: number;
  total_allocated_usd: number;
  total_unallocated_usd: number;
}

export interface CampaignDetail {
  campaign_id: string;
  brand: string;
  name: string;
  brief_parsed: {
    slug: string;
    campaign_id: string;
    brand: string;
    title: string;
    subtitle: string;
    about: string;
    primary_metric_desc: string;
    qualifying_outcome_desc: string;
    total_budget_text: string;
    total_budget_usd: number | null;
    testing_allowance_text: string;
    decision_deadline_text: string;
  } | null;
  brief: string | null;
  ads: CreativeAsset[];
  associated_requests: number;
  request_case_ids: string[];
  cases: {
    case_id: string;
    as_of: string;
    decision_deadline: string;
    objective: string;
    budget_usd: number;
    allocated_usd: number;
    unallocated_budget_usd: number;
    allocation_count: number;
    secondary_metric: string;
    secondary_operator: string;
    secondary_limit_pct: number | null;
    verdict: string;
    rationale: string;
  }[];
  comparisons: CompletedComparison[];
}

export interface CaseSummary {
  case_id: string;
  campaign_id: string;
  brand: string;
  campaign_name: string;
  objective: string;
  success_event: string;
  secondary_metric: string;
  secondary_operator: string;
  secondary_limit_pct: number | null;
  budget_usd: number;
  allocated_usd: number;
  unallocated_budget_usd: number;
  as_of: string;
  decision_deadline: string;
  allocation_count: number;
  has_pending_secondary: boolean;
  has_comparison: boolean;
  test_proposed: boolean;
  verdict: string;
  rationale: string;
}

export interface CandidateEvaluation {
  ad_id: string;
  ad_copy: string | null;
  cta: string | null;
  media_path: string | null;
  media_type: string;
  media_exists: boolean;
  media_url: string | null;
  scope_id: string;
  eligible: boolean;
  country: string | null;
  region: string | null;
  audience: string | null;
  platform: string | null;
  channel: string | null;
  device: string | null;
  os: string | null;
  language: string | null;
  age_band: string | null;
  scope_cap_usd: number | null;
  ad_limit_usd: number | null;
  ad_limit_reasons: string[];
  deliveries: string[];
  impressions: number;
  clicks: number;
  spend_usd: number;
  qualifying_outcomes: number;
  outcome_status: string;
  measurement_definitions: string[];
  cpo: number | null;
  net_value_usd: number | null;
  net_per_dollar: number | null;
  sec_status: string;
  sec_numerator: number | null;
  sec_denominator: number | null;
  sec_rate: number | null;
  sec_window_days: number[];
  meets_limit: boolean | null;
  funded_usd: number;
  decision_status: string;
  decision_reason: string;
}

export interface CaseDetail {
  case_id: string;
  campaign_id: string;
  brand: string;
  campaign_name: string;
  brief_parsed: CampaignDetail["brief_parsed"];
  question: string;
  as_of: string;
  decision_deadline: string;
  budget_usd: number;
  allocated_usd: number;
  unallocated_budget_usd: number;
  objective: string;
  success_event: string;
  outcome_value_usd: number | null;
  incentive_cost_usd: number | null;
  secondary_metric: string;
  secondary_operator: string;
  secondary_limit_pct: number | null;
  allocations: {
    ad_variant_id: string;
    scope: { scope_id: string };
    allocation_usd: number;
    country: string | null;
    region: string | null;
    platform: string | null;
    channel: string | null;
    audience: string | null;
    cta: string | null;
    ad_copy: string | null;
    media_type: string;
    media_url: string | null;
    spend_usd: number | null;
    qualifying_outcomes: number | null;
    cpo: number | null;
    sec_rate: number | null;
    scope_cap_usd: number | null;
    ad_limit_usd: number | null;
  }[];
  decision_metrics: {
    ad_variant_id: string;
    scope: { scope_id: string };
    spend_usd?: number;
    qualifying_outcomes?: number;
    primary: { name: string; value: number | null; unit: string; status: string };
    secondary: {
      name: string;
      value: number | null;
      unit: string;
      status: string;
      operator: string;
      limit: number | null;
      meets_limit: boolean | null;
    };
  }[];
  evidence_refs: { source_id: string; detail: string }[];
  comparisons: Record<string, unknown>[];
  linked_ab_tests: CompletedComparison[];
  proposed_test: ProposedExperiment | null;
  creative_recommendations: {
    ad_variant_id: string | null;
    element: string;
    proposed_change: string;
    reference?: string;
  }[];
  video_insights: {
    delivery_id: string;
    ad_id: string;
    scope_id: string;
    segments: VideoSegment[];
  }[];
  rationale: string;
  scopes: {
    scope_id: string;
    country: string;
    region: string;
    audience: string;
    platform: string;
    channel: string;
    device: string;
    os: string;
    language: string;
    age_band: string;
    eligible: number;
    max_spend_usd: number | null;
  }[];
  candidate_evaluations: CandidateEvaluation[];
  evaluator_verdict: { case_id: string; verdict: string; reason: string };
}

export interface VideoSegment {
  segment_report_id: string;
  window: string;
  segment_start_ms: number;
  segment_end_ms: number;
  playbacks_at_start: number;
  playbacks_at_end: number;
  retention_pct: number | null;
  cta_clicks: number;
  reported_on: string;
}

export interface CreativeAsset {
  ad_id: string;
  campaign_id: string;
  campaign_name?: string;
  brand: string | null;
  ad_copy: string | null;
  cta: string | null;
  ad_source: string | null;
  media_path: string | null;
  media_type: string;
  media_exists: boolean;
  media_url: string | null;
  media_size?: number | null;
  delivery_summary?: {
    delivery_count: number;
    impressions: number;
    clicks: number;
    ctr_pct: number | null;
    video_starts: number;
    spend_usd: number;
    qualifying_outcomes: number | null;
    cpo_usd: number | null;
  };
  video_segments?: {
    delivery_id: string;
    scope_id: string;
    delivery_date: string;
    segments: VideoSegment[];
  }[];
  creative_recommendations?: {
    case_id: string;
    element: string;
    proposed_change: string;
    reference?: string;
  }[];
}

export interface CompletedComparison {
  status: string;
  comparison_id: string;
  case_id: string | null;
  campaign_id: string | null;
  brand: string | null;
  campaign_name: string | null;
  changed_element: string | null;
  held_fixed: string | null;
  reported_on: string | null;
  arms: string[];
  arm_details: {
    arm_id: string;
    delivery_id: string;
    assignment_method: string | null;
    ad_id: string | null;
    ad_copy: string | null;
    cta: string | null;
    media_type: string;
    media_url: string | null;
    scope_id: string | null;
    country: string | null;
    region: string | null;
    platform: string | null;
    channel: string | null;
    impressions: number | null;
    clicks: number | null;
    spend_usd: number;
    qualifying_outcomes: number | null;
    outcome_status: string;
    cost_per_outcome: number | null;
    secondary_metric: string | null;
    secondary_numerator: number | null;
    secondary_denominator: number | null;
    secondary_rate_pct: number | null;
    secondary_window_days: number | null;
    secondary_status: string;
    secondary_operator: string | null;
    secondary_limit_pct: number | null;
    meets_limit: boolean | null;
    funded_in_case?: boolean;
  }[];
  compliant_winner_arm: string | null;
  decision_impact: string;
}

export interface ProposedExperiment {
  status: "proposed";
  source: string;
  case_id: string;
  campaign_id: string;
  brand: string;
  campaign_name: string;
  as_of: string;
  decision_deadline: string;
  hypothesis: string;
  arms: string[];
  varied: string[];
  held_fixed: string[];
  primary_success_metric: string;
  secondary_protection_metric: string;
  decision_rule: string;
  estimated_cost_usd: number | null;
  available_for_test_usd: number;
  budget_feasibility: string;
  days_until_deadline: number | null;
  required_window_days: number | null;
  deadline_feasibility: string;
}

export interface PerformanceResponse {
  count: number;
  page: number;
  page_size: number;
  total_pages: number;
  totals: {
    deliveries: number;
    impressions: number;
    clicks: number;
    spend_usd: number;
    confirmed_outcomes: number;
    confirmed_count: number;
    partial_window_count: number;
    pending_count: number;
    unavailable_count: number;
    ctr_pct: number | null;
    avg_cpo_usd: number | null;
  };
  items: {
    delivery_id: string;
    scope_id: string;
    case_id: string | null;
    campaign_id: string | null;
    brand: string | null;
    ad_id: string;
    country: string | null;
    region: string | null;
    platform: string | null;
    channel: string | null;
    delivery_date: string;
    impressions: number | null;
    clicks: number | null;
    ctr: number | null;
    spend_usd: number;
    funnel_count: number;
    funnel_conversion_pct: number | null;
    qualifying_outcomes: number | null;
    outcome_status: string;
    measurement_definition: string | null;
    outcome_reported_on: string | null;
    outcome_settles_on: string | null;
    cost_per_outcome: number | null;
    secondary_metric: string | null;
    secondary_numerator: number | null;
    secondary_denominator: number | null;
    secondary_rate_pct: number | null;
    secondary_window_days: number | null;
    secondary_status: string;
  }[];
  window_groups: {
    metric: string;
    window_days: number | null;
    deliveries: number;
    confirmed_deliveries: number;
    pending_deliveries: number;
    unavailable_deliveries: number;
    numerator: number;
    denominator: number;
    rate_pct: number | null;
  }[];
  market_breakdown: {
    country: string;
    region: string;
    deliveries: number;
    impressions: number;
    clicks: number;
    spend_usd: number;
    confirmed_outcomes: number;
    pending_or_unavail: number;
    ctr_pct: number | null;
    cpo_usd: number | null;
  }[];
  placement_breakdown: {
    platform: string;
    channel: string;
    deliveries: number;
    impressions: number;
    clicks: number;
    spend_usd: number;
    confirmed_outcomes: number;
    pending_or_unavail: number;
    ctr_pct: number | null;
    cpo_usd: number | null;
  }[];
  creative_breakdown: {
    ad_id: string;
    brand: string | null;
    cta: string | null;
    ad_source: string | null;
    deliveries: number;
    impressions: number;
    clicks: number;
    spend_usd: number;
    confirmed_outcomes: number;
    pending_or_unavail: number;
    ctr_pct: number | null;
    cpo_usd: number | null;
  }[];
  filters: {
    countries: string[];
    platforms: string[];
    window_days: number[];
  };
}

export interface BudgetAllocationsResponse {
  count: number;
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  items: {
    case_id: string;
    campaign_id: string;
    brand: string;
    objective: string;
    budget_usd: number;
    unallocated_budget_usd: number;
    ad_variant_id: string;
    scope_id: string;
    allocation_usd: number;
    country: string | null;
    region: string | null;
    platform: string | null;
    channel: string | null;
    eligible: boolean;
    scope_cap_usd: number | null;
    ad_limit_usd: number | null;
    within_scope_cap: boolean;
    within_ad_limit: boolean;
    within_case_budget: boolean;
  }[];
  summary: {
    total_budget_usd: number;
    total_allocated_usd: number;
    total_unallocated_usd: number;
    utilization_pct: number;
    all_eligible: boolean;
    all_within_caps: boolean;
  };
  by_ad: { ad_id: string; brand: string | null; cta: string | null; allocations: number; total_usd: number }[];
  by_market: { market: string; country: string | null; region: string | null; allocations: number; total_usd: number }[];
  by_placement: { placement: string; platform: string | null; channel: string | null; allocations: number; total_usd: number }[];
}

export interface EvaluationOverviewResponse {
  summary: DashboardSummary["evaluator_summary"];
  usage_report: {
    pipeline: string;
    total_requests: number;
    total_tokens: number;
    avg_tokens_per_request: number;
    est_total_cost: string;
    est_cost_per_request: string;
  };
  reason_breakdown: { reason: string; count: number }[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  items: {
    case_id: string;
    verdict: string;
    reason: string;
    campaign_id: string | null;
    brand: string | null;
    objective: string | null;
    as_of: string | null;
    budget_usd: number | null;
    unallocated_budget_usd: number | null;
    allocation_count: number;
  }[];
}

export interface SystemInfoResponse {
  product_name: string;
  subtitle: string;
  creator: { name: string; linkedin: string };
  read_only_mode: boolean;
  output_protection: {
    output_csv_present: boolean;
    output_csv_rows: number;
    output_csv_bytes: number;
    output_csv_sha256: string | null;
    code_zip_protected: boolean;
    chat_transcript_zip_protected: boolean;
  };
  dataset_counts: Record<string, number>;
  status_definitions: { status: string; description: string }[];
}
