export type RecommendationStatus = "ready" | "review" | "approved" | "dismissed";

export interface Customer {
  id: string;
  name: string;
  segment: string;
  plan: string;
  mrrUsd: number;
  color: string;
}

export interface UsageEvent {
  id: string;
  customerId: string;
  model: string;
  feature: string;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  recordedAt: string;
}

export interface Recommendation {
  id: string;
  customerId: string;
  title: string;
  category: string;
  description: string;
  monthlySavingsUsd: number;
  confidence: number;
  status: RecommendationStatus;
  evidence: string[];
  createdAt: string;
}

export interface AppState {
  schemaVersion: 1;
  settings: {
    workspaceName: string;
    marginFloor: number;
    currency: "USD";
    updatedAt: string;
  };
  customers: Customer[];
  events: UsageEvent[];
  recommendations: Recommendation[];
}

export interface CustomerMetrics extends Customer {
  costUsd: number;
  margin: number;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  costChange: number;
}

export interface DashboardMetrics {
  revenue: number;
  cost: number;
  margin: number;
  atRiskRevenue: number;
  savingsPipeline: number;
  avgDailyCost: number;
  costTrend: number;
  customers: CustomerMetrics[];
  chart: Array<{ date: string; label: string; cost: number; revenue: number }>;
  modelBreakdown: Array<{ name: string; cost: number; share: number }>;
}
