import { listen } from "@tauri-apps/api/event";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { errorMessage } from "../errors";
import type { ScannedExecutable } from "../services/library";
import {
  VNDB_COLLECTION_FIELDS,
  type VndbCollectionField,
} from "../services/vndbCollection";
import type {
  Game,
  GameCreateInput,
  GameDetail,
  GameSortField,
  GameStatus,
  GameUpdatePatch,
  LibraryRoot,
  SortDirection,
} from "../types/domain";
import { getParentWindowsPath, windowsPathKey } from "../utils/validation";
import { useAppStore } from "./app";
import { usePreferencesStore, type LibraryViewMode } from "./preferences";

export interface LibraryStatusSummary {
  added: number;
  removed: number;
  updated: number;
  scannedAt: string;
}

export type CollectionSyncMode = "none" | "changed" | "all";

export interface SaveGameCollectionResult {
  game: GameDetail;
  syncState: "none" | "not-linked" | "synced" | "failed";
  syncMessage?: string;
}

function collectionFieldsFromPatch(patch: GameUpdatePatch): VndbCollectionField[] {
  const fields: VndbCollectionField[] = [];
  if (patch.status !== undefined) fields.push("status");
  if (patch.vote !== undefined) fields.push("vote");
  if (patch.startDate !== undefined) fields.push("startDate");
  if (patch.finishDate !== undefined) fields.push("finishDate");
  if (patch.notes !== undefined) fields.push("notes");
  return fields;
}

