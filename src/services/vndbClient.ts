import { invoke } from "@tauri-apps/api/core";
import { NotFoundError, ValidationError, errorMessage } from "../errors";
import type {
  VndbAuthInfo,
  VndbCharacter,
  VndbCollectionPatch,
  VndbUserEntry,
  VndbVn,
  VndbVnSummary,
} from "../types/vndb";
import { sanitizeVndbCollectionPatch } from "./vndbCollection";

export const VNDB_API_BASE = "https://api.vndb.org/kana";

export const VNDB_VN_SUMMARY_FIELDS =
  "id, title, alttitle, released, rating, votecount, image{id, url, dims}";

export const VNDB_VN_FIELDS = [
  "id",
  "title",
  "alttitle",
  "released",
  "rating",
  "votecount",
  "image{id, url, dims, sexual, violence, votecount, thumbnail}",
  "titles{lang, title, latin, official, main}",
  "aliases",
  "olang",
  "devstatus",
  "languages",
  "platforms",
  "length",
  "length_minutes",
  "length_votes",
  "average",
  "developers{id, name, original, aliases, type}",
  "extlinks{url, label, name, id}",
  "va{character{id}, staff{id, name, original}}",
].join(", ");

export const VNDB_ULIST_FIELDS =
  "labels{id, label}, vote, started, finished, notes";

export const VNDB_CHARACTER_FIELDS = [
  "id",
  "name",
  "original",
  "aliases",
  "image{id, url, dims}",
  "blood_type",
  "height",
  "weight",
  "bust",
  "waist",
  "hips",
  "cup",
  "age",
  "birthday",
  "sex",
  "gender",
  "vns{id, role, spoiler}",
].join(", ");

const VNDB_VN_ID_PATTERN = /^v\d+$/;
const VNDB_USER_ID_PATTERN = /^u\d+$/;

export function isVndbVnId(value: string): boolean {
  return VNDB_VN_ID_PATTERN.test(value.trim());
}

export interface VndbApi {
  authInfo(token: string): Promise<VndbAuthInfo>;
  searchVns(query: string, limit?: number): Promise<VndbVnSummary[]>;
  getVn(vnId: string): Promise<VndbVn>;
  getCharactersByVn(vnId: string): Promise<VndbCharacter[]>;
  getUserEntry(
    userId: string,
    vnId: string,
    token?: string,
  ): Promise<VndbUserEntry | null>;
  updateUserEntry(
    vnId: string,
    token: string,
    patch: VndbCollectionPatch,
  ): Promise<void>;
}

export interface VndbClientOptions {
  baseUrl?: string;
  fetchImpl?: (input: string, init?: RequestInit) => Promise<Response>;
  minIntervalMs?: number;
  requestTimeoutMs?: number;
  retryDelayMs?: number;
  maxRetries?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  patchImpl?: (
    vnId: string,
    token: string,
    patch: VndbCollectionPatch,
  ) => Promise<void>;
}

interface VndbQueryResponse<T> {
  results?: T[];
  more?: boolean;
  count?: number;
}

export class VndbApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "VndbApiError";
    this.status = status;
  }
}

