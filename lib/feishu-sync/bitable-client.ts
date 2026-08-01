import {
  getFeishuClient,
  type FeishuClientDependencies,
  type FeishuClient,
} from "./feishu-client.ts";

export type BitableConfig = {
  appToken: string | null;
  wikiToken: string | null;
};

export type BitableTable = {
  tableId: string;
  name: string;
};

export type BitableRecord = {
  recordId: string;
  fields: Record<string, unknown>;
};

type TableListData = {
  items?: { table_id: string; name: string }[];
  has_more?: boolean;
  page_token?: string;
};

type TableData = {
  table?: { table_id: string; name: string };
};

type RecordListData = {
  items?: { record_id: string; fields?: Record<string, unknown> }[];
  has_more?: boolean;
  page_token?: string;
};

type WikiNodeData = {
  node?: { obj_token?: string; obj_type?: string };
};

export class NotImplementedError extends Error {
  constructor(operation: string) {
    super(`NotImplemented: Feishu write operation ${operation} is disabled.`);
  }
}

export function readBitableConfig(
  environment: NodeJS.ProcessEnv = process.env,
): BitableConfig {
  const config = {
    appToken: cleanString(environment.FEISHU_BASE_APP_TOKEN),
    wikiToken: cleanString(environment.FEISHU_BASE_WIKI_TOKEN),
  };
  if (!config.appToken && !config.wikiToken) {
    throw new Error(
      "Missing Feishu Bitable configuration: set FEISHU_BASE_APP_TOKEN or FEISHU_BASE_WIKI_TOKEN.",
    );
  }
  return config;
}

export class BitableClient {
  private readonly feishu: FeishuClient;
  readonly appToken: string;

  constructor(
    feishu: FeishuClient,
    appToken: string,
  ) {
    this.feishu = feishu;
    this.appToken = appToken;
  }

  async getTable(tableId: string): Promise<BitableTable> {
    const data = await this.feishu.get<TableData>(
      `/bitable/v1/apps/${encodeURIComponent(this.appToken)}/tables/${encodeURIComponent(tableId)}`,
    );
    if (!data.table?.table_id) throw new Error("飞书多维表响应缺少 table。");
    return { tableId: data.table.table_id, name: data.table.name };
  }

  async listTables(): Promise<BitableTable[]> {
    const tables: BitableTable[] = [];
    let pageToken = "";
    do {
      const query = new URLSearchParams({ page_size: "100" });
      if (pageToken) query.set("page_token", pageToken);
      const page = await this.feishu.get<TableListData>(
        `/bitable/v1/apps/${encodeURIComponent(this.appToken)}/tables?${query}`,
      );
      tables.push(
        ...(page.items ?? []).map((item) => ({
          tableId: item.table_id,
          name: item.name,
        })),
      );
      pageToken = page.has_more ? page.page_token ?? "" : "";
    } while (pageToken);
    return tables;
  }

  async listRecords(tableId: string): Promise<BitableRecord[]> {
    const records: BitableRecord[] = [];
    let pageToken = "";
    do {
      const query = new URLSearchParams({
        page_size: "500",
        automatic_fields: "true",
      });
      if (pageToken) query.set("page_token", pageToken);
      const page = await this.feishu.get<RecordListData>(
        `/bitable/v1/apps/${encodeURIComponent(this.appToken)}/tables/${encodeURIComponent(tableId)}/records?${query}`,
      );
      records.push(
        ...(page.items ?? []).map((item) => ({
          recordId: item.record_id,
          fields: item.fields ?? {},
        })),
      );
      pageToken = page.has_more ? page.page_token ?? "" : "";
    } while (pageToken);
    return records;
  }

  async getRecord(tableId: string, recordId: string): Promise<BitableRecord> {
    const data = await this.feishu.get<{
      record?: { record_id: string; fields?: Record<string, unknown> };
    }>(
      `/bitable/v1/apps/${encodeURIComponent(this.appToken)}/tables/${encodeURIComponent(tableId)}/records/${encodeURIComponent(recordId)}`,
    );
    if (!data.record?.record_id) throw new Error("飞书响应缺少 record。");
    return {
      recordId: data.record.record_id,
      fields: data.record.fields ?? {},
    };
  }