export const useLibraryStore = defineStore("library", () => {
  const app = useAppStore();
  const preferences = usePreferencesStore();
  const roots = ref<LibraryRoot[]>([]);
  const games = ref<Game[]>([]);
  const recentGame = ref<Game | null>(null);
  const search = ref("");
  const sortBy = ref<GameSortField>("title");
  const sortDir = ref<SortDirection>("asc");
  const page = ref(1);
  const pageSize = computed(() => preferences.pageSize);
  const gamesViewMode = computed(() => preferences.libraryViewMode);
  const total = ref(0);
  const syncing = ref(false);
  const initialized = ref(false);
  const syncError = ref<string | null>(null);
  const rootErrors = ref<string[]>([]);
  const lastSync = ref<LibraryStatusSummary | null>(null);

  let initPromise: Promise<void> | null = null;
  let syncDebounce: ReturnType<typeof setTimeout> | undefined;
  let pendingSync = false;

  function services() {
    if (!app.services) throw new Error("应用服务尚未初始化");
    return app.services;
  }

  async function refreshRoots(): Promise<void> {
    roots.value = await services().libraryRoots.list();
  }

  async function refreshGames(): Promise<void> {
    const result = await services().games.listPage({
      search: search.value.trim() || undefined,
      sortBy: sortBy.value,
      sortDir: sortDir.value,
      nameLanguage: preferences.nameLanguage,
      page: page.value,
      pageSize: pageSize.value,
    });
    const lastPage = Math.max(1, Math.ceil(result.total / pageSize.value));
    if (page.value > lastPage) {
      page.value = lastPage;
      await refreshGames();
      return;
    }
    games.value = result.items;
    total.value = result.total;
    page.value = result.page;
    recentGame.value = await services().games.getRecentlyPlayed();
  }

  async function applySearch(value: string): Promise<void> {
    search.value = value;
    page.value = 1;
    await refreshGames();
  }

  async function setSort(
    field: GameSortField,
    direction: SortDirection,
  ): Promise<void> {
    sortBy.value = field;
    sortDir.value = direction;
    page.value = 1;
    await refreshGames();
  }

  async function applyDefaultSort(): Promise<void> {
    sortBy.value = preferences.defaultSortBy;
    sortDir.value = preferences.defaultSortDir;
    page.value = 1;
    await refreshGames();
  }

  async function listAllGames(): Promise<Game[]> {
    return services().games.list({
      sortBy: "title",
      sortDir: "asc",
      nameLanguage: preferences.nameLanguage,
    });
  }

  async function setPage(value: number): Promise<void> {
    if (!Number.isInteger(value) || value < 1) return;
    page.value = value;
    await refreshGames();
  }

  async function setPageSize(value: number): Promise<void> {
    await preferences.setPageSize(value);
    page.value = 1;
    await refreshGames();
  }

  async function setGamesViewMode(mode: LibraryViewMode): Promise<void> {
    await preferences.setLibraryViewMode(mode);
  }

  function scheduleSync(delay = 400): void {
    if (syncDebounce !== undefined) clearTimeout(syncDebounce);
    syncDebounce = setTimeout(() => {
      syncDebounce = undefined;
      void syncNow();
    }, delay);
  }

  async function syncNow(): Promise<void> {
    if (!app.services) return;
    if (syncing.value) {
      pendingSync = true;
      return;
    }
    syncing.value = true;
    syncError.value = null;
    try {
      const result = await services().library.sync();
      lastSync.value = {
        added: result.added,
        removed: result.removed,
        updated: result.updated,
        scannedAt: result.scannedAt,
      };
      rootErrors.value = result.errors;
      await refreshRoots();
      await refreshGames();
    } catch (cause) {
      syncError.value = errorMessage(cause);
    } finally {
      syncing.value = false;
      if (pendingSync) {
        pendingSync = false;
        scheduleSync(0);
      }
    }
  }

  async function refreshWatchers(): Promise<void> {
    if (!app.services) return;
    try {
      await services().library.updateWatchers();
    } catch (cause) {
      syncError.value = errorMessage(cause);
    }
  }

  async function initialize(): Promise<void> {
    if (initialized.value) return;
    if (initPromise) return initPromise;
    initPromise = (async () => {
      try {
        await preferences.load();
        sortBy.value = preferences.defaultSortBy;
        sortDir.value = preferences.defaultSortDir;
        await refreshRoots();
        await refreshGames();
        initialized.value = true;
        await syncNow();
        await refreshWatchers();
        await listen<string>("library-changed", () => scheduleSync());
        window.addEventListener("focus", onWindowFocus);
        window.setInterval(() => scheduleSync(0), 30_000);
      } catch (cause) {
        syncError.value = errorMessage(cause);
      } finally {
        initPromise = null;
      }
    })();
    return initPromise;
  }

  function onWindowFocus(): void {
    scheduleSync(0);
  }

  async function addRoot(path: string): Promise<void> {
    await services().library.addRoot(path);
    await syncNow();
    await refreshWatchers();
  }

  async function removeRoot(id: number): Promise<void> {
    await services().library.removeRoot(id);
    await syncNow();
    await refreshWatchers();
  }

  async function renameGame(id: string, displayTitle: string): Promise<void> {
    await services().games.update(id, { displayTitle });
    await refreshGames();
  }

  async function restoreDefaultTitle(id: string): Promise<void> {
    await services().games.update(id, { displayTitleCustom: false });
    await refreshGames();
  }

  async function updateStatus(
    id: string,
    status: GameStatus,
  ): Promise<SaveGameCollectionResult> {
    return saveGameCollection(id, { status }, "changed");
  }

  async function saveGameCollection(
    gameId: string,
    patch: GameUpdatePatch,
    syncMode: CollectionSyncMode = "changed",
  ): Promise<SaveGameCollectionResult> {
    const game = await services().games.update(gameId, patch);
    await refreshGames();
    if (syncMode === "none") return { game, syncState: "none" };

    const fields =
      syncMode === "all" ? VNDB_COLLECTION_FIELDS : collectionFieldsFromPatch(patch);
    if (!fields.length) return { game, syncState: "none" };

    try {
      const outcome = await services().vndb.pushGame(gameId, fields);
      await refreshGames();
      if (!outcome) return { game, syncState: "not-linked" };
      return {
        game: outcome.game,
        syncState: "synced",
        ...(outcome.warning ? { syncMessage: outcome.warning } : {}),
      };
    } catch (cause) {
      const latest = await services().games.get(gameId).catch(() => null);
      await refreshGames();
      return {
        game: latest ?? game,
        syncState: "failed",
        syncMessage: errorMessage(cause),
      };
    }
  }

  async function removeGame(id: string): Promise<void> {
    await services().games.remove(id);
    await refreshGames();
  }

  async function saveGameLabels(
    gameId: string,
    labelIds: readonly number[],
  ): Promise<GameDetail> {
    const uniqueIds = [...new Set(labelIds)];
    const game = await services().games.update(gameId, { labelIds: uniqueIds });
    await refreshGames();
    return game;
  }

  async function createManualGame(input: GameCreateInput): Promise<void> {
    await services().games.create({ ...input, displayTitleCustom: true });
    await refreshGames();
  }

  async function setExecutable(
    gameId: string,
    exePath: string,
  ): Promise<GameDetail> {
    const updated = await services().games.update(gameId, {
      exePath,
      workingDir: getParentWindowsPath(exePath),
    });
    await refreshGames();
    return updated;
  }

  async function setCustomCover(
    gameId: string,
    path: string,
  ): Promise<GameDetail> {
    const updated = await services().covers.setCustomCover(gameId, path);
    await refreshGames();
    return updated;
  }

  async function restoreVndbCover(gameId: string): Promise<GameDetail> {
    const updated = await services().covers.restoreVndbCover(gameId);
    await refreshGames();
    return updated;
  }

  async function listExecutables(directory: string): Promise<ScannedExecutable[]> {
    return services().library.listExecutables(directory);
  }

  async function launchGame(game: Game): Promise<number> {
    const pid = await services().library.launchGame(game);
    try {
      await services().games.update(game.id, {
        lastPlayedAt: new Date().toISOString(),
      });
      await refreshGames();
    } catch {
      // 游戏已经启动，记录启动时间失败不应被当作启动失败。
    }
    return pid;
  }

  async function openGameDirectory(game: Game): Promise<void> {
    await services().library.openGameDirectory(game);
  }

  function isManagedGame(game: Game): boolean {
    const parent = getParentWindowsPath(game.directoryPath);
    if (!parent) return false;
    const key = windowsPathKey(parent);
    return roots.value.some((root) => windowsPathKey(root.path) === key);
  }

  return {
    roots,
    games,
    search,
    sortBy,
    sortDir,
    page,
    pageSize,
    gamesViewMode,
    recentGame,
    total,
    syncing,
    initialized,
    syncError,
    rootErrors,
    lastSync,
    initialize,
    syncNow,
    applySearch,
    setSort,
    applyDefaultSort,
    listAllGames,
    setPage,
    setPageSize,
    setGamesViewMode,
    refreshGames,
    addRoot,
    removeRoot,
    renameGame,
    restoreDefaultTitle,
    updateStatus,
    saveGameCollection,
    saveGameLabels,
    removeGame,
    createManualGame,
    setExecutable,
    setCustomCover,
    restoreVndbCover,
    listExecutables,
    launchGame,
    openGameDirectory,
    isManagedGame,
  };
});
