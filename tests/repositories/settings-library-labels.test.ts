import { describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "../../src/errors";
import { LabelsRepository } from "../../src/repositories/labels";
import { LibraryRootsRepository } from "../../src/repositories/libraryRoots";
import { SettingsRepository } from "../../src/repositories/settings";
import { createMigratedDatabase } from "../helpers/testDatabase";

describe("SettingsRepository", () => {
  it("stores, updates, lists and removes settings", async () => {
    const database = await createMigratedDatabase();
    try {
      const settings = new SettingsRepository(
        database.executor,
        () => "2026-01-01T00:00:00.000Z",
      );
      expect(await settings.get("ui.theme")).toBeNull();

      await settings.set("ui.theme", "dark");
      await settings.set("vndb.user_id", "u9001");
      expect(await settings.get("ui.theme")).toBe("dark");
      await settings.set("ui.theme", "light");
      expect(await settings.get("ui.theme")).toBe("light");
      expect(await settings.all()).toEqual({
        "ui.theme": "light",
        "vndb.user_id": "u9001",
      });

      await settings.remove("ui.theme");
      expect(await settings.get("ui.theme")).toBeNull();
      expect(await settings.all()).toEqual({ "vndb.user_id": "u9001" });
    } finally {
      database.cleanup();
    }
  });

  it("rejects invalid setting keys", async () => {
    const database = await createMigratedDatabase();
    try {
      const settings = new SettingsRepository(database.executor);
      await expect(settings.get("bad key!")).rejects.toBeInstanceOf(ValidationError);
      await expect(settings.set("", "x")).rejects.toBeInstanceOf(ValidationError);
      await expect(settings.get("x".repeat(101))).rejects.toBeInstanceOf(
        ValidationError,
      );
    } finally {
      database.cleanup();
    }
  });
});

describe("LibraryRootsRepository", () => {
  it("normalizes paths and rejects case-insensitive duplicates", async () => {
    const database = await createMigratedDatabase();
    try {
      const roots = new LibraryRootsRepository(
        database.executor,
        () => "2026-01-01T00:00:00.000Z",
      );
      const root = await roots.add("E:/Galgame//Library/");
      expect(root.path).toBe("E:\\Galgame\\Library");
      expect(root.addedAt).toBe("2026-01-01T00:00:00.000Z");
      expect(await roots.list()).toEqual([root]);

      await expect(roots.add("e:\\galgame\\library")).rejects.toBeInstanceOf(
        ConflictError,
      );
      const second = await roots.add("E:\\Galgame\\Second");
      expect((await roots.list()).map((item) => item.path)).toEqual([
        "E:\\Galgame\\Library",
        "E:\\Galgame\\Second",
      ]);

      await roots.remove(second.id);
      expect((await roots.list()).map((item) => item.path)).toEqual([
        "E:\\Galgame\\Library",
      ]);
      await expect(roots.add("  ")).rejects.toBeInstanceOf(ValidationError);
    } finally {
      database.cleanup();
    }
  });
});

describe("LabelsRepository", () => {
  it("manages labels with unique names and colors", async () => {
    const database = await createMigratedDatabase();
    try {
      const labels = new LabelsRepository(database.executor);
      const favorite = await labels.create("Favorite", "#7c3aed");
      const backlog = await labels.create("Backlog");
      expect(favorite.position).toBe(0);
      expect(backlog.position).toBe(1);
      expect(backlog.color).toBeNull();
      expect(await labels.list()).toEqual([favorite, backlog]);

      await expect(labels.create("favorite", "#ffffff")).rejects.toThrow(
        "已存在同名标签",
      );
      await expect(labels.create("Bad color", "red")).rejects.toBeInstanceOf(
        ValidationError,
      );

      const updated = await labels.update(favorite.id, { name: "Wishlist", color: null });
      expect(updated.name).toBe("Wishlist");
      expect(updated.color).toBeNull();
      await expect(labels.update(backlog.id, { name: "wishlist" })).rejects.toThrow(
        "已存在同名标签",
      );
      await expect(labels.update(9999, { name: "Missing" })).rejects.toThrow(
        "标签不存在",
      );

      await labels.remove(favorite.id);
      expect(await labels.get(favorite.id)).toBeNull();
      expect((await labels.list()).map((label) => label.name)).toEqual(["Backlog"]);
    } finally {
      database.cleanup();
    }
  });
});