  async findCreatorByEmail(
    tableId: string,
    email: string,
  ): Promise<BitableRecord[]> {
    const normalized = normalizeEmail(email);
    if (!normalized) return [];
    const records = await this.listRecords(tableId);
    return records.filter((record) =>
      collectStrings(record.fields).some((value) =>
        extractEmails(value).includes(normalized),
      ),
    );
  }

  async createRecord(
    tableId?: string,
    fields?: Record<string, unknown>,
  ): Promise<BitableRecord> {
    if (!tableId || !fields) throw new NotImplementedError("createRecord");
    const data = await this.feishu.post<{
      record?: { record_id: string; fields?: Record<string, unknown> };
    }>(
      `/bitable/v1/apps/${encodeURIComponent(this.appToken)}/tables/${encodeURIComponent(tableId)}/records`,
      { fields },
    );
    if (!data.record?.record_id) throw new Error("飞书创建响应缺少 record。");
    return {
      recordId: data.record.record_id,
      fields: data.record.fields ?? fields,
    };
  }

  async updateRecord(
    tableId?: string,
    recordId?: string,
    fields?: Record<string, unknown>,
  ): Promise<BitableRecord> {
    if (!tableId || !recordId || !fields) {
      throw new NotImplementedError("updateRecord");
    }
    const data = await this.feishu.put<{
      record?: { record_id: string; fields?: Record<string, unknown> };
    }>(
      `/bitable/v1/apps/${encodeURIComponent(this.appToken)}/tables/${encodeURIComponent(tableId)}/records/${encodeURIComponent(recordId)}`,
      { fields },
    );
    if (!data.record?.record_id) throw new Error("飞书更新响应缺少 record。");
    return {
      recordId: data.record.record_id,
      fields: data.record.fields ?? fields,
    };
  }

  async deleteRecord(): Promise<never> {
    throw new NotImplementedError("deleteRecord");
  }
}

export async function getBitableClient(
  request: Request,
  options: {
    config?: BitableConfig;
    feishuDependencies?: FeishuClientDependencies;
  } = {},
): Promise<{ client: BitableClient; setCookie?: string }> {
  const config = options.config ?? readBitableConfig();
  const feishu = await getFeishuClient(request, options.feishuDependencies);
  const appToken = config.appToken ?? (await resolveWikiAppToken(feishu, requiredWikiToken(config.wikiToken)));
  return { client: new BitableClient(feishu, appToken), setCookie: feishu.setCookie };
}

function requiredWikiToken(value: string | null): string {
  if (!value) {
    throw new Error(
      "Missing Feishu Bitable configuration: FEISHU_BASE_WIKI_TOKEN is required when FEISHU_BASE_APP_TOKEN is not set.",
    );
  }
  return value;
}

async function resolveWikiAppToken(
  feishu: FeishuClient,
  wikiToken: string,
): Promise<string> {
  const data = await feishu.get<WikiNodeData>(
    `/wiki/v2/spaces/get_node?token=${encodeURIComponent(wikiToken)}`,
  );
  const appToken = data.node?.obj_token;
  if (!appToken || data.node?.obj_type !== "bitable") {
    throw new Error("无法从飞书知识库配置解析 Bitable app_token。");
  }
  return appToken;
}

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (value && typeof value === "object") {
    return Object.values(value as Record<string, unknown>).flatMap(collectStrings);
  }
  return [];
}

function extractEmails(value: string): string[] {
  return (value.match(/[^\s<>,;]+@[^\s<>,;]+/g) ?? [])
    .map((email) => normalizeEmail(email.replace(/[).]+$/, "")))
    .filter((email): email is string => Boolean(email));
}

function normalizeEmail(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

function cleanString(value: string | undefined): string | null {
  return value?.trim() || null;
}
