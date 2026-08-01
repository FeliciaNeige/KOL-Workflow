import type { DashboardCountRow, DashboardDistribution } from "./dashboard-types.ts";

export function countOf(row: { count?: number | bigint | string } | null): number {
  return Number(row?.count ?? 0);
}

export function distribution(
  rows: DashboardCountRow[],
  emptyLabel = "UNSPECIFIED",
): DashboardDistribution[] {
  const normalized = rows.map((row) => ({
    label: row.label?.trim() || emptyLabel,
    count: Number(row.count),
  }));
  const total = normalized.reduce((sum, row) => sum + row.count, 0);
  return normalized.map((row) => ({
    ...row,
    percentage: total === 0 ? 0 : Number(((row.count / total) * 100).toFixed(1)),
  }));
}

export function shanghaiDayRange(now: number): { start: number; end: number } {
  const shifted = new Date(now + 8 * 60 * 60 * 1000);
  const startUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  ) - 8 * 60 * 60 * 1000;
  return { start: startUtc, end: startUtc + 24 * 60 * 60 * 1000 };
}
