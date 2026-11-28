const customerSeeds = [
  { id: "northstar", name: "Northstar Finance", segment: "Fintech", plan: "Scale", mrrUsd: 42000, monthlyCost: 5800, requests: 820000, inputTokens: 930000000, outputTokens: 118000000, color: "#c7f36a" },
  { id: "atlas", name: "Atlas Support", segment: "Customer experience", plan: "Growth", mrrUsd: 32000, monthlyCost: 10200, requests: 1460000, inputTokens: 1780000000, outputTokens: 244000000, color: "#a6a2ff" },
  { id: "lumen", name: "Lumen Health", segment: "Healthcare", plan: "Scale", mrrUsd: 28000, monthlyCost: 6700, requests: 970000, inputTokens: 960000000, outputTokens: 158000000, color: "#60d8ce" },
  { id: "echo", name: "Echo AI", segment: "Developer tools", plan: "Growth", mrrUsd: 18000, monthlyCost: 8400, requests: 1250000, inputTokens: 1940000000, outputTokens: 310000000, color: "#ff9279" },
  { id: "nova", name: "Nova Commerce", segment: "Commerce", plan: "Scale", mrrUsd: 22000, monthlyCost: 3900, requests: 745000, inputTokens: 780000000, outputTokens: 112000000, color: "#80aaff" },
  { id: "cobalt", name: "Cobalt Legal", segment: "Legal tech", plan: "Growth", mrrUsd: 15000, monthlyCost: 2800, requests: 390000, inputTokens: 490000000, outputTokens: 72000000, color: "#e9c56c" },
  { id: "parachute", name: "Parachute", segment: "Productivity", plan: "Starter", mrrUsd: 11000, monthlyCost: 3800, requests: 620000, inputTokens: 880000000, outputTokens: 139000000, color: "#f17eae" },
  { id: "aether", name: "Aether Research", segment: "Research", plan: "Scale", mrrUsd: 18420, monthlyCost: 1180, requests: 245000, inputTokens: 208000000, outputTokens: 39000000, color: "#86d49a" },
];

const modelMix = [
  { model: "gpt-4o", feature: "Agent orchestration", share: 0.43 },
  { model: "gpt-4o-mini", feature: "Conversation summaries", share: 0.28 },
  { model: "claude-3-5-sonnet", feature: "Document reasoning", share: 0.19 },
  { model: "gemini-2-5-flash", feature: "Classification", share: 0.10 },
];

function normalizedFactors(customerIndex, monthIndex, days) {
  const values = Array.from({ length: days }, (_, dayIndex) => {
    const wave = 1 + Math.sin((dayIndex + customerIndex * 3 + monthIndex * 7) / 4.1) * 0.12;
    const drift = dayIndex > days * 0.72 ? 1 + (dayIndex / days) * 0.1 : 1;
    return wave * drift;
  });
  const sum = values.reduce((total, item) => total + item, 0);
  return values.map((value) => value / sum);
}

export function createSeedState() {
  const now = new Date();
  const customers = customerSeeds.map(({ monthlyCost, requests, inputTokens, outputTokens, ...customer }) => customer);
  const events = [];

  customerSeeds.forEach((customer, customerIndex) => {
    for (let dayOffset = 89; dayOffset >= 0; dayOffset -= 1) {
      const monthIndex = Math.min(2, Math.floor((89 - dayOffset) / 30));
      const dayInPeriod = (89 - dayOffset) % 30;
      const factors = normalizedFactors(customerIndex, monthIndex, 30);
      const monthCost = customer.monthlyCost * (monthIndex === 0 ? 0.79 : monthIndex === 1 ? 0.9 : 1);
      const costUsd = monthCost * factors[dayInPeriod];
      const totalRequests = Math.round(customer.requests * (monthIndex === 2 ? 1 : monthIndex === 1 ? 0.91 : 0.82));
      const requests = Math.max(1, Math.round(totalRequests / 30));
      const date = new Date(now);
      date.setDate(now.getDate() - dayOffset);
      const mix = modelMix[(dayOffset + customerIndex) % modelMix.length];
      const monthScale = monthIndex === 2 ? 1 : monthIndex === 1 ? 0.91 : 0.82;
      events.push({
        id: customer.id + "-" + dayOffset,
        customerId: customer.id,
        model: mix.model,
        feature: mix.feature,
        requests,
        inputTokens: Math.round((customer.inputTokens * monthScale / 30) * factors[dayInPeriod]),
        outputTokens: Math.round((customer.outputTokens * monthScale / 30) * factors[dayInPeriod]),
        costUsd: Number(costUsd.toFixed(4)),
        recordedAt: date.toISOString(),
      });
    }
  });

  const recommendations = [
    {
      id: "rec-atlas-cache",
      customerId: "atlas",
      title: "Cache repeat intent summaries",
      category: "Prompt efficiency",
      description: "Atlas Support sends nearly identical account context on repeat ticket summaries. A short-lived context cache could lower repeated input without changing the customer-facing model.",
      monthlySavingsUsd: 1980,
      confidence: 92,
      status: "ready",
      evidence: ["34% of input tokens repeat within a 24-hour window", "Summary feature contributes $4,180/month", "No response-quality regression observed in the sample evaluation set"],
      createdAt: new Date(now.getTime() - 1000 * 60 * 44).toISOString(),
    },
    {
      id: "rec-echo-route",
      customerId: "echo",
      title: "Route extraction to a smaller model",
      category: "Model routing",
      description: "Echo AI uses a premium reasoning model for structured field extraction. The recommendation keeps complex reasoning on the current model and simulates a smaller model for schema-constrained extraction.",
      monthlySavingsUsd: 1240,
      confidence: 87,
      status: "ready",
      evidence: ["Extraction has a stable JSON schema", "31% of Echo AI requests use the premium model", "Expected quality impact: validate with a shadow evaluation before rollout"],
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 3).toISOString(),
    },
    {
      id: "rec-parachute-price",
      customerId: "parachute",
      title: "Protect the Starter plan margin",
      category: "Plan economics",
      description: "Parachute is consuming more inference than its current included allowance. Review an included-usage limit and a clear overage tier before its next renewal.",
      monthlySavingsUsd: 860,
      confidence: 95,
      status: "review",
      evidence: ["Current monthly cost is 34.5% of recurring revenue", "The plan has exceeded its included-volume assumption for 3 weeks", "No pricing change is sent to customers until an owner approves it"],
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 19).toISOString(),
    },
  ];

  return {
    schemaVersion: 1,
    settings: {
      workspaceName: "Northstar AI",
      marginFloor: 72,
      currency: "USD",
      updatedAt: now.toISOString(),
    },
    customers,
    events,
    recommendations,
  };
}
