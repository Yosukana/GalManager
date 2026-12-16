import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "../../src/errors";
import { ExternalLinksRepository } from "../../src/repositories/externalLinks";
import { GameCoversRepository } from "../../src/repositories/gameCovers";
import { GamesRepository } from "../../src/repositories/games";
import { LabelsRepository } from "../../src/repositories/labels";
import type { GameStatus } from "../../src/types/domain";
import {
  createMigratedDatabase,
  type TestDatabase,
} from "../helpers/testDatabase";

const NOW = "2026-01-01T00:00:00.000Z";

describe("GamesRepository", () => {
  let database: TestDatabase;
  let games: GamesRepository;
  let labels: LabelsRepository;

  beforeEach(async () => {
    database = await createMigratedDatabase();
    games = new GamesRepository(database.executor, () => NOW);
    labels = new LabelsRepository(database.executor);
  });

  afterEach(() => {
    database.cleanup();
  });

  it("creates a game with normalized paths, titles and labels", async () => {
    const label = await labels.create("Favorite", "#7c3aed");
    const game = await games.create({
      directoryPath: "E:/Galgame//Example/",
      displayTitle: "  Example Game  ",
      exePath: "E:/Galgame/Example/game.exe",
      status: 2,
      vote: 87,
      startDate: "2026-01-01",
      finishDate: "2026-02-01",
      playedMinutes: 1200,
      notes: "  note  ",
      ratingVndb: 8.5,
      titles: [
        { kind: "original", language: "ja", title: "サンプル" },
        { kind: "alias", title: "别名 100%" },
        { kind: "alias", title: "别名 100%" },
      ],
      labelIds: [label.id, label.id],
    });

    expect(game.id).toMatch(/^game_/);
    expect(game.directoryPath).toBe("E:\\Galgame\\Example");
    expect(game.exePath).toBe("E:\\Galgame\\Example\\game.exe");
    expect(game.displayTitle).toBe("Example Game");
    expect(game.status).toBe(2);
    expect(game.vote).toBe(87);
    expect(game.playedMinutes).toBe(1200);
    expect(game.notes).toBe("note");
    expect(game.addedAt).toBe(NOW);
    expect(game.updatedAt).toBe(NOW);
    expect(game.lastPlayedAt).toBeNull();
    expect(game.titles).toEqual([
      { gameId: game.id, kind: "alias", language: "", title: "别名 100%" },
      { gameId: game.id, kind: "original", language: "ja", title: "サンプル" },
    ]);
    expect(game.labels).toEqual([label]);
    expect(game.externalLinks).toEqual([]);
  });

  it("rejects duplicate directories and invalid input", async () => {
    await games.create({
      directoryPath: "E:/Galgame/Example",
      displayTitle: "Example",
    });
    await expect(
      games.create({
        directoryPath: "e:\\galgame\\EXAMPLE",
        displayTitle: "Duplicate",
      }),
    ).rejects.toBeInstanceOf(ConflictError);

    const invalidInputs = [
      () => games.create({ directoryPath: "", displayTitle: "Empty" }),
      () => games.create({ directoryPath: "E:\\Game", displayTitle: "" }),
      () =>
        games.create({
          directoryPath: "E:\\Game",
          displayTitle: "Bad status",
          status: 6 as unknown as GameStatus,
        }),
      () =>
        games.create({
          directoryPath: "E:\\Game",
          displayTitle: "Bad vote",
          vote: 101,
        }),
      () =>
        games.create({
          directoryPath: "E:\\Game",
          displayTitle: "Bad date",
          startDate: "2026/01/01",
        }),
      () =>
        games.create({
          directoryPath: "E:\\Game",
          displayTitle: "Missing label",
          labelIds: [9999],
        }),
      () =>
        games.create({
          directoryPath: "E:\\Game",
          displayTitle: "Bad title kind",
          titles: [{ kind: "bad" as never, title: "x" }],
        }),
    ];
    for (const attempt of invalidInputs) {
      await expect(attempt()).rejects.toBeInstanceOf(ValidationError);
    }
    expect(await games.list()).toHaveLength(1);
  });

  it("searches titles literally and filters by status and label", async () => {
    const labelA = await labels.create("Playing");
    const labelB = await labels.create("Done");
    const first = await games.create({
      directoryPath: "E:\\Games\\A",
      displayTitle: "100% Orange",
      status: 2,
      labelIds: [labelA.id],
    });
    const second = await games.create({
      directoryPath: "E:\\Games\\B",
      displayTitle: "100X Orange",
      status: 3,
      labelIds: [labelA.id],
    });
    const third = await games.create({
      directoryPath: "E:\\Games\\C",
      displayTitle: "Mirage",
      status: 2,
      titles: [{ kind: "alias", title: "100% Mirage" }],
      labelIds: [labelB.id],
    });

    const ids = (list: Array<{ id: string }>): string[] => list.map((item) => item.id);
    expect(ids(await games.list())).toEqual([first.id, second.id, third.id]);
    expect(ids(await games.list({ search: "100%" }))).toEqual([first.id, third.id]);
    expect(ids(await games.list({ search: "orange" }))).toEqual([first.id, second.id]);
    expect(ids(await games.list({ status: 2 }))).toEqual([first.id, third.id]);
    expect(ids(await games.list({ labelId: labelA.id }))).toEqual([
      first.id,
      second.id,
    ]);
    expect(ids(await games.list({ search: "orange", status: 2 }))).toEqual([
      first.id,
    ]);
    expect(
      ids(await games.list({ search: "100%", labelId: labelB.id, status: 2 })),
    ).toEqual([third.id]);
  });

  it("updates scalar fields and replaces titles and labels", async () => {
    const labelA = await labels.create("A");
    const labelB = await labels.create("B");
    const game = await games.create({
      directoryPath: "E:\\Games\\Update",
      displayTitle: "Before",
      status: 1,
      labelIds: [labelA.id],
    });

    const updated = await games.update(game.id, {
      displayTitle: "After",
      status: 3,
      vote: null,
      notes: "completed",
      lastPlayedAt: "2026-01-02T03:04:05.000Z",
      titles: [{ kind: "zh", title: "中文名" }],
      labelIds: [labelB.id],
    });
    expect(updated.displayTitle).toBe("After");
    expect(updated.status).toBe(3);
    expect(updated.vote).toBeNull();
    expect(updated.notes).toBe("completed");
    expect(updated.lastPlayedAt).toBe("2026-01-02T03:04:05.000Z");
    expect(updated.titles.map((title) => title.title)).toEqual(["中文名"]);
    expect(updated.labels.map((label) => label.name)).toEqual(["B"]);

    await expect(
      games.update(game.id, { status: 9 as unknown as GameStatus }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      games.update(game.id, { labelIds: [9999] }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect((await games.get(game.id))?.status).toBe(3);
    await expect(games.update("missing", { status: 2 })).rejects.toThrow(
      "游戏不存在",
    );
  });

  it("removes a game and its dependent rows", async () => {
    const label = await labels.create("Temporary");
    const game = await games.create({
      directoryPath: "E:\\Games\\Remove",
      displayTitle: "Removable",
      labelIds: [label.id],
    });
    const links = new ExternalLinksRepository(database.executor, () => NOW);
    await links.link(game.id, "vndb", "v123");

    await games.remove(game.id);
    expect(await games.get(game.id)).toBeNull();
    expect(await links.listByGame(game.id)).toEqual([]);
    expect(
      await database.executor.select<Array<{ count: number }>>(
        "SELECT COUNT(*) AS count FROM game_labels",
      ),
    ).toEqual([{ count: 0 }]);

    await labels.remove(label.id);
    expect(await labels.list()).toEqual([]);
  });

  it("sorts by title, status, vote and dates with nulls last", async () => {
    const a = await games.create({
      directoryPath: "E:\\Games\\SortA",
      displayTitle: "Alpha",
      status: 3,
      vote: 90,
      vndbAverage: 81,
      startDate: "2026-03-01",
      finishDate: "2026-04-01",
    });
    const b = await games.create({
      directoryPath: "E:\\Games\\SortB",
      displayTitle: "Beta",
      status: 1,
      vote: null,
      startDate: null,
      finishDate: null,
    });
    const c = await games.create({
      directoryPath: "E:\\Games\\SortC",
      displayTitle: "Gamma",
      status: 2,
      vote: 70,
      vndbAverage: 92,
      startDate: "2026-01-01",
      finishDate: "2026-05-01",
    });

    const ids = (list: Array<{ id: string }>): string[] => list.map((item) => item.id);
    expect(ids(await games.list({ sortBy: "title", sortDir: "desc" }))).toEqual([
      c.id,
      b.id,
      a.id,
    ]);
    expect(ids(await games.list({ sortBy: "status", sortDir: "asc" }))).toEqual([
      b.id,
      c.id,
      a.id,
    ]);
    expect(ids(await games.list({ sortBy: "vote", sortDir: "desc" }))).toEqual([
      a.id,
      c.id,
      b.id,
    ]);
    expect(ids(await games.list({ sortBy: "vote", sortDir: "asc" }))).toEqual([
      c.id,
      a.id,
      b.id,
    ]);
    expect(ids(await games.list({ sortBy: "startDate", sortDir: "desc" }))).toEqual([
      a.id,
      c.id,
      b.id,
    ]);
    expect(ids(await games.list({ sortBy: "finishDate", sortDir: "asc" }))).toEqual([
      a.id,
      c.id,
      b.id,
    ]);
    expect(ids(await games.list({ sortBy: "vndbAverage", sortDir: "desc" }))).toEqual([
      c.id,
      a.id,
      b.id,
    ]);
    expect(ids(await games.list({ sortBy: "vndbAverage", sortDir: "asc" }))).toEqual([
      a.id,
      c.id,
      b.id,
    ]);
    await expect(
      games.list({ sortBy: "bad" as never }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("paginates games and includes covers in list results", async () => {
    const covers = new GameCoversRepository(database.executor, () => NOW);
    const created = [];
    for (const title of ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"]) {
      created.push(
        await games.create({
          directoryPath: `E:\\Games\\${title}`,
          displayTitle: title,
        }),
      );
    }
    await covers.set(created[0].id, "vndb", "https://t.vndb.org/cover.jpg");

    const first = await games.listPage({ page: 1, pageSize: 2 });
    expect(first.total).toBe(5);
    expect(first.page).toBe(1);
    expect(first.items.map((item) => item.displayTitle)).toEqual(["Alpha", "Beta"]);
    expect(first.items[0].coverUrl).toBe("https://t.vndb.org/cover.jpg");

    const second = await games.listPage({ page: 2, pageSize: 2 });
    expect(second.items.map((item) => item.displayTitle)).toEqual(["Delta", "Epsilon"]);

    const third = await games.listPage({ page: 3, pageSize: 2 });
    expect(third.items.map((item) => item.displayTitle)).toEqual(["Gamma"]);

    const searched = await games.listPage({ search: "amm", page: 1, pageSize: 2 });
    expect(searched.total).toBe(1);
    expect(searched.items[0].displayTitle).toBe("Gamma");

    await expect(games.listPage({ page: 0 })).rejects.toBeInstanceOf(ValidationError);
    await expect(games.listPage({ pageSize: 101 })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("returns the most recently played game with its cover", async () => {
    const covers = new GameCoversRepository(database.executor, () => NOW);
    const first = await games.create({
      directoryPath: "E:\\Games\\RecentA",
      displayTitle: "Recent A",
    });
    const second = await games.create({
      directoryPath: "E:\\Games\\RecentB",
      displayTitle: "Recent B",
    });

    expect(await games.getRecentlyPlayed()).toBeNull();

    await games.update(first.id, {
      lastPlayedAt: "2026-01-02T03:04:05.000Z",
    });
    expect((await games.getRecentlyPlayed())?.id).toBe(first.id);

    await games.update(second.id, {
      lastPlayedAt: "2026-01-03T03:04:05.000Z",
    });
    await covers.set(second.id, "vndb", "https://t.vndb.org/cover.jpg");

    const recent = await games.getRecentlyPlayed();
    expect(recent?.id).toBe(second.id);
    expect(recent?.displayTitle).toBe("Recent B");
    expect(recent?.coverUrl).toBe("https://t.vndb.org/cover.jpg");
  });
});
