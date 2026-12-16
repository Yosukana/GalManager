import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "../../src/errors";
import { GamesRepository } from "../../src/repositories/games";
import { LibraryRootsRepository } from "../../src/repositories/libraryRoots";
import {
  LibraryService,
  type LibraryServiceDependencies,
  type ScannedExecutable,
  type ScannedGame,
  type ScannedRoot,
} from "../../src/services/library";
import type { Game } from "../../src/types/domain";
import { windowsPathKey } from "../../src/utils/validation";
import {
  createMigratedDatabase,
  type TestDatabase,
} from "../helpers/testDatabase";

const NOW = "2026-01-01T00:00:00.000Z";
const ROOT = "E:\\Games";

function executable(
  path: string,
  sizeBytes = 100,
  auxiliary = false,
): ScannedExecutable {
  const parts = path.split("\\");
  return {
    path,
    fileName: parts[parts.length - 1] ?? path,
    sizeBytes,
    auxiliary,
  };
}

function game(
  directoryPath: string,
  exeCandidates: ScannedExecutable[] = [],
): ScannedGame {
  const parts = directoryPath.split("\\");
  return {
    directoryPath,
    folderName: parts[parts.length - 1] ?? directoryPath,
    exeCandidates,
  };
}

describe("LibraryService", () => {
  let database: TestDatabase;
  let games: GamesRepository;
  let roots: LibraryRootsRepository;
  let service: LibraryService;
  let scans: Map<string, ScannedRoot>;
  let watchCalls: string[][];
  let launchCalls: Array<{
    exePath: string;
    workingDir: string | null;
    launchArgs: string | null;
  }>;
  let openDirectoryCalls: string[];

  function setScan(
    path: string,
    scannedGames: ScannedGame[],
    accessible = true,
    error: string | null = null,
  ): void {
    scans.set(windowsPathKey(path), {
      path,
      accessible,
      error,
      games: scannedGames,
    });
  }

  beforeEach(async () => {
    database = await createMigratedDatabase();
    games = new GamesRepository(database.executor, () => NOW);
    roots = new LibraryRootsRepository(database.executor, () => NOW);
    scans = new Map();
    watchCalls = [];
    launchCalls = [];
    openDirectoryCalls = [];

    const dependencies: LibraryServiceDependencies = {
      games,
      roots,
      scan: async (paths) =>
        paths.map(
          (path) =>
            scans.get(windowsPathKey(path)) ?? {
              path,
              accessible: false,
              error: `库目录不存在：${path}`,
              games: [],
            },
        ),
      watch: async (paths) => {
        watchCalls.push(paths);
      },
      listExecutables: async (directory) => [
        executable(`${directory}\\Game.exe`),
      ],
      launch: async (exePath, workingDir, launchArgs) => {
        launchCalls.push({ exePath, workingDir, launchArgs });
        return 4242;
      },
      openDirectory: async (path) => {
        openDirectoryCalls.push(path);
      },
    };
    service = new LibraryService(dependencies);
  });

  afterEach(() => {
    database.cleanup();
  });

  it("binds a root, adds first-level folders and preserves a manual rename", async () => {
    setScan(ROOT, []);
    await service.addRoot("E:/Games/");
    expect((await roots.list()).map((root) => root.path)).toEqual([ROOT]);
    expect(await games.list()).toHaveLength(0);

    setScan(ROOT, [
      game(`${ROOT}\\Game A`, [executable(`${ROOT}\\Game A\\GameA.exe`)]),
      game(`${ROOT}\\Game B`, [
        executable(`${ROOT}\\Game B\\日本語版.exe`, 300),
        executable(`${ROOT}\\Game B\\中文版.exe`, 200),
        executable(`${ROOT}\\Game B\\unins000.exe`, 10, true),
      ]),
    ]);

    const result = await service.sync();
    expect(result).toMatchObject({
      added: 2,
      removed: 0,
      updated: 0,
      errors: [],
    });

    const list = await games.list();
    expect(list.map((item) => item.displayTitle)).toEqual(["Game A", "Game B"]);

    const gameA = list.find((item) => item.displayTitle === "Game A");
    const gameB = list.find((item) => item.displayTitle === "Game B");
    expect(gameA?.exePath).toBe(`${ROOT}\\Game A\\GameA.exe`);
    expect(gameA?.workingDir).toBe(`${ROOT}\\Game A`);
    expect(gameB?.exePath).toBeNull();

    const detailA = await games.get(gameA?.id ?? "");
    expect(detailA?.titles).toContainEqual({
      gameId: gameA?.id,
      kind: "folder",
      language: "",
      title: "Game A",
    });

    await games.update(gameA?.id ?? "", { displayTitle: "My Renamed Game" });

    setScan(ROOT, [
      game(`${ROOT}\\Game A`, [executable(`${ROOT}\\Game A\\GameA.exe`)]),
      game(`${ROOT}\\Game B`, [executable(`${ROOT}\\Game B\\中文版.exe`)]),
      game(`${ROOT}\\Game C`, [
        executable(`${ROOT}\\Game C\\setup.exe`, 10, true),
        executable(`${ROOT}\\Game C\\GameC.exe`, 500),
      ]),
    ]);
    const second = await service.sync();
    expect(second).toMatchObject({ added: 1, removed: 0, errors: [] });

    const after = await games.list();
    expect(after.map((item) => item.displayTitle)).toContain("My Renamed Game");
    expect(after.map((item) => item.displayTitle)).not.toContain("Game A");
    expect(after.find((item) => item.displayTitle === "Game C")?.exePath).toBe(
      `${ROOT}\\Game C\\GameC.exe`,
    );
  });

  it("fills a missing executable once a single likely candidate appears", async () => {
    setScan(ROOT, []);
    await service.addRoot(ROOT);
    setScan(ROOT, [
      game(`${ROOT}\\Ambiguous`, [
        executable(`${ROOT}\\Ambiguous\\jp.exe`),
        executable(`${ROOT}\\Ambiguous\\zh.exe`),
      ]),
    ]);
    await service.sync();

    let ambiguous = (await games.list())[0] as Game;
    expect(ambiguous.exePath).toBeNull();

    setScan(ROOT, [
      game(`${ROOT}\\Ambiguous`, [
        executable(`${ROOT}\\Ambiguous\\zh.exe`),
        executable(`${ROOT}\\Ambiguous\\unins000.exe`, 10, true),
      ]),
    ]);
    const result = await service.sync();
    expect(result.updated).toBe(1);
    ambiguous = (await games.list())[0] as Game;
    expect(ambiguous.exePath).toBe(`${ROOT}\\Ambiguous\\zh.exe`);
    expect(ambiguous.workingDir).toBe(`${ROOT}\\Ambiguous`);
  });

  it("removes games whose folders disappear", async () => {
    setScan(ROOT, []);
    await service.addRoot(ROOT);
    setScan(ROOT, [
      game(`${ROOT}\\One`, [executable(`${ROOT}\\One\\One.exe`)]),
      game(`${ROOT}\\Two`),
    ]);
    await service.sync();
    expect(await games.list()).toHaveLength(2);

    setScan(ROOT, []);
    const result = await service.sync();
    expect(result).toMatchObject({ added: 0, removed: 2, updated: 0 });
    expect(await games.list()).toHaveLength(0);
  });

  it("rejects equal or nested roots and clears games when a root is unbound", async () => {
    setScan(ROOT, []);
    await service.addRoot(ROOT);
    await expect(service.addRoot(`${ROOT}\\Nested`)).rejects.toBeInstanceOf(
      ConflictError,
    );
    await expect(service.addRoot("e:/games")).rejects.toBeInstanceOf(
      ConflictError,
    );
    await expect(service.addRoot("E:\\Missing")).rejects.toThrow("库目录不存在");

    setScan(ROOT, [game(`${ROOT}\\One`)]);
    await service.sync();
    await games.create({
      directoryPath: "F:\\Manual",
      displayTitle: "Manual Game",
    });

    const root = (await roots.list())[0];
    await service.removeRoot(root?.id ?? 0);

    expect(await roots.list()).toHaveLength(0);
    const remaining = await games.list();
    expect(remaining.map((item) => item.displayTitle)).toEqual(["Manual Game"]);
  });

  it("keeps games and reports errors while a bound root is unavailable", async () => {
    setScan(ROOT, []);
    await service.addRoot(ROOT);
    setScan(ROOT, [game(`${ROOT}\\One`)]);
    await service.sync();

    setScan(ROOT, [], false, "库目录不存在：E:\\Games");
    const result = await service.sync();
    expect(result.errors).toEqual(["库目录不存在：E:\\Games"]);
    expect(result.removed).toBe(0);
    expect(await games.list()).toHaveLength(1);
  });

  it("updates watchers, lists executables, launches and opens directories", async () => {
    setScan(ROOT, []);
    await service.addRoot(ROOT);
    await service.updateWatchers();
    expect(watchCalls[watchCalls.length - 1]).toEqual([ROOT]);

    const listed = await service.listExecutables("E:/Games/One/");
    expect(listed[0]?.path).toBe("E:\\Games\\One\\Game.exe");
    expect(listed[0]?.auxiliary).toBe(false);

    const gameWithoutExe = await games.create({
      directoryPath: `${ROOT}\\NoExe`,
      displayTitle: "NoExe",
    });
    await expect(service.launchGame(gameWithoutExe)).rejects.toThrow(
      "该游戏尚未指定启动文件",
    );

    const playable = await games.create({
      directoryPath: `${ROOT}\\One`,
      displayTitle: "One",
      exePath: `${ROOT}\\One\\One.exe`,
      launchArgs: "--windowed",
    });
    await expect(service.launchGame(playable)).resolves.toBe(4242);
    expect(launchCalls[launchCalls.length - 1]).toEqual({
      exePath: `${ROOT}\\One\\One.exe`,
      workingDir: `${ROOT}\\One`,
      launchArgs: "--windowed",
    });

    await service.openGameDirectory(playable);
    expect(openDirectoryCalls[openDirectoryCalls.length - 1]).toBe(`${ROOT}\\One`);
  });
});
