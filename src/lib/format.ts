export function currency(value: number, compact = false): string {
  const amount = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: compact || Math.abs(amount) >= 1000 ? 0 : 2,
    notation: compact && Math.abs(amount) >= 100000 ? "compact" : "standard",
  }).format(amount);
}

export function compactNumber(value: number): string {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(Number.isFinite(value) ? value : 0);
}

export function percent(value: number, digits = 1): string {
  return (Number.isFinite(value) ? value : 0).toFixed(digits) + "%";
}

export function dateLabel(value: string, options?: Intl.DateTimeFormatOptions): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown date";
  return new Intl.DateTimeFormat("en-US", options || { month: "short", day: "numeric" }).format(date);
}

export function titleCase(value: string): string {
  return value
    .replaceAll("-", " ")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