function extractApiMessage(payload: unknown, fallback: string): string {
  if (typeof payload === "object" && payload !== null && "message" in payload) {
    const message = (payload as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message.trim();
  }
  return fallback.trim();
}

function describeApiError(status: number, message: string): string {
  if (status === 401) return "VNDB Token 无效或已失效";
  if (status === 429) return "VNDB 请求过于频繁，请稍后重试";
  const detail = message.trim();
  return detail
    ? `VNDB 请求失败（HTTP ${status}）：${detail}`
    : `VNDB 请求失败（HTTP ${status}）`;
}

export class VndbClient implements VndbApi {
  private readonly baseUrl: string;
  private readonly fetchImpl: (input: string, init?: RequestInit) => Promise<Response>;
  private readonly minIntervalMs: number;
  private readonly requestTimeoutMs: number;
  private readonly retryDelayMs: number;
  private readonly maxRetries: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly patchImpl: (
    vnId: string,
    token: string,
    patch: VndbCollectionPatch,
  ) => Promise<void>;
  private queue: Promise<void> = Promise.resolve();
  private lastRequestAt = 0;

  constructor(options: VndbClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? VNDB_API_BASE).replace(/\/+$/, "");
    this.fetchImpl =
      options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    this.minIntervalMs = options.minIntervalMs ?? 300;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 15_000;
    this.retryDelayMs = options.retryDelayMs ?? 1_500;
    this.maxRetries = options.maxRetries ?? 1;
    this.sleep =
      options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.now = options.now ?? (() => Date.now());
    this.patchImpl =
      options.patchImpl ??
      ((vnId, token, payload) =>
        invoke<void>("vndb_patch_ulist", { vnId, token, body: payload }));
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async perform<T>(
    path: string,
    method: "GET" | "POST" | "PATCH",
    body: string | undefined,
    token: string | undefined,
  ): Promise<T> {
    if (method === "PATCH") {
      const vnId = path.startsWith("/ulist/") ? path.slice("/ulist/".length) : "";
      const payload = body ? (JSON.parse(body) as VndbCollectionPatch) : {};
      try {
        await this.patchImpl(vnId, token ?? "", payload);
      } catch (error) {
        if (typeof error === "object" && error !== null && "status" in error) {
          const status = Number((error as { status?: unknown }).status);
          const rawMessage = (error as { message?: unknown }).message;
          const message =
            typeof rawMessage === "string" ? rawMessage.trim() : "";
          if (Number.isFinite(status) && status > 0) {
            throw new VndbApiError(status, describeApiError(status, message));
          }
          throw new VndbApiError(
            0,
            message || `无法连接 VNDB：${errorMessage(error)}`,
          );
        }
        throw new VndbApiError(0, `无法连接 VNDB：${errorMessage(error)}`);
      }
      return undefined as T;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs);
    try {
      const headers: Record<string, string> = {};
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (token) headers.Authorization = `Token ${token}`;
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body,
        signal: controller.signal,
      });
      const text = await response.text();
      let payload: unknown = null;
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          if (response.ok) {
            throw new VndbApiError(response.status, "VNDB 返回了无法解析的数据");
          }
        }
      }
      if (!response.ok) {
        const message = extractApiMessage(payload, text);
        throw new VndbApiError(
          response.status,
          describeApiError(response.status, message),
        );
      }
      return payload as T;
    } catch (error) {
      if (error instanceof VndbApiError) throw error;
      if (error instanceof Error && error.name === "AbortError") {
        throw new VndbApiError(0, "VNDB 请求超时，请检查网络连接");
      }
      throw new VndbApiError(0, `无法连接 VNDB：${errorMessage(error)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  private request<T>(
    path: string,
    method: "GET" | "POST" | "PATCH",
    body: string | undefined,
    token: string | undefined,
  ): Promise<T> {
    return this.enqueue(async () => {
      for (let attempt = 0; ; attempt += 1) {
        const wait = this.minIntervalMs - (this.now() - this.lastRequestAt);
        if (wait > 0) await this.sleep(wait);
        this.lastRequestAt = this.now();
        try {
          return await this.perform<T>(path, method, body, token);
        } catch (error) {
          if (
            error instanceof VndbApiError &&
            error.status === 429 &&
            attempt < this.maxRetries
          ) {
            await this.sleep(this.retryDelayMs);
            continue;
          }
          throw error;
        }
      }
    });
  }

  async authInfo(token: string): Promise<VndbAuthInfo> {
    const trimmed = token.trim();
    if (!trimmed) throw new ValidationError("VNDB Token 不能为空");
    return this.request<VndbAuthInfo>("/authinfo", "GET", undefined, trimmed);
  }

  async searchVns(query: string, limit = 20): Promise<VndbVnSummary[]> {
    const trimmed = query.trim();
    if (!trimmed) throw new ValidationError("请输入要搜索的游戏名");
    if (trimmed.length > 200) {
      throw new ValidationError("搜索关键词不能超过 200 个字符");
    }
    const results = Math.min(100, Math.max(1, Math.trunc(limit)));
    const response = await this.request<VndbQueryResponse<VndbVnSummary>>(
      "/vn",
      "POST",
      JSON.stringify({
        filters: ["search", "=", trimmed],
        fields: VNDB_VN_SUMMARY_FIELDS,
        results,
      }),
      undefined,
    );
    return Array.isArray(response.results) ? response.results : [];
  }

  async getVn(vnId: string): Promise<VndbVn> {
    const id = vnId.trim();
    if (!VNDB_VN_ID_PATTERN.test(id)) {
      throw new ValidationError("VNDB 条目 ID 格式不正确，应类似 v12345");
    }
    const response = await this.request<VndbQueryResponse<VndbVn>>(
      "/vn",
      "POST",
      JSON.stringify({
        filters: ["id", "=", id],
        fields: VNDB_VN_FIELDS,
        results: 1,
      }),
      undefined,
    );
    const vn = response.results?.[0];
    if (!vn) throw new NotFoundError(`VNDB 中没有找到条目 ${id}`);
    return vn;
  }

  async getCharactersByVn(vnId: string): Promise<VndbCharacter[]> {
    const id = vnId.trim();
    if (!VNDB_VN_ID_PATTERN.test(id)) {
      throw new ValidationError("VNDB 条目 ID 格式不正确，应类似 v12345");
    }
    const filters = [
      "and",
      ["vn", "=", ["id", "=", id]],
      ["or", ["role", "=", "main"], ["role", "=", "primary"]],
    ];
    const characters: VndbCharacter[] = [];
    for (let page = 1; page <= 50; page += 1) {
      const response = await this.request<VndbQueryResponse<VndbCharacter>>(
        "/character",
        "POST",
        JSON.stringify({
          filters,
          fields: VNDB_CHARACTER_FIELDS,
          results: 50,
          page,
        }),
        undefined,
      );
      if (Array.isArray(response.results)) characters.push(...response.results);
      if (!response.more) break;
    }
    return characters;
  }

  async getUserEntry(
    userId: string,
    vnId: string,
    token?: string,
  ): Promise<VndbUserEntry | null> {
    const user = userId.trim();
    const id = vnId.trim();
    if (!VNDB_USER_ID_PATTERN.test(user)) {
      throw new ValidationError("VNDB 用户 ID 格式不正确，应类似 u12345");
    }
    if (!VNDB_VN_ID_PATTERN.test(id)) {
      throw new ValidationError("VNDB 条目 ID 格式不正确，应类似 v12345");
    }
    const response = await this.request<VndbQueryResponse<VndbUserEntry>>(
      "/ulist",
      "POST",
      JSON.stringify({
        user,
        filters: ["id", "=", id],
        fields: VNDB_ULIST_FIELDS,
      }),
      token?.trim() || undefined,
    );
    return response.results?.[0] ?? null;
  }

  async updateUserEntry(
    vnId: string,
    token: string,
    patch: VndbCollectionPatch,
  ): Promise<void> {
    const id = vnId.trim();
    if (!VNDB_VN_ID_PATTERN.test(id)) {
      throw new ValidationError("VNDB 条目 ID 格式不正确，应类似 v12345");
    }
    const trimmedToken = token.trim();
    if (!trimmedToken) {
      throw new ValidationError("VNDB Token 不能为空");
    }
    const body = sanitizeVndbCollectionPatch(patch);
    await this.request<unknown>(
      `/ulist/${id}`,
      "PATCH",
      JSON.stringify(body),
      trimmedToken,
    );
  }

}
