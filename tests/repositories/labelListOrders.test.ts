import { describe, expect, it } from "vitest";
import { LabelListOrdersRepository } from "../../src/repositories/labelListOrders";
import {
  createMigratedDatabase,
  type TestDatabase,
} from "../helpers/testDatabase";

describe("LabelListOrdersRepository", () => {
  let database: TestDatabase;

  it("keeps separate orders per scope and entity type and validates input", async () => {
    database = await createMigratedDatabase();
    try {
      const orders = new LabelListOrdersRepository(
        database.executor,
        () => "2026-01-01T00:00:00.000Z",
      );
      await orders.saveOrder("label", 1, "game", ["game_b", "game_a", "game_b"]);
      await orders.saveOrder("label", 1, "character", ["character_b"]);
      await orders.saveOrder("group", 1, "game", ["game_c"]);

      expect(await orders.getOrder("label", 1, "game")).toEqual([
        "game_b",
        "game_a",
      ]);
      expect(await orders.getOrder("label", 1, "character")).toEqual([
        "character_b",
      ]);
      expect(await orders.getOrder("group", 1, "game")).toEqual(["game_c"]);

      await orders.clearOrder("label", 1, "game");
      expect(await orders.getOrder("label", 1, "game")).toEqual([]);
      expect(await orders.getOrder("label", 1, "character")).toEqual([
        "character_b",
      ]);

      await expect(
        orders.getOrder("bad" as "label", 1, "game"),
      ).rejects.toThrow("列表排序范围无效");
      await expect(
        orders.saveOrder("label", 0, "game", []),
      ).rejects.toThrow("列表排序范围 ID");
      await expect(
        orders.saveOrder("label", 1, "bad" as "game", []),
      ).rejects.toThrow("列表排序实体类型无效");
    } finally {
      database.cleanup();
    }
  });
});
