import { defineStore } from "pinia";
import { ref } from "vue";
import { errorMessage, ValidationError } from "../errors";
import { SETTING_KEYS } from "../services/settingsKeys";
import {
  GAME_LIST_COLUMNS,
  GAME_SORT_DEFAULT_DIRECTION,
  GAME_SORT_FIELDS,
  NAME_LANGUAGES,
  type GameListColumn,
  type GameSortField,
  type NameLanguage,
  type SortDirection,
} from "../types/domain";
import { useAppStore } from "./app";

export type LibraryViewMode = "list" | "grid";
export type ThemePreference = "system" | "light" | "dark";

export const PAGE_SIZE_OPTIONS = [10, 20, 30, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 20;
export const THEME_OPTIONS: readonly ThemePreference[] = ["system", "light", "dark"];
const LEGACY_VIEW_MODE_KEY = "galmanager.games-view-mode";

const ALL_LIST_COLUMNS: readonly GameListColumn[] = GAME_LIST_COLUMNS;

function parseListColumns(value: string | undefined): GameListColumn[] {
  if (value === undefined) return [...ALL_LIST_COLUMNS];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [...ALL_LIST_COLUMNS];
    return GAME_LIST_COLUMNS.filter((column) => parsed.includes(column));
  } catch {
    return [...ALL_LIST_COLUMNS];
  }
}

function readLegacyViewMode(): LibraryViewMode | null {
  try {
    const value = localStorage.getItem(LEGACY_VIEW_MODE_KEY);
    return value === "list" || value === "grid" ? value : null;
  } catch {
    return null;
  }
}

