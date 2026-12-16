import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, NotFoundError, ValidationError } from "../../src/errors";
import { ExternalLinksRepository } from "../../src/repositories/externalLinks";
import { GamesRepository } from "../../src/repositories/games";
import type { LinkProvider } from "../../src/types/domain";
import {
  createMigratedDatabase,
  type TestDatabase,
} from "../helpers/testDatabase";

const NOW = "2026-01-01T00:00:00.000Z";

describe("ExternalLinksRepository", () => {
  let database: TestDatabase;
  let games: GamesRepository;
  let links: ExternalLinksRepository;

  beforeEach(async () => {
    database = await createMigratedDatabase();
    games = new GamesRepository(database.executor, () => NOW);
    links = new ExternalLinksRepository(database.executor, () => NOW);
  });

  afterEach(() => {
    database.cleanup();
  });

  it("links, finds, updates and unlinks provider records", async () => {
    const first = await games.create({
      directoryPath: "E:\\Games\\One",
      displayTitle: "One",
    });
    const second = await games.create({
      directoryPath: "E:\\Games\\Two",
      displayTitle: "Two",
    });

    const link = await links.link(first.id, "vndb", "v123", {
      matchedTitle: "One",
      url: "https://vndb.org/v123",
    });
    expect(link).toEqual({
      gameId: first.id,
      provider: "vndb",
      externalId: "v123",
      matchedTitle: "One",
      url: "https://vndb.org/v123",
      linkedAt: NOW,
    });
    expect(await links.findByExternalId("vndb", "v123")).toEqual(link);

    await links.link(first.id, "vndb", "v124", { matchedTitle: "Renamed" });
    expect(await links.findByExternalId("vndb", "v123")).toBeNull();
    expect((await links.findByExternalId("vndb", "v124"))?.matchedTitle).toBe(
      "Renamed",
    );
    await links.link(second.id, "bangumi", "b456");
    expect((await links.listByGame(second.id)).map((item) => item.provider)).toEqual([
      "bangumi",
    ]);

    await expect(links.link(second.id, "vndb", "v124")).rejects.toBeInstanceOf(
      ConflictError,
    );
    await links.unlink(first.id, "vndb");
    expect((await links.listByGame(first.id))).toEqual([]);
  });

  it("validates providers, URLs, ids and game existence", async () => {
    const game = await games.create({
      directoryPath: "E:\\Games\\Validation",
      displayTitle: "Validation",
    });
    await expect(
      links.link(game.id, "vndb", "   "),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      links.link(game.id, "vndb" as LinkProvider, "v1", { url: "ftp://example" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      links.link(game.id, "unknown" as LinkProvider, "v1"),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(links.link("missing", "vndb", "v1")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
