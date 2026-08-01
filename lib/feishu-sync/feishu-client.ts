import {
  FEISHU_API_BASE,
  ensureFeishuSession,
  type FeishuSession,
} from "../../app/api/auth/feishu/_shared.ts";

type FeishuEnvelope<T> = {
  code?: number;
  msg?: string;
  data?: T;
};

type SessionResult = { session: FeishuSession; setCookie?: string } | null;

export type FeishuClientDependencies = {
  fetch?: typeof fetch;
  ensureSession?: (request: Request) => Promise<SessionResult>;
  apiBase?: string;
};

export class FeishuClientError extends Error {
  status: number;
  code?: number;

  constructor(
    status: number,
    message: string,
    code?: number,
  ) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export type FeishuClient = {
  setCookie?: string;
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  put<T>(path: string, body: unknown): Promise<T>;
};

export async function getFeishuClient(
  request: Request,
  dependencies: FeishuClientDependencies = {},
): Promise<FeishuClient> {
  const readSession = dependencies.ensureSession ?? ensureFeishuSession;
  const auth = await readSession(request);
  if (!auth) {
    throw new FeishuClientError(401, "飞书授权已过期，请重新连接。");
  }
  const requestFetch = dependencies.fetch ?? fetch;
  const apiBase = dependencies.apiBase ?? FEISHU_API_BASE;

  async function apiRequest<T>(
    path: string,
    method: "GET" | "POST" | "PUT",
    requestBody?: unknown,
  ): Promise<T> {
      const response = await requestFetch(`${apiBase}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${auth.session.accessToken}`,
          "Content-Type": "application/json; charset=utf-8",
        },
        ...(requestBody === undefined
          ? {}
          : { body: JSON.stringify(requestBody) }),
      });
      let body: FeishuEnvelope<T>;
      try {
        body = (await response.json()) as FeishuEnvelope<T>;
      } catch {
        throw new FeishuClientError(
          response.status || 502,
          "飞书接口返回了无效响应。",
        );
      }
      if (!response.ok || (typeof body.code === "number" && body.code !== 0)) {
        throw new FeishuClientError(
          response.status || 502,
          body.msg || "飞书接口暂时不可用。",
          body.code,
        );
      }
      if (body.data === undefined) {
        throw new FeishuClientError(502, "飞书接口响应缺少 data。", body.code);
      }
      return body.data;
  }

  return {
    setCookie: auth.setCookie,
    get<T>(path: string) {
      return apiRequest<T>(path, "GET");
    },
    post<T>(path: string, body: unknown) {
      return apiRequest<T>(path, "POST", body);
    },
    put<T>(path: string, body: unknown) {
      return apiRequest<T>(path, "PUT", body);
    },
  };
}
