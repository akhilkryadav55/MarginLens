import type { AppState } from "../types";
import { eventsInRange } from "./analytics";

export function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === '"') {
      if (quoted && input[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(cell.trim());
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("This CSV has an unclosed quoted field.");
  row.push(cell.trim());
  if (row.some((value) => value.length > 0)) rows.push(row);
  if (rows.length < 2) throw new Error("Add a header and at least one usage row.");

  const headers = (rows[0] || []).map((header) => header.trim().toLowerCase());
  if (!headers.includes("customer_id") || !headers.includes("customer_name")) {
    throw new Error("CSV needs customer_id and customer_name columns.");
  }
  return rows.slice(1).map((values) => {
    const result: Record<string, string> = {};
    headers.forEach((header, index) => {
      result[header] = values[index] || "";
    });
    return result;
  });
}

export function readImportFile(file: File): Promise<Array<Record<string, unknown>>> {
  return file.text().then((text) => {
    if (file.name.toLowerCase().endsWith(".json")) {
      const parsed: unknown = JSON.parse(text);
      const rows = Array.isArray(parsed) ? parsed : (parsed as { rows?: unknown })?.rows;
      if (!Array.isArray(rows)) throw new Error("JSON import should be an array of usage rows or an object with a rows array.");
      return rows as Array<Record<string, unknown>>;
    }
    return parseCsv(text);
  });
}

export function downloadCsvSample(): void {
  const anchor = document.createElement("a");
  anchor.href = "/demo-usage.csv";
  anchor.download = "marginlens-demo-usage.csv";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function downloadCustomerCsv(state: AppState): void {
  const headers = ["customer_id", "customer_name", "segment", "plan", "revenue_usd", "usage_cost_usd", "gross_margin_percent", "request_count"];
  const recentEvents = eventsInRange(state.events, 30);
  const rows = state.customers.map((customer) => {
    const events = recentEvents.filter((event) => event.customerId === customer.id);
    const cost = events.reduce((sum, event) => sum + event.costUsd, 0);
    const requests = events.reduce((sum, event) => sum + event.requests, 0);
    const margin = customer.mrrUsd > 0 ? ((customer.mrrUsd - cost) / customer.mrrUsd) * 100 : 0;
    return [
      customer.id,
      customer.name,
      customer.segment,
      customer.plan,
      customer.mrrUsd.toFixed(2),
      cost.toFixed(2),
      margin.toFixed(2),
      Math.round(requests),
    ];
  });
  const csvCell = (value: string | number) => {
    const text = String(value);
    const safeText = typeof value === "string" && /^[\s]*[=+@\-\t\r]/.test(text) ? "'" + text : text;
    return '"' + safeText.replaceAll('"', '""') + '"';
  };
  const content = [headers, ...rows]
    .map((values) => values.map(csvCell).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "marginlens-customer-economics.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}
