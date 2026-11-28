import type { AppState, CustomerMetrics, DashboardMetrics, UsageEvent } from "../types";

const DAY = 24 * 60 * 60 * 1000;

export function eventsInRange(events: UsageEvent[], days: number, now = Date.now()): UsageEvent[] {
  const from = now - days * DAY;
  return events.filter((event) => {
    const time = new Date(event.recordedAt).getTime();
    return Number.isFinite(time) && time <= now + DAY && time >= from;
  });
}

function sumBy<T>(items: T[], read: (item: T) => number): number {
  return items.reduce((total, item) => total + (Number.isFinite(read(item)) ? read(item) : 0), 0);
}

function calculateChange(events: UsageEvent[], now: number): number {
  const recentStart = now - 7 * DAY;
  const previousStart = now - 14 * DAY;
  const recent = sumBy(events.filter((event) => new Date(event.recordedAt).getTime() >= recentStart), (event) => event.costUsd);
  const previous = sumBy(
    events.filter((event) => {
      const time = new Date(event.recordedAt).getTime();
      return time >= previousStart && time < recentStart;
    }),
    (event) => event.costUsd,
  );
  if (previous <= 0) return recent > 0 ? 100 : 0;
  return ((recent - previous) / previous) * 100;
}

export function deriveDashboard(state: AppState, days = 30, now = Date.now()): DashboardMetrics {
  const monthEvents = eventsInRange(state.events, 30, now);
  const windowEvents = eventsInRange(state.events, days, now);
  const customers: CustomerMetrics[] = state.customers.map((customer) => {
    const customerEvents = monthEvents.filter((event) => event.customerId === customer.id);
    const customerWindow = windowEvents.filter((event) => event.customerId === customer.id);
    const costUsd = sumBy(customerEvents, (event) => event.costUsd);
    const mrr = Math.max(0, customer.mrrUsd);
    return {
      ...customer,
      costUsd,
      margin: mrr > 0 ? ((mrr - costUsd) / mrr) * 100 : 0,
      requests: sumBy(customerEvents, (event) => event.requests),
      inputTokens: sumBy(customerEvents, (event) => event.inputTokens),
      outputTokens: sumBy(customerEvents, (event) => event.outputTokens),
      costChange: calculateChange(customerWindow, now),
    };
  });

  const revenue = sumBy(state.customers, (customer) => customer.mrrUsd);
  const cost = sumBy(monthEvents, (event) => event.costUsd);
  const avgDailyCost = cost / 30;
  const chart = Array.from({ length: days }, (_, index) => {
    const date = new Date(now - (days - 1 - index) * DAY);
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + DAY);
    const dailyEvents = windowEvents.filter((event) => {
      const time = new Date(event.recordedAt).getTime();
      return time >= start.getTime() && time < end.getTime();
    });
    return {
      date: start.toISOString(),
      label: new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(start),
      cost: sumBy(dailyEvents, (event) => event.costUsd),
      revenue: revenue / 30,
    };
  });
  const modelCosts = new Map<string, number>();
  for (const event of monthEvents) modelCosts.set(event.model, (modelCosts.get(event.model) || 0) + event.costUsd);
  const modelBreakdown = [...modelCosts.entries()]
    .map(([name, modelCost]) => ({ name, cost: modelCost, share: cost > 0 ? modelCost / cost : 0 }))
    .sort((a, b) => b.cost - a.cost);
  const atRiskRevenue = sumBy(customers.filter((customer) => customer.margin < state.settings.marginFloor), (customer) => customer.mrrUsd);
  const costTrend = calculateChange(windowEvents, now);
  const savingsPipeline = sumBy(
    state.recommendations.filter((recommendation) => recommendation.status === "ready" || recommendation.status === "review"),
    (recommendation) => recommendation.monthlySavingsUsd,
  );

  return {
    revenue,
    cost,
    margin: revenue > 0 ? ((revenue - cost) / revenue) * 100 : 0,
    atRiskRevenue,
    savingsPipeline,
    avgDailyCost,
    costTrend,
    customers: customers.sort((a, b) => a.margin - b.margin),
    chart,
    modelBreakdown,
  };
}

export function getLast30DayCost(events: UsageEvent[], customerId?: string): number {
  const recent = eventsInRange(events, 30);
  return sumBy(
    recent.filter((event) => !customerId || event.customerId === customerId),
    (event) => event.costUsd,
  );
}
