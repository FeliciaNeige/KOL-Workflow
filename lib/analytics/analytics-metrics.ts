import type { AnalyticsCountRow } from "./analytics-types.ts";

export function percentage(part: number, total: number): number {
  return total === 0 ? 0 : Number(((part / total) * 100).toFixed(1));
}

export function countValue(row: { count?: number | string | bigint } | null): number {
  return Number(row?.count ?? 0);
}

export function countDistribution(
  rows: AnalyticsCountRow[],
  emptyLabel = "UNSPECIFIED",
): Array<{ label: string; count: number; percentage: number }> {
  const values = rows.map((row) => ({
    label: row.label?.trim() || emptyLabel,
    count: Number(row.count),
  }));
  const total = values.reduce((sum, row) => sum + row.count, 0);
  return values.map((row) => ({ ...row, percentage: percentage(row.count, total) }));
}

export function fillMetrics(
  rows: AnalyticsCountRow[],
  metrics: readonly string[],
): Array<{ metric: string; count: number; percentage: number }> {
  const byMetric = new Map(rows.map((row) => [row.label, Number(row.count)]));
  const counts = metrics.map((metric) => ({ metric, count: byMetric.get(metric) ?? 0 }));
  const total = counts.reduce((sum, row) => sum + row.count, 0);
  return counts.map((row) => ({ ...row, percentage: percentage(row.count, total) }));
}
