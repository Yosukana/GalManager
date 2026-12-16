import { ConflictError, NotFoundError } from "../errors";
import type { GamesRepository } from "../repositories/games";
import type { LibraryRootsRepository } from "../repositories/libraryRoots";
import type { Game, LibraryRoot } from "../types/domain";
import {
  getParentWindowsPath,
  isWindowsPathInside,
  normalizeWindowsPath,
  windowsPathKey,
} from "../utils/validation";

export interface ScannedExecutable {
  path: string;
  fileName: string;
  sizeBytes: number;
  auxiliary: boolean;
}

export interface ScannedGame {
  directoryPath: string;
  folderName: string;
  exeCandidates: ScannedExecutable[];
}

export interface ScannedRoot {
  path: string;
  accessible: boolean;
  error: string | null;
  games: ScannedGame[];
}

export interface LibrarySyncResult {
  added: number;
  removed: number;
  updated: number;
  scannedAt: string;
  errors: string[];
}

export interface LibraryServiceDependencies {
  games: GamesRepository;
  roots: LibraryRootsRepository;
  scan: (roots: string[]) => Promise<ScannedRoot[]>;
  watch: (roots: string[]) => Promise<void>;
  listExecutables: (directory: string) => Promise<ScannedExecutable[]>;
  launch: (
    exePath: string,
    workingDir: string | null,
    launchArgs: string | null,
  ) => Promise<number>;
  openDirectory: (path: string) => Promise<void>;
}

function selectAutomaticExecutable(
  candidates: ScannedExecutable[],
): ScannedExecutable | null {
  const likely = candidates.filter((candidate) => !candidate.auxiliary);
  if (likely.length === 1) return likely[0];
  if (likely.length === 0 && candidates.length === 1) return candidates[0];
  return null;
}

export class LibraryService {
  private syncPromise: Promise<LibrarySyncResult> | null = null;

  constructor(private readonly deps: LibraryServiceDependencies) {}

  async addRoot(input: string): Promise<LibraryRoot> {
    const normalized = normalizeWindowsPath(input, "库目录");
    const existingRoots = await this.deps.roots.list();
    for (const root of existingRoots) {
      if (
        isWindowsPathInside(root.path, normalized) ||
        isWindowsPathInside(normalized, root.path)
      ) {
        throw new ConflictError("库目录不能与已有目录相同或相互包含");
      }
    }

    const scans = await this.deps.scan([normalized]);
    const scan = scans.find(
      (item) => windowsPathKey(item.path) === windowsPathKey(normalized),
    );
    if (!scan || !scan.accessible) {
      throw new Error(scan?.error ?? "库目录不存在或无法访问");
    }

    return this.deps.roots.add(normalized);
  }

  async removeRoot(id: number): Promise<void> {
    const roots = await this.deps.roots.list();
    const root = roots.find((item) => item.id === id);
    if (!root) throw new NotFoundError("库目录不存在");

    const games = await this.deps.games.list();
    const rootKey = windowsPathKey(root.path);
    for (const game of games) {
      const parent = getParentWindowsPath(game.directoryPath);
      if (parent && windowsPathKey(parent) === rootKey) {
        await this.deps.games.remove(game.id);
      }
    }
    await this.deps.roots.remove(id);
  }

  sync(): Promise<LibrarySyncResult> {
    if (!this.syncPromise) {
      this.syncPromise = this.doSync().finally(() => {
        this.syncPromise = null;
      });
    }
    return this.syncPromise;
  }

  async updateWatchers(): Promise<void> {
    const roots = await this.deps.roots.list();
    await this.deps.watch(roots.map((root) => root.path));
  }

  async listExecutables(directory: string): Promise<ScannedExecutable[]> {
    return this.deps.listExecutables(normalizeWindowsPath(directory, "游戏目录"));
  }

  async launchGame(game: Game): Promise<number> {
    if (!game.exePath) throw new Error("该游戏尚未指定启动文件");
    const workingDir =
      game.workingDir ?? getParentWindowsPath(game.exePath) ?? game.directoryPath;
    return this.deps.launch(game.exePath, workingDir, game.launchArgs);
  }

  async openGameDirectory(game: Game): Promise<void> {
    await this.deps.openDirectory(game.directoryPath);
  }

  private async doSync(): Promise<LibrarySyncResult> {
    const roots = await this.deps.roots.list();
    const result: LibrarySyncResult = {
      added: 0,
      removed: 0,
      updated: 0,
      scannedAt: new Date().toISOString(),
      errors: [],
    };
    if (!roots.length) return result;

    const scans = await this.deps.scan(roots.map((root) => root.path));
    const scansByKey = new Map(scans.map((scan) => [windowsPathKey(scan.path), scan]));
    const games = await this.deps.games.list();
    const gamesByKey = new Map(
      games.map((game) => [windowsPathKey(game.directoryPath), game]),
    );

    for (const root of roots) {
      const rootKey = windowsPathKey(root.path);
      const scan = scansByKey.get(rootKey);
      if (!scan) {
        result.errors.push(`${root.path}：扫描结果缺失`);
        continue;
      }
      if (!scan.accessible) {
        result.errors.push(scan.error ?? `${root.path}：无法访问`);
        continue;
      }

      const scannedByKey = new Map(
        scan.games.map((game) => [windowsPathKey(game.directoryPath), game]),
      );
      for (const scanned of scan.games) {
        const key = windowsPathKey(scanned.directoryPath);
        const candidates = scanned.exeCandidates ?? [];
        const existing = gamesByKey.get(key);
        if (existing) {
          if (!existing.exePath) {
            const automatic = selectAutomaticExecutable(candidates);
            if (automatic) {
              await this.deps.games.update(existing.id, {
                exePath: automatic.path,
                workingDir: getParentWindowsPath(automatic.path),
              });
              gamesByKey.set(key, { ...existing, exePath: automatic.path });
              result.updated += 1;
            }
          }
          continue;
        }

        const automatic = selectAutomaticExecutable(candidates);
        const created = await this.deps.games.create({
          directoryPath: scanned.directoryPath,
          displayTitle: scanned.folderName,
          exePath: automatic?.path ?? null,
          workingDir: automatic ? getParentWindowsPath(automatic.path) : null,
          titles: [{ kind: "folder", title: scanned.folderName }],
        });
        gamesByKey.set(key, created);
        result.added += 1;
      }

      for (const game of games) {
        const key = windowsPathKey(game.directoryPath);
        if (scannedByKey.has(key)) continue;
        const parent = getParentWindowsPath(game.directoryPath);
        if (!parent || windowsPathKey(parent) !== rootKey) continue;
        if (!gamesByKey.has(key)) continue;
        await this.deps.games.remove(game.id);
        gamesByKey.delete(key);
        result.removed += 1;
      }
    }

    return result;
  }
}
