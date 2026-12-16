import { invoke } from "@tauri-apps/api/core";
import { backupDatabase } from "../db/backup";
import { openAppDatabase } from "../db/connection";
import { migrateToLatest } from "../db/migrations";
import { CharactersRepository } from "../repositories/characters";
import { ExternalLinksRepository } from "../repositories/externalLinks";
import { GameCoversRepository } from "../repositories/gameCovers";
import { GamesRepository } from "../repositories/games";
import { LabelGroupsRepository } from "../repositories/labelGroups";
import { LabelListOrdersRepository } from "../repositories/labelListOrders";
import { LabelsRepository } from "../repositories/labels";
import { LibraryRootsRepository } from "../repositories/libraryRoots";
import { ProviderCacheRepository } from "../repositories/providerCache";
import { SettingsRepository } from "../repositories/settings";
import { CREDENTIAL_ACCOUNTS } from "../types/app";
import type { AppPaths } from "../types/app";
import { CoverService } from "./covers";
import { getCredential } from "./credentials";
import { LabelBrowserService } from "./labelBrowser";
import { LibraryService, type ScannedExecutable, type ScannedRoot } from "./library";
import { VndbService } from "./vndb";
import { PluginRegistry } from "../plugins/registry";

export interface AppServices {
  paths: AppPaths;
  schemaVersion: number;
  settings: SettingsRepository;
  libraryRoots: LibraryRootsRepository;
  labels: LabelsRepository;
  labelGroups: LabelGroupsRepository;
  games: GamesRepository;
  characters: CharactersRepository;
  externalLinks: ExternalLinksRepository;
  covers: CoverService;
  library: LibraryService;
  labelBrowser: LabelBrowserService;
  vndb: VndbService;
  plugins: PluginRegistry;
  backup: () => Promise<string>;
  close: () => Promise<void>;
}

/**
 * Single startup path used by the UI: resolve paths in Rust, open the file
 * database selected by portable mode, apply pragmas and migrate to latest.
 */
export async function createAppServices(): Promise<AppServices> {
  const paths = await invoke<AppPaths>("resolve_paths");
  const { db, executor } = await openAppDatabase(paths.dbPath);
  try {
    const schemaVersion = await migrateToLatest(executor);
    const externalLinks = new ExternalLinksRepository(executor);
    const coverRepository = new GameCoversRepository(executor);
    const games = new GamesRepository(executor);
    const characters = new CharactersRepository(executor);
    const libraryRoots = new LibraryRootsRepository(executor);
    const settings = new SettingsRepository(executor);
    const labels = new LabelsRepository(executor);
    const labelGroups = new LabelGroupsRepository(executor);
    const labelListOrders = new LabelListOrdersRepository(executor);
    const providerCache = new ProviderCacheRepository(executor);
    const library = new LibraryService({
      games,
      roots: libraryRoots,
      scan: (roots) => invoke<ScannedRoot[]>("scan_library_roots", { roots }),
      watch: (roots) => invoke<void>("set_library_watches", { roots }),
      listExecutables: (directory) =>
        invoke<ScannedExecutable[]>("list_game_executables", { directory }),
      launch: (exePath, workingDir, launchArgs) =>
        invoke<number>("launch_game", { exePath, workingDir, launchArgs }),
      openDirectory: (path) => invoke<void>("open_directory", { path }),
    });
    const vndb = new VndbService({
      cache: providerCache,
      links: externalLinks,
      games,
      characters,
      covers: coverRepository,
      settings,
      getToken: () => getCredential(CREDENTIAL_ACCOUNTS.vndbToken),
    });
    const covers = new CoverService({ games, covers: coverRepository, vndb });
    const labelBrowser = new LabelBrowserService({
      games,
      characters,
      orders: labelListOrders,
    });
    const plugins = new PluginRegistry();
    try {
      await vndb.syncCachedCovers();
    } catch {
      // Cover backfill is best-effort and must not block application startup.
    }
    return {
      paths,
      schemaVersion,
      settings,
      libraryRoots,
      labels,
      labelGroups,
      games,
      characters,
      externalLinks,
      covers,
      library,
      labelBrowser,
      vndb,
      plugins,
      backup: () => backupDatabase(executor, paths.backupsDir),
      close: async () => {
        await db.close();
      },
    };
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
