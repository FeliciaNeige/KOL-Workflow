import type { BitableClient, BitableTable } from "./bitable-client.ts";

export const DESTINATION_TABLE_NAMES = {
  UGC_CREATOR: "UGC合作",
  TOOTHBRUSH_CREATOR: "🪥合作红人（26年4月后",
  PROFESSIONAL: "🪥牙医合作",
} as const;

export type FeishuDestination = keyof typeof DESTINATION_TABLE_NAMES;

export class TableResolverError extends Error {}

export function tableNameForDestination(destination: string): string {
  if (!isDestination(destination)) {
    throw new TableResolverError(`Unsupported destination: ${destination}`);
  }
  return DESTINATION_TABLE_NAMES[destination];
}

export async function getTable(
  client: Pick<BitableClient, "listTables">,
  destination: string,
): Promise<BitableTable> {
  const expectedName = tableNameForDestination(destination);
  const tables = await client.listTables();
  const matches = tables.filter((table) => table.name === expectedName);
  if (matches.length === 0) {
    throw new TableResolverError(`Destination table not found: ${expectedName}`);
  }
  if (matches.length > 1) {
    throw new TableResolverError(`Duplicate destination tables: ${expectedName}`);
  }
  return matches[0];
}

function isDestination(value: string): value is FeishuDestination {
  return Object.hasOwn(DESTINATION_TABLE_NAMES, value);
}
