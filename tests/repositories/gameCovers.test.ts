import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ValidationError } from "../../src/errors";
import { GameCoversRepository } from "../../src/repositories/gameCovers";
import { GamesRepository } from "../../src/repositories/games";
import {
  createMigratedDatabase,
  type TestDatabase,
} from "../helpers/testDatabase";

const NOW = "2026-01-01T00:00:00.000Z";
const VNDB_COVER = "https://t.vndb.org/cv/06/109906.jpg";
const CUSTOM_COVER = "data:image/png;base64,AAAA";

describe("GameCoversRepository", () => {
  let database: TestDatabase;
  let games: GamesRepository;
  let covers: GameCoversRepository;

  beforeEach(async () => {
    database = await createMigratedDatabase();
    games = new GamesRepository(database.executor, () => NOW);
    covers = new GameCoversRepository(database.executor, () => NOW);
  });

  afterEach(() => {
    database.cleanup();
  });

  it("stores VNDB and custom covers and exposes the effective cover on games", async () => {
    const game = await games.create({
      directoryPath: "E:\\Games\\Cover",
      displayTitle: "Cover Game",
    });

    await covers.setVndb(game.id, VNDB_COVER);
    let detail = await games.get(game.id);
    expect(detail?.coverUrl).toBe(VNDB_COVER);
    expect(detail?.coverSource).toBe("vndb");

    await covers.set(game.id, "custom", CUSTOM_COVER);
    await covers.setVndb(game.id, "https://t.vndb.org/other.jpg");
    detail = await games.get(game.id);
    expect(detail?.coverUrl).toBe(CUSTOM_COVER);
    expect(detail?.coverSource).toBe("custom");

    await covers.remove(game.id);
    detail = await games.get(game.id);
    expect(detail?.coverUrl).toBeNull();
    expect(detail?.coverSource).toBeNull();
  });

  it("rejects unsupported cover URLs and removes covers with their game", async () => {
    const game = await games.create({
      directoryPath: "E:\\Games\\CoverRemove",
      displayTitle: "Cover Remove",
    });
    await expect(covers.set(game.id, "vndb", "javascript:alert(1)")).rejects.toBeInstanceOf(
      ValidationError,
    );
    await covers.set(game.id, "vndb", VNDB_COVER);
    await games.remove(game.id);
    expect(
      await database.executor.select<Array<{ count: number }>>(
        "SELECT COUNT(*) AS count FROM game_covers",
      ),
    ).toEqual([{ count: 0 }]);
  });
});
