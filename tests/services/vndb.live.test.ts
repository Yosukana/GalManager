import { describe, expect, it } from "vitest";
import { VndbClient } from "../../src/services/vndbClient";

const token = process.env.VNDB_LIVE_TOKEN?.trim();
const userId = process.env.VNDB_LIVE_USER_ID?.trim();
const vnId = process.env.VNDB_LIVE_VN_ID?.trim();
const searchQuery = process.env.VNDB_LIVE_SEARCH?.trim() || "Sample";

describe.skipIf(!token || !userId || !vnId)("VNDB live read-only API", () => {
  it(
    "reads auth info, a VN, a search result and the user entry",
    async () => {
      const client = new VndbClient({ minIntervalMs: 600 });
      const liveToken = token!;
      const liveUserId = userId!;
      const liveVnId = vnId!;

      const info = await client.authInfo(liveToken);
      expect(info.id).toMatch(/^u\d+$/);
      expect(info.permissions).toContain("listread");

      const vn = await client.getVn(liveVnId);
      expect(vn.id).toBe(liveVnId);
      expect(vn.title.length).toBeGreaterThan(0);
      expect(vn.titles.length).toBeGreaterThan(0);

      const results = await client.searchVns(searchQuery, 3);
      expect(results.length).toBeGreaterThan(0);

      const entry = await client.getUserEntry(liveUserId, liveVnId, liveToken);
      expect(entry === null || entry.id === liveVnId).toBe(true);
    },
    60_000,
  );
});
