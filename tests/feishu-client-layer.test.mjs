import assert from "node:assert/strict";
import test from "node:test";
import {
  BitableClient,
  NotImplementedError,
  getBitableClient,
  readBitableConfig,
} from "../lib/feishu-sync/bitable-client.ts";
import {
  FeishuClientError,
  getFeishuClient,
} from "../lib/feishu-sync/feishu-client.ts";
import {
  getTable,
  tableNameForDestination,
} from "../lib/feishu-sync/table-resolver.ts";

function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("reads the existing OAuth session token for read-only requests", async () => {
  let requestUrl = "";
  let requestInit;
  const client = await getFeishuClient(new Request("https://local.test"), {
    apiBase: "https://mock.feishu.test/open-apis",
    ensureSession: async () => ({
      session: { accessToken: "oauth-user-token", expiresAt: Date.now() + 60_000 },
      setCookie: "refreshed=session",
    }),
    fetch: async (url, init) => {
      requestUrl = String(url);
      requestInit = init;
      return response({ code: 0, data: { ok: true } });
    },
  });

  assert.deepEqual(await client.get("/bitable/v1/apps/app/tables"), { ok: true });
  assert.equal(requestUrl, "https://mock.feishu.test/open-apis/bitable/v1/apps/app/tables");
  assert.equal(requestInit.method, "GET");
  assert.equal(requestInit.headers.Authorization, "Bearer oauth-user-token");
  assert.equal(client.setCookie, "refreshed=session");
});

test("reads Bitable config and resolves wiki token when app token is absent", async () => {
  assert.deepEqual(
    readBitableConfig({
      FEISHU_BASE_APP_TOKEN: " app-direct ",
      FEISHU_BASE_WIKI_TOKEN: " wiki-config ",
    }),
    { appToken: "app-direct", wikiToken: "wiki-config" },
  );

  const { client } = await getBitableClient(new Request("https://local.test"), {
    config: { appToken: null, wikiToken: "wiki-source" },
    feishuDependencies: {
      ensureSession: async () => ({
        session: { accessToken: "token", expiresAt: Date.now() + 60_000 },
      }),
      fetch: async (url) => {
        assert.match(String(url), /token=wiki-source/);
        return response({
          code: 0,
          data: { node: { obj_token: "resolved-app", obj_type: "bitable" } },
        });
      },
    },
  });
  assert.equal(client.appToken, "resolved-app");
});

test("rejects missing Bitable environment configuration without a fallback token", () => {
  assert.throws(
    () => readBitableConfig({}),
    /FEISHU_BASE_APP_TOKEN or FEISHU_BASE_WIKI_TOKEN/,
  );
});

test("resolves every Creator destination to its exact table", async () => {
  assert.equal(tableNameForDestination("UGC_CREATOR"), "UGC合作");
  assert.equal(
    tableNameForDestination("TOOTHBRUSH_CREATOR"),
    "🪥合作红人（26年4月后",
  );
  assert.equal(tableNameForDestination("PROFESSIONAL"), "🪥牙医合作");

  const table = await getTable(
    {
      async listTables() {
        return [
          { tableId: "tbl-ugc", name: "UGC合作" },
          { tableId: "tbl-dental", name: "🪥牙医合作" },
        ];
      },
    },
    "PROFESSIONAL",
  );
  assert.deepEqual(table, { tableId: "tbl-dental", name: "🪥牙医合作" });
  assert.throws(() => tableNameForDestination("UNKNOWN"), /Unsupported destination/);
});

test("lists records and finds creator email across nested Feishu fields", async () => {
  const paths = [];
  const client = new BitableClient(
    {
      async get(path) {
        paths.push(path);
        if (!path.includes("page_token")) {
          return {
            items: [
              {
                record_id: "rec-1",
                fields: { Handle: "Maya", 联系方式: [{ text: "MAYA@EXAMPLE.COM" }] },
              },
            ],
            has_more: true,
            page_token: "next-page",
          };
        }
        return {
          items: [
            { record_id: "rec-2", fields: { 联系方式: "other@example.com" } },
          ],
          has_more: false,
        };
      },
    },
    "app-token",
  );

  const matches = await client.findCreatorByEmail("table-id", "maya@example.com");
  assert.deepEqual(matches, [
    {
      recordId: "rec-1",
      fields: { Handle: "Maya", 联系方式: [{ text: "MAYA@EXAMPLE.COM" }] },
    },
  ]);
  assert.equal(paths.length, 2);
});

test("sends Bitable creates and updates through the mocked Feishu API", async () => {
  const requests = [];
  const feishu = await getFeishuClient(new Request("https://local.test"), {
    ensureSession: async () => ({
      session: { accessToken: "token", expiresAt: Date.now() + 60_000 },
    }),
    fetch: async (url, init) => {
      requests.push({ url: String(url), method: init.method, body: init.body });
      const recordId = init.method === "POST" ? "rec-created" : "rec-existing";
      return response({
        code: 0,
        data: {
          record: {
            record_id: recordId,
            fields: JSON.parse(init.body).fields,
          },
        },
      });
    },
  });
  const bitable = new BitableClient(feishu, "app-token");
  const fields = { name: "Maya", email: "maya@example.com", country: "US" };

  assert.equal((await bitable.createRecord("tbl-1", fields)).recordId, "rec-created");
  assert.equal(
    (await bitable.updateRecord("tbl-1", "rec-existing", fields)).recordId,
    "rec-existing",
  );
  assert.deepEqual(
    requests.map(({ method }) => method),
    ["POST", "PUT"],
  );
  assert.ok(requests.every(({ body }) => Object.keys(JSON.parse(body).fields).length === 3));
});

test("normalizes Feishu API errors and blocks incomplete write calls", async () => {
  const client = await getFeishuClient(new Request("https://local.test"), {
    ensureSession: async () => ({
      session: { accessToken: "token", expiresAt: Date.now() + 60_000 },
    }),
    fetch: async () => response({ code: 99991, msg: "mock API failure" }, 403),
  });
  await assert.rejects(
    client.get("/bitable/v1/apps/app/tables"),
    (error) =>
      error instanceof FeishuClientError &&
      error.status === 403 &&
      error.code === 99991 &&
      error.message === "mock API failure",
  );

  const bitable = new BitableClient(client, "app-token");
  await assert.rejects(bitable.createRecord(), NotImplementedError);
  await assert.rejects(bitable.updateRecord(), NotImplementedError);
  await assert.rejects(bitable.deleteRecord(), NotImplementedError);
});
