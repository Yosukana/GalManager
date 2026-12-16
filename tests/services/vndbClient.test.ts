import { describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "../../src/errors";
import {
  VndbClient,
  type VndbClientOptions,
} from "../../src/services/vndbClient";
import type { VndbVnSummary } from "../../src/types/vndb";

interface FetchCall {
  url: string;
  init?: RequestInit;
}

const SUMMARY: VndbVnSummary = {
  id: "v9001",
  title: "Sample Visual Novel",
  alttitle: "サンプルノベル",
  released: "2020-01-15",
  rating: 75.5,
  votecount: 42,
  image: { url: "https://example.test/cover.jpg" },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createClient(
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response>,
  options: VndbClientOptions = {},
): VndbClient {
  return new VndbClient({
    fetchImpl,
    minIntervalMs: 0,
    retryDelayMs: 0,
    sleep: async () => undefined,
    ...options,
  });
}

describe("VndbClient", () => {
  it("searches with a search filter and parses results", async () => {
    const calls: FetchCall[] = [];
    const client = createClient(async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({ results: [SUMMARY] });
    });

    const results = await client.searchVns("Sample", 5);
    expect(results).toEqual([SUMMARY]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.vndb.org/kana/vn");
    expect(calls[0]?.init?.method).toBe("POST");
    const body = JSON.parse(String(calls[0]?.init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      filters: ["search", "=", "Sample"],
      results: 5,
    });
    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers.Authorization).toBeUndefined();
  });

  it("fetches a VN by id and rejects an empty result", async () => {
    const calls: FetchCall[] = [];
    const client = createClient(async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({ results: [] });
    });

    await expect(client.getVn("v9001")).rejects.toBeInstanceOf(NotFoundError);
    const body = JSON.parse(String(calls[0]?.init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ filters: ["id", "=", "v9001"], results: 1 });
    expect(String(body.fields)).toContain("va{character{id}, staff{id, name, original}}");
    expect(String(body.fields)).not.toContain("tags{");
    expect(String(body.fields)).not.toContain("description");
    expect(String(body.fields)).toContain("length_minutes");
  });

  it("sends Authorization only when a token is provided and supports an empty ulist result", async () => {
    const calls: FetchCall[] = [];
    const client = createClient(async (url, init) => {
      calls.push({ url, init });
      return jsonResponse({ results: [] });
    });

    await expect(client.getUserEntry("u9001", "v9001")).resolves.toBeNull();
    const headersWithoutToken = calls[0]?.init?.headers as Record<string, string>;
    expect(headersWithoutToken.Authorization).toBeUndefined();
    const body = JSON.parse(String(calls[0]?.init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      user: "u9001",
      filters: ["id", "=", "v9001"],
    });
    expect(String(body.fields)).toContain("labels{id, label}");
    expect(String(body.fields)).not.toContain("private");

    await client.getUserEntry("u9001", "v9001", " token ");
    const headersWithToken = calls[1]?.init?.headers as Record<string, string>;
    expect(headersWithToken.Authorization).toBe("Token token");
  });

  it("maps authentication errors and retries a 429 response", async () => {
    const failing = createClient(async () =>
      jsonResponse({ message: "invalid token" }, 401),
    );
    await expect(failing.authInfo("bad")).rejects.toMatchObject({
      name: "VndbApiError",
      status: 401,
      message: "VNDB Token 无效或已失效",
    });

    let attempts = 0;
    const retrying = createClient(async () => {
      attempts += 1;
      return attempts === 1
        ? jsonResponse({ message: "rate limited" }, 429)
        : jsonResponse({
            id: "u9001",
            username: "tester",
            permissions: ["listread"],
          });
    });
    await expect(retrying.authInfo("token")).resolves.toMatchObject({
      id: "u9001",
    });
    expect(attempts).toBe(2);
  });

  it("wraps network failures and rejects invalid input before sending", async () => {
    const client = createClient(async () => {
      throw new TypeError("network down");
    });
    await expect(client.searchVns("Sample")).rejects.toMatchObject({
      name: "VndbApiError",
      status: 0,
    });

    let requestCount = 0;
    const validating = createClient(async () => {
      requestCount += 1;
      return jsonResponse({ results: [] });
    });
    await expect(validating.searchVns("   ")).rejects.toBeInstanceOf(ValidationError);
    await expect(validating.getVn("not-an-id")).rejects.toBeInstanceOf(ValidationError);
    await expect(validating.getUserEntry("x1", "v1")).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(requestCount).toBe(0);
  });

  it("patches a user list entry with a token and validated payload", async () => {
    const calls: Array<{
      vnId: string;
      token: string;
      body: Record<string, unknown>;
    }> = [];
    const client = createClient(
      async () => {
        throw new Error("PATCH must not use browser fetch");
      },
      {
        patchImpl: async (vnId, token, body) => {
          calls.push({ vnId, token, body: body as Record<string, unknown> });
        },
      },
    );

    await client.updateUserEntry("v9001", " token ", {
      vote: 90,
      labels_set: [3],
      labels_unset: [1, 2, 4, 5],
    });
    expect(calls).toEqual([
      {
        vnId: "v9001",
        token: "token",
        body: {
          vote: 90,
          labels_set: [3],
          labels_unset: [1, 2, 4, 5],
        },
      },
    ]);

    let invalidRequests = 0;
    const validating = createClient(
      async () => {
        throw new Error("PATCH must not use browser fetch");
      },
      {
        patchImpl: async () => {
          invalidRequests += 1;
        },
      },
    );
    await expect(validating.updateUserEntry("bad-id", "token", { vote: 80 }))
      .rejects.toBeInstanceOf(ValidationError);
    await expect(validating.updateUserEntry("v1", " ", { vote: 80 }))
      .rejects.toBeInstanceOf(ValidationError);
    await expect(validating.updateUserEntry("v1", "token", { vote: 5 }))
      .rejects.toBeInstanceOf(ValidationError);
    await expect(validating.updateUserEntry("v1", "token", { labels_set: [7] }))
      .rejects.toBeInstanceOf(ValidationError);
    expect(invalidRequests).toBe(0);
  });

  it("maps patch transport failures into VndbApiError", async () => {
    const client = createClient(
      async () => {
        throw new Error("PATCH must not use browser fetch");
      },
      {
        patchImpl: async () => {
          throw { status: 401, message: "invalid token" };
        },
      },
    );
    await expect(client.updateUserEntry("v9001", "token", { vote: 80 }))
      .rejects.toMatchObject({
        name: "VndbApiError",
        status: 401,
        message: "VNDB Token 无效或已失效",
      });
  });

});
