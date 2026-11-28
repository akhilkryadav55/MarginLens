const modelPricing = {
  "gpt-4o": { input: 2.5, output: 10 },
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "claude-3-5-sonnet": { input: 3, output: 15 },
  "gemini-2-5-flash": { input: 0.3, output: 2.5 },
};

function numberOrZero(value, field) {
  const number = Number(value ?? 0);
  if (!Number.isFinite(number) || number < 0) throw new Error(field + " must be a non-negative number.");
  return number;
}

export function importRows(state, rows) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error("The uploaded file has no data rows.");
  if (rows.length > 5000) throw new Error("Import up to 5,000 usage rows at a time.");

  const customers = [...state.customers];
  const customerMap = new Map(customers.map((customer) => [customer.id, customer]));
  const events = [...state.events];
  const existingIds = new Set(events.map((event) => event.id));
  let imported = 0;

  for (const [index, row] of rows.entries()) {
    if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error("Row " + (index + 1) + " is not an object.");
    const customerId = String(row.customer_id || row.customerId || "").trim().slice(0, 80);
    const customerName = String(row.customer_name || row.customerName || "").trim().slice(0, 140);
    if (!customerId || !customerName) throw new Error("Every row needs customer_id and customer_name.");

    const model = String(row.model || "custom").trim().slice(0, 100);
    const feature = String(row.feature || "Imported usage").trim().slice(0, 120);
    const requests = numberOrZero(row.request_count ?? row.requests ?? 1, "request_count");
    const inputTokens = numberOrZero(row.input_tokens ?? row.inputTokens, "input_tokens");
    const outputTokens = numberOrZero(row.output_tokens ?? row.outputTokens, "output_tokens");
    const submittedCost = row.cost_usd ?? row.costUsd;
    const pricing = modelPricing[model];
    const costUsd = submittedCost === undefined || submittedCost === ""
      ? pricing
        ? (inputTokens * pricing.input + outputTokens * pricing.output) / 1000000
        : 0
      : numberOrZero(submittedCost, "cost_usd");
    const revenueInput = row.revenue_usd ?? row.revenueUsd ?? row.mrr_usd;
    const revenue = revenueInput === undefined || revenueInput === "" ? undefined : numberOrZero(revenueInput, "revenue_usd");

    let customer = customerMap.get(customerId);
    if (!customer) {
      customer = {
        id: customerId,
        name: customerName,
        segment: String(row.segment || "Imported").slice(0, 80),
        plan: String(row.plan || "Unassigned").slice(0, 80),
        mrrUsd: revenue || 0,
        color: "#9ea7a0",
      };
      customers.push(customer);
      customerMap.set(customerId, customer);
    } else {
      customer.name = customerName;
      if (revenue !== undefined) customer.mrrUsd = revenue;
      if (row.segment) customer.segment = String(row.segment).slice(0, 80);
      if (row.plan) customer.plan = String(row.plan).slice(0, 80);
    }

    const eventId = String(row.event_id || row.eventId || ("import-" + Date.now() + "-" + index)).slice(0, 160);
    if (existingIds.has(eventId)) continue;
    const recordedAt = row.recorded_at || row.recordedAt || new Date().toISOString();
    const parsedDate = new Date(recordedAt);
    if (Number.isNaN(parsedDate.getTime())) throw new Error("Row " + (index + 1) + " has an invalid recorded_at date.");

    events.push({
      id: eventId,
      customerId,
      model,
      feature,
      requests,
      inputTokens,
      outputTokens,
      costUsd,
      recordedAt: parsedDate.toISOString(),
    });
    existingIds.add(eventId);
    imported += 1;
  }

  return {
    imported,
    state: {
      ...state,
      customers,
      events,
      settings: { ...state.settings, updatedAt: new Date().toISOString() },
    },
  };
}