export const usePreferencesStore = defineStore("preferences", () => {
  const app = useAppStore();
  const loaded = ref(false);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const pageSize = ref<number>(DEFAULT_PAGE_SIZE);
  const hideSpoilers = ref(false);
  const showSpoilersForFinished = ref(false);
  const libraryViewMode = ref<LibraryViewMode>("list");
  const theme = ref<ThemePreference>("system");
  const nameLanguage = ref<NameLanguage>("original");
  const defaultSortBy = ref<GameSortField>("title");
  const defaultSortDir = ref<SortDirection>("asc");
  const listColumns = ref<GameListColumn[]>([...ALL_LIST_COLUMNS]);

  let loadPromise: Promise<void> | null = null;

  function services() {
    if (!app.services) throw new Error("应用服务尚未初始化");
    return app.services;
  }

  async function load(): Promise<void> {
    if (loaded.value) return;
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      loading.value = true;
      error.value = null;
      try {
        const values = await services().settings.all();
        const storedSize = Number(values[SETTING_KEYS.pageSize]);
        pageSize.value = (PAGE_SIZE_OPTIONS as readonly number[]).includes(storedSize)
          ? storedSize
          : DEFAULT_PAGE_SIZE;
        hideSpoilers.value = values[SETTING_KEYS.hideSpoilers] === "true";
        showSpoilersForFinished.value =
          values[SETTING_KEYS.showSpoilersForFinished] === "true";
        const storedTheme = values[SETTING_KEYS.theme];
        theme.value = THEME_OPTIONS.includes(storedTheme as ThemePreference)
          ? (storedTheme as ThemePreference)
          : "system";
        const storedLanguage = values[SETTING_KEYS.nameLanguage];
        nameLanguage.value = NAME_LANGUAGES.includes(storedLanguage as NameLanguage)
          ? (storedLanguage as NameLanguage)
          : "original";
        const storedSort = values[SETTING_KEYS.defaultSortBy];
        defaultSortBy.value = GAME_SORT_FIELDS.includes(
          storedSort as GameSortField,
        )
          ? (storedSort as GameSortField)
          : "title";
        const storedDir = values[SETTING_KEYS.defaultSortDir];
        defaultSortDir.value =
          storedDir === "asc" || storedDir === "desc"
            ? storedDir
            : GAME_SORT_DEFAULT_DIRECTION[defaultSortBy.value];
        listColumns.value = parseListColumns(values[SETTING_KEYS.listColumns]);

        const storedMode = values[SETTING_KEYS.libraryViewMode];
        if (storedMode === "list" || storedMode === "grid") {
          libraryViewMode.value = storedMode;
        } else {
          const legacyMode = readLegacyViewMode();
          if (legacyMode) {
            libraryViewMode.value = legacyMode;
            await services().settings.set(SETTING_KEYS.libraryViewMode, legacyMode);
            try {
              localStorage.removeItem(LEGACY_VIEW_MODE_KEY);
            } catch {
              // 旧版视图偏好迁移后的清理失败不影响迁移结果。
            }
          }
        }
        loaded.value = true;
      } catch (cause) {
        error.value = errorMessage(cause);
      } finally {
        loading.value = false;
        loadPromise = null;
      }
    })();
    return loadPromise;
  }

  async function setPageSize(value: number): Promise<void> {
    if (!(PAGE_SIZE_OPTIONS as readonly number[]).includes(value)) {
      throw new ValidationError("每页条数必须为 10、20、30、50 或 100");
    }
    await services().settings.set(SETTING_KEYS.pageSize, String(value));
    pageSize.value = value;
  }

  async function setHideSpoilers(value: boolean): Promise<void> {
    await services().settings.set(SETTING_KEYS.hideSpoilers, value ? "true" : "false");
    hideSpoilers.value = value;
  }

  async function setShowSpoilersForFinished(value: boolean): Promise<void> {
    await services().settings.set(
      SETTING_KEYS.showSpoilersForFinished,
      value ? "true" : "false",
    );
    showSpoilersForFinished.value = value;
  }

  async function setLibraryViewMode(value: LibraryViewMode): Promise<void> {
    await services().settings.set(SETTING_KEYS.libraryViewMode, value);
    libraryViewMode.value = value;
  }

  async function setTheme(value: ThemePreference): Promise<void> {
    if (!THEME_OPTIONS.includes(value)) {
      throw new ValidationError("外观主题无效");
    }
    await services().settings.set(SETTING_KEYS.theme, value);
    theme.value = value;
  }

  async function setNameLanguage(value: NameLanguage): Promise<void> {
    if (!NAME_LANGUAGES.includes(value)) {
      throw new ValidationError("名称语言无效");
    }
    await services().settings.set(SETTING_KEYS.nameLanguage, value);
    nameLanguage.value = value;
  }

  async function setDefaultSort(
    by: GameSortField,
    dir: SortDirection,
  ): Promise<void> {
    if (!GAME_SORT_FIELDS.includes(by)) {
      throw new ValidationError("默认排序字段无效");
    }
    if (dir !== "asc" && dir !== "desc") {
      throw new ValidationError("排序方向无效");
    }
    await services().settings.set(SETTING_KEYS.defaultSortBy, by);
    await services().settings.set(SETTING_KEYS.defaultSortDir, dir);
    defaultSortBy.value = by;
    defaultSortDir.value = dir;
  }

  async function setListColumns(columns: readonly GameListColumn[]): Promise<void> {
    const normalized = GAME_LIST_COLUMNS.filter((column) =>
      columns.includes(column),
    );
    await services().settings.set(
      SETTING_KEYS.listColumns,
      JSON.stringify(normalized),
    );
    listColumns.value = normalized;
  }

  return {
    loaded,
    loading,
    error,
    pageSize,
    hideSpoilers,
    showSpoilersForFinished,
    libraryViewMode,
    theme,
    nameLanguage,
    defaultSortBy,
    defaultSortDir,
    listColumns,
    load,
    setPageSize,
    setHideSpoilers,
    setShowSpoilersForFinished,
    setLibraryViewMode,
    setTheme,
    setNameLanguage,
    setDefaultSort,
    setListColumns,
  };
});
