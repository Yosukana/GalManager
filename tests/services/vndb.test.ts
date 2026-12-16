import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError, ValidationError } from "../../src/errors";
import { CharactersRepository } from "../../src/repositories/characters";
import { ExternalLinksRepository } from "../../src/repositories/externalLinks";
import { GamesRepository } from "../../src/repositories/games";
import { ProviderCacheRepository } from "../../src/repositories/providerCache";
import { SettingsRepository } from "../../src/repositories/settings";
import { SETTING_KEYS } from "../../src/services/settingsKeys";
import { VndbService } from "../../src/services/vndb";
import type { GameDetail } from "../../src/types/domain";
import type {
  VndbAuthInfo,
  VndbCharacter,
  VndbCollectionPatch,
  VndbUserEntry,
  VndbVn,
  VndbVnSummary,
} from "../../src/types/vndb";
import {
  createMigratedDatabase,
  type TestDatabase,
} from "../helpers/testDatabase";

const VN: VndbVn = {
  id: "v9001",
  title: "Sample Visual Novel",
  alttitle: "サンプルノベル",
  released: "2020-01-15",
  rating: 75.5,
  votecount: 42,
  image: { url: "https://example.test/cover.jpg", dims: [500, 709] },
  titles: [
    {
      lang: "ja",
      title: "サンプルノベル",
      latin: "Sample Visual Novel",
      official: true,
      main: true,
    },
    {
      lang: "zh-Hans",
      title: "示例视觉小说",
      latin: null,
      official: false,
      main: false,
    },
    {
      lang: "en",
      title: "Sample Visual Novel EN",
      latin: null,
      official: false,
      main: false,
    },
  ],
  aliases: ["SVN"],
  olang: "ja",
  devstatus: 0,
  languages: ["ja", "zh-Hans"],
  platforms: ["win", "web"],
  length: 2,
  length_minutes: 2832,
  length_votes: 100,
  average: 74.5,
  developers: [{ id: "p1", name: "Example Studio", original: "サンプルスタジオ" }],
  extlinks: [{ url: "https://example.com", label: "官网" }],
};

const ENTRY: VndbUserEntry = {
  id: "v9001",
  added: 1700000000,
  voted: 1700000000,
  lastmod: 1700000000,
  vote: 80,
  started: "2020-02-01",
  finished: "2020-02-10",
  notes: "示例备注",
  labels: [{ id: 2, label: "Finished" }],
};

const AUTH_INFO: VndbAuthInfo = {
  id: "u9001",
  username: "sample_user",
  permissions: ["listread"],
};

function createApiMock() {
  return {
    authInfo: vi.fn<(token: string) => Promise<VndbAuthInfo>>(async () => AUTH_INFO),
    searchVns: vi.fn<(query: string, limit?: number) => Promise<VndbVnSummary[]>>(
      async () => [VN],
    ),
    getVn: vi.fn<(vnId: string) => Promise<VndbVn>>(async () => VN),
    getCharactersByVn: vi.fn<(vnId: string) => Promise<VndbCharacter[]>>(
      async () => [],
    ),
    getUserEntry: vi.fn<
      (userId: string, vnId: string, token?: string) => Promise<VndbUserEntry | null>
    >(async () => ENTRY),
    updateUserEntry: vi.fn<
      (vnId: string, token: string, patch: VndbCollectionPatch) => Promise<void>
    >(async () => undefined),
  };
}

