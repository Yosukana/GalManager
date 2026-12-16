import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ValidationError } from "../../src/errors";
import type { AppServices } from "../../src/services/runtime";
import { SETTING_KEYS } from "../../src/services/settingsKeys";
import { useAppStore } from "../../src/stores/app";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  usePreferencesStore,
} from "../../src/stores/preferences";

function createSettingsFake(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const settings = {
    all: vi.fn(async () => Object.fromEntries(values)),
    set: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
  };
  return { settings, values };
}

function activateServices(settings: unknown): void {
  const app = useAppStore();
  app.services = { settings } as unknown as AppServices;
}

describe("preferences store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads stored page size, spoiler setting and view mode", async () => {
    const { settings } = createSettingsFake({
      [SETTING_KEYS.pageSize]: "50",
      [SETTING_KEYS.hideSpoilers]: "true",
      [SETTING_KEYS.libraryViewMode]: "grid",
      [SETTING_KEYS.showSpoilersForFinished]: "true",
      [SETTING_KEYS.theme]: "dark",
      [SETTING_KEYS.nameLanguage]: "zh-Hans",
      [SETTING_KEYS.defaultSortBy]: "vndbAverage",
      [SETTING_KEYS.defaultSortDir]: "desc",
      [SETTING_KEYS.listColumns]: JSON.stringify(["vote", "vndbAverage"]),
    });
    activateServices(settings);
    const preferences = usePreferencesStore();

    await preferences.load();

    expect(preferences.pageSize).toBe(50);
    expect(preferences.hideSpoilers).toBe(true);
    expect(preferences.libraryViewMode).toBe("grid");
    expect(preferences.showSpoilersForFinished).toBe(true);
    expect(preferences.theme).toBe("dark");
    expect(preferences.nameLanguage).toBe("zh-Hans");
    expect(preferences.defaultSortBy).toBe("vndbAverage");
    expect(preferences.defaultSortDir).toBe("desc");
    expect(preferences.listColumns).toEqual(["vote", "vndbAverage"]);
    expect(preferences.loaded).toBe(true);
  });

  it("falls back to defaults for invalid stored values and migrates legacy view mode", async () => {
    const { settings, values } = createSettingsFake({
      [SETTING_KEYS.pageSize]: "25",
      [SETTING_KEYS.hideSpoilers]: "not-a-boolean",
    });
    const legacyStorage = new Map<string, string>([
      ["galmanager.games-view-mode", "grid"],
    ]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => legacyStorage.get(key) ?? null,
      removeItem: (key: string) => legacyStorage.delete(key),
      setItem: (key: string, value: string) => legacyStorage.set(key, value),
    });
    activateServices(settings);
    const preferences = usePreferencesStore();

    await preferences.load();

    expect(preferences.pageSize).toBe(DEFAULT_PAGE_SIZE);
    expect(PAGE_SIZE_OPTIONS).toContain(preferences.pageSize);
    expect(preferences.hideSpoilers).toBe(false);
    expect(preferences.libraryViewMode).toBe("grid");
    expect(settings.set).toHaveBeenCalledWith(
      SETTING_KEYS.libraryViewMode,
      "grid",
    );
    expect(values.get(SETTING_KEYS.libraryViewMode)).toBe("grid");
    expect(legacyStorage.has("galmanager.games-view-mode")).toBe(false);
  });

  it("validates page sizes and persists preference changes", async () => {
    const { settings, values } = createSettingsFake();
    activateServices(settings);
    const preferences = usePreferencesStore();

    await expect(preferences.setPageSize(25)).rejects.toBeInstanceOf(
      ValidationError,
    );
    await preferences.setPageSize(30);
    await preferences.setHideSpoilers(true);
    await preferences.setShowSpoilersForFinished(true);
    await preferences.setLibraryViewMode("grid");
    await preferences.setTheme("light");
    await preferences.setNameLanguage("en");
    await preferences.setDefaultSort("vndbAverage", "desc");
    await preferences.setListColumns(["status", "vote", "vndbAverage"]);

    expect(values.get(SETTING_KEYS.pageSize)).toBe("30");
    expect(values.get(SETTING_KEYS.hideSpoilers)).toBe("true");
    expect(values.get(SETTING_KEYS.showSpoilersForFinished)).toBe("true");
    expect(values.get(SETTING_KEYS.libraryViewMode)).toBe("grid");
    expect(values.get(SETTING_KEYS.theme)).toBe("light");
    expect(values.get(SETTING_KEYS.nameLanguage)).toBe("en");
    expect(values.get(SETTING_KEYS.defaultSortBy)).toBe("vndbAverage");
    expect(values.get(SETTING_KEYS.defaultSortDir)).toBe("desc");
    expect(values.get(SETTING_KEYS.listColumns)).toBe(
      JSON.stringify(["status", "vote", "vndbAverage"]),
    );
    expect(preferences.pageSize).toBe(30);
    expect(preferences.hideSpoilers).toBe(true);
    expect(preferences.showSpoilersForFinished).toBe(true);
    expect(preferences.libraryViewMode).toBe("grid");
    expect(preferences.theme).toBe("light");
    expect(preferences.nameLanguage).toBe("en");
    expect(preferences.defaultSortBy).toBe("vndbAverage");
    expect(preferences.defaultSortDir).toBe("desc");
    expect(preferences.listColumns).toEqual(["status", "vote", "vndbAverage"]);
  });
});
