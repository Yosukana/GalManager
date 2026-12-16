import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { backupDatabase } from "../../src/db/backup";
import { LATEST_SCHEMA_VERSION } from "../../src/db/migrations";
import { SettingsRepository } from "../../src/repositories/settings";
import { createMigratedDatabase } from "../helpers/testDatabase";

describe("database backups", () => {
  it("creates a consistent snapshot with VACUUM INTO", async () => {
    const database = await createMigratedDatabase({ file: true });
    try {
      const settings = new SettingsRepository(
        database.executor,
        () => "2026-01-01T00:00:00.000Z",
      );
      await settings.set("ui.theme", "dark");

      const backupsDir = join(database.directory, "backups");
      mkdirSync(backupsDir, { recursive: true });
      const backupPath = await backupDatabase(
        database.executor,
        backupsDir,
        () => new Date("2026-01-02T03:04:05.678Z"),
      );

      expect(backupPath).toBe(
        `${backupsDir}\\galmanager-2026-01-02T03-04-05-678Z.sqlite`,
      );
      expect(existsSync(backupPath)).toBe(true);

      const snapshot = new DatabaseSync(backupPath);
      try {
        const row = snapshot
          .prepare("SELECT value FROM settings WHERE key = ?")
          .get("ui.theme") as { value: string } | undefined;
        expect(row?.value).toBe("dark");
        const version = snapshot
          .prepare("PRAGMA user_version")
          .get() as { user_version: number };
        expect(version.user_version).toBe(LATEST_SCHEMA_VERSION);
      } finally {
        snapshot.close();
      }

      // The live connection stays usable, and later writes are not in the snapshot.
      await settings.set("ui.theme", "light");
      expect(await settings.get("ui.theme")).toBe("light");
      const snapshotAgain = new DatabaseSync(backupPath);
      try {
        const row = snapshotAgain
          .prepare("SELECT value FROM settings WHERE key = ?")
          .get("ui.theme") as { value: string } | undefined;
        expect(row?.value).toBe("dark");
      } finally {
        snapshotAgain.close();
      }
    } finally {
      database.cleanup();
    }
  });

  it("rejects an empty backups directory", async () => {
    const database = await createMigratedDatabase();
    try {
      await expect(backupDatabase(database.executor, "   ")).rejects.toThrow(
        "备份目录为空",
      );
    } finally {
      database.cleanup();
    }
  });
});
