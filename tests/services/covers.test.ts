import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ValidationError } from "../../src/errors";
import { CharactersRepository } from "../../src/repositories/characters";
import { ExternalLinksRepository } from "../../src/repositories/externalLinks";
import { GameCoversRepository } from "../../src/repositories/gameCovers";
import { GamesRepository } from "../../src/repositories/games";
import { ProviderCacheRepository } from "../../src/repositories/providerCache";
import { SettingsRepository } from "../../src/repositories/settings";
import { CoverService } from "../../src/services/covers";
import { VndbService } from "../../src/services/vndb";
import type { VndbApi } from "../../src/services/vndbClient";
import type { VndbVn } from "../../src/types/vndb";
import {
  createMigratedDatabase,
  type TestDatabase,
} from "../helpers/testDatabase";

const VN = {
  id: "v1",
  title: "Cover VN",
  image: { url: "https://t.vndb.org/v1.jpg" },
} as VndbVn;

const DATA_URL = "data:image/png;base64,AAAA";

describe("CoverService", () => {
  let database: TestDatabase;
  let games: GamesRepository;
  let covers: GameCoversRepository;
  let vndb: VndbService;
  let readImageFile: ReturnType<typeof vi.fn<(path: string) => Promise<string>>>;
  let service: CoverService;

  beforeEach(async () => {
    database = await createMigratedDatabase();
    const now = () => "2026-01-01T00:00:00.000Z";
    games = new GamesRepository(database.executor, now);
    covers = new GameCoversRepository(database.executor, now);
    const api: VndbApi = {
      authInfo: vi.fn(),
      searchVns: vi.fn(),
      getVn: vi.fn(async () => VN),
      getCharactersByVn: vi.fn(async () => []),
      getUserEntry: vi.fn(async () => null),
      updateUserEntry: vi.fn(async () => undefined),
    };
    vndb = new VndbService({
      cache: new ProviderCacheRepository(database.executor),
      links: new ExternalLinksRepository(database.executor, now),
      games,
      characters: new CharactersRepository(database.executor, now),
      covers,
      settings: new SettingsRepository(database.executor, now),
      getToken: async () => "test-token",
      client: api,
    });
    readImageFile = vi.fn<(path: string) => Promise<string>>(async () => DATA_URL);
    service = new CoverService({ games, covers, vndb, readImageFile });
  });

  afterEach(() => {
    database.cleanup();
  });

  it("sets a custom cover and restores the VNDB cover on demand", async () => {
    const game = await games.create({
      directoryPath: "E:\\Games\\CoverService",
      displayTitle: "Cover Service",
    });
    await vndb.linkGame(game.id, "v1");
    expect((await games.get(game.id))?.coverUrl).toBe("https://t.vndb.org/v1.jpg");

    const custom = await service.setCustomCover(game.id, "C:\\cover.png");
    expect(readImageFile).toHaveBeenCalledWith("C:\\cover.png");
    expect(custom.coverUrl).toBe(DATA_URL);
    expect(custom.coverSource).toBe("custom");

    const restored = await service.restoreVndbCover(game.id);
    expect(restored.coverUrl).toBe("https://t.vndb.org/v1.jpg");
    expect(restored.coverSource).toBe("vndb");
  });

  it("rejects unreadable images and restoring without a VNDB link", async () => {
    const game = await games.create({
      directoryPath: "E:\\Games\\CoverErrors",
      displayTitle: "Cover Errors",
    });
    readImageFile.mockResolvedValueOnce("data:text/plain;base64,AAAA");
    await expect(
      service.setCustomCover(game.id, "C:\\note.txt"),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(service.restoreVndbCover(game.id)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});