describe("VndbService", () => {
  let database: TestDatabase;
  let games: GamesRepository;
  let links: ExternalLinksRepository;
  let settings: SettingsRepository;
  let cache: ProviderCacheRepository;
  let characters: CharactersRepository;
  let game: GameDetail;
  let now: Date;
  let api: ReturnType<typeof createApiMock>;
  let service: VndbService;

  beforeEach(async () => {
    database = await createMigratedDatabase();
    const timestamp = () => "2026-01-01T00:00:00.000Z";
    games = new GamesRepository(database.executor, timestamp);
    links = new ExternalLinksRepository(database.executor, timestamp);
    settings = new SettingsRepository(database.executor, timestamp);
    cache = new ProviderCacheRepository(database.executor);
    characters = new CharactersRepository(database.executor, timestamp);
    game = await games.create({
      directoryPath: "E:\\Games\\SampleVN",
      displayTitle: "Sample VN",
    });
    now = new Date("2026-01-01T00:00:00.000Z");
    api = createApiMock();
    service = new VndbService({
      cache,
      links,
      games,
      characters,
      settings,
      getToken: async () => "test-token",
      client: api,
      now: () => now,
    });
  });

  afterEach(() => {
    database.cleanup();
  });

  it("links an entry, updates the local rating and reuses cached reads", async () => {
    await settings.set(SETTING_KEYS.vndbUserId, "u9001");
    const detail = await service.linkGame(game.id, "v9001");

    expect(detail.externalLinks).toEqual([
      expect.objectContaining({
        gameId: game.id,
        provider: "vndb",
        externalId: "v9001",
        matchedTitle: VN.title,
        url: "https://vndb.org/v9001",
      }),
    ]);
    expect(detail.ratingVndb).toBe(75.5);
    expect(detail.vndbAverage).toBe(74.5);
    expect(detail.vndbTitleOriginal).toBe("サンプルノベル");
    expect(detail.vndbTitleZhHans).toBe("示例视觉小说");
    expect(detail.vndbTitleEn).toBe("Sample Visual Novel EN");
    expect(api.getVn).toHaveBeenCalledWith("v9001");
    expect(api.getVn).toHaveBeenCalledTimes(1);

    const cachedVn = await service.getGameVn(game.id);
    expect(cachedVn.fromCache).toBe(true);
    expect(cachedVn.data.id).toBe("v9001");
    expect(api.getVn).toHaveBeenCalledTimes(1);

    const firstEntry = await service.getGameUserEntry(game.id);
    expect(firstEntry.fromCache).toBe(false);
    expect(firstEntry.data?.vote).toBe(80);
    expect(api.getUserEntry).toHaveBeenCalledWith(
      "u9001",
      "v9001",
      "test-token",
    );

    const secondEntry = await service.getGameUserEntry(game.id);
    expect(secondEntry.fromCache).toBe(true);
    expect(api.getUserEntry).toHaveBeenCalledTimes(1);

    now = new Date(now.getTime() + 6 * 60 * 1000);
    await service.getGameUserEntry(game.id);
    expect(api.getUserEntry).toHaveBeenCalledTimes(2);
  });

  it("resolves the user id from authinfo when only a token is available", async () => {
    api.getUserEntry.mockResolvedValueOnce(null);
    const result = await service.getUserEntry("v9001");

    expect(result.data).toBeNull();
    expect(api.authInfo).toHaveBeenCalledWith("test-token");
    expect(api.getUserEntry).toHaveBeenCalledWith(
      "u9001",
      "v9001",
      "test-token",
    );
  });

  it("reports missing credentials and delegates search", async () => {
    await settings.set(SETTING_KEYS.vndbUserId, "");
    const noTokenService = new VndbService({
      cache,
      links,
      games,
      characters,
      settings,
      getToken: async () => null,
      client: api,
      now: () => now,
    });
    await expect(noTokenService.getUserEntry("v9001")).rejects.toBeInstanceOf(
      ValidationError,
    );

    await expect(service.search("Sample")).resolves.toEqual([VN]);
    expect(api.searchVns).toHaveBeenCalledWith("Sample");
  });

  it("falls back to stale cache when a forced refresh fails", async () => {
    await settings.set(SETTING_KEYS.vndbUserId, "u9001");
    await service.linkGame(game.id, "v9001");
    now = new Date(now.getTime() + 25 * 60 * 60 * 1000);
    api.getVn.mockRejectedValueOnce(new Error("offline"));

    const result = await service.getGameVn(game.id, { force: true });
    expect(result.fromCache).toBe(true);
    expect(result.data.title).toBe(VN.title);
    expect(result.warning).toContain("刷新失败");
  });

  it("unlinks a game without touching files and requires a link for game reads", async () => {
    await expect(service.getGameVn(game.id)).rejects.toBeInstanceOf(NotFoundError);

    await service.linkGame(game.id, "v9001");
    const detail = await service.unlinkGame(game.id);
    expect(detail.externalLinks).toEqual([]);
    await expect(service.getGameVn(game.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("fills unknown collection fields from VNDB before pushing and lets local values win", async () => {
    await settings.set(SETTING_KEYS.vndbUserId, "u9001");
    await service.linkGame(game.id, "v9001");
    await games.update(game.id, {
      status: 2,
      vote: 88,
      startDate: "2026-01-02",
      finishDate: null,
      notes: "  本地备注  ",
    });

    const result = await service.pushGame(game.id);
    expect(api.updateUserEntry).toHaveBeenCalledWith(
      "v9001",
      "test-token",
      {
        vote: 88,
        started: "2026-01-02",
        finished: "2020-02-10",
        notes: "本地备注",
        labels_set: [1],
        labels_unset: [2, 3, 4, 5],
      },
    );
    expect(api.getUserEntry).toHaveBeenCalledTimes(2);
    expect(result?.synced).toBe(true);
    expect(result?.updated).toBe(true);
    expect(result?.entry?.fromCache).toBe(false);
    expect(result?.game.status).toBe(2);
    expect(result?.game.vote).toBe(88);
    expect(result?.game.finishDate).toBe("2020-02-10");
  });

  it("only sends the selected collection fields after merging unknown fields", async () => {
    await service.linkGame(game.id, "v9001");
    await games.update(game.id, { vote: 95, notes: "  本地备注  " });

    await service.pushGame(game.id);
    expect(api.updateUserEntry).toHaveBeenLastCalledWith("v9001", "test-token", {
      vote: 95,
      started: "2020-02-01",
      finished: "2020-02-10",
      notes: "本地备注",
      labels_set: [2],
      labels_unset: [1, 3, 4, 5],
    });

    api.updateUserEntry.mockClear();
    await service.pushGame(game.id, ["vote", "notes"]);
    expect(api.updateUserEntry).toHaveBeenCalledWith("v9001", "test-token", {
      vote: 95,
      notes: "本地备注",
    });
  });

  it("skips the PATCH when every local field is unknown and the account has no entry", async () => {
    await settings.set(SETTING_KEYS.vndbUserId, "u9001");
    await service.linkGame(game.id, "v9001");
    api.getUserEntry.mockResolvedValueOnce(null);

    const result = await service.pushGame(game.id);
    expect(api.updateUserEntry).not.toHaveBeenCalled();
    expect(api.getUserEntry).toHaveBeenCalledTimes(1);
    expect(result?.synced).toBe(true);
    expect(result?.updated).toBe(false);
  });

  it("merges the account entry into unknown fields without overwriting local values", async () => {
    await settings.set(SETTING_KEYS.vndbUserId, "u9001");
    await service.linkGame(game.id, "v9001");
    await games.update(game.id, { notes: "本地备注" });

    const result = await service.mergeCollectionFromCloud(game.id);
    expect(api.updateUserEntry).not.toHaveBeenCalled();
    expect(result.mergedFields).toEqual(
      expect.arrayContaining(["status", "vote", "startDate", "finishDate"]),
    );
    expect(result.mergedFields).not.toContain("notes");
    expect(result.game.status).toBe(3);
    expect(result.game.vote).toBe(80);
    expect(result.game.startDate).toBe("2020-02-01");
    expect(result.game.finishDate).toBe("2020-02-10");
    expect(result.game.notes).toBe("本地备注");
  });

  it("requires a token and returns null when the game is not linked", async () => {
    await expect(service.pushGame(game.id)).resolves.toBeNull();

    await service.linkGame(game.id, "v9001");
    const noTokenService = new VndbService({
      cache,
      links,
      games,
      characters,
      settings,
      getToken: async () => null,
      client: api,
      now: () => now,
    });
    await expect(noTokenService.pushGame(game.id)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("keeps the stale cache and a warning when refreshing after a write fails", async () => {
    await settings.set(SETTING_KEYS.vndbUserId, "u9001");
    await service.linkGame(game.id, "v9001");
    await games.update(game.id, { vote: 90 });
    api.getUserEntry.mockResolvedValueOnce(ENTRY);
    api.getUserEntry.mockRejectedValueOnce(new Error("offline"));

    const result = await service.pushGame(game.id, ["vote"]);
    expect(api.updateUserEntry).toHaveBeenCalledWith("v9001", "test-token", {
      vote: 90,
    });
    expect(result?.entry?.fromCache).toBe(true);
    expect(result?.updated).toBe(true);
    expect(result?.warning).toContain("刷新失败");
  });

  it("fetches, caches and stores main/primary characters for a linked game", async () => {
    await settings.set(SETTING_KEYS.vndbUserId, "u9001");
    api.getVn.mockResolvedValue({
      ...VN,
      va: [
        {
          character: { id: "c1001" },
          staff: { id: "s1", name: "Example Voice", original: "サンプル声優" },
        },
        {
          character: { id: "c1" },
          staff: { id: "s2", name: "Other VA", original: null },
        },
      ],
    });
    api.getCharactersByVn.mockResolvedValue([
      {
        id: "c1001",
        name: "Aoi Example",
        original: "サンプル アオイ",
        aliases: ["Sample Alias"],
        image: { url: "https://example.test/character.jpg" },
        blood_type: null,
        height: null,
        weight: null,
        bust: null,
        waist: null,
        hips: null,
        cup: null,
        age: null,
        birthday: [2, 1],
        sex: ["f", "f"],
        gender: ["f", "f"],
        vns: [
          { id: "v9001", role: "primary", spoiler: 0 },
          { id: "v9001", role: "main", spoiler: 1 },
        ],
      },
      {
        id: "c2",
        name: "Side Character",
        original: null,
        aliases: [],
        image: null,
        blood_type: null,
        height: null,
        weight: null,
        bust: null,
        waist: null,
        hips: null,
        cup: null,
        age: null,
        birthday: null,
        sex: null,
        gender: null,
        vns: [{ id: "v9001", role: "side", spoiler: 0 }],
      },
    ]);
    await service.linkGame(game.id, "v9001");

    const result = await service.getGameCharacters(game.id);
    expect(api.getCharactersByVn).toHaveBeenCalledWith("v9001");
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      vndbId: "c1001",
      name: "Aoi Example",
      role: "main",
      spoiler: 1,
      voiceActors: [
        { id: "s1", name: "Example Voice", original: "サンプル声優" },
      ],
    });

    const cached = await service.getGameCharacters(game.id);
    expect(cached.fromCache).toBe(true);
    expect(api.getCharactersByVn).toHaveBeenCalledTimes(1);

    await service.unlinkGame(game.id);
    expect(await characters.listByGame(game.id)).toEqual([]);
  });

});
