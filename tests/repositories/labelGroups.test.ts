import { describe, expect, it } from "vitest";
import { LabelGroupsRepository } from "../../src/repositories/labelGroups";
import { LabelsRepository } from "../../src/repositories/labels";
import { createMigratedDatabase } from "../helpers/testDatabase";

describe("LabelGroupsRepository", () => {
  it("creates, renames and removes groups while keeping labels", async () => {
    const database = await createMigratedDatabase();
    try {
      const now = () => "2026-01-01T00:00:00.000Z";
      const groups = new LabelGroupsRepository(database.executor, now);
      const labels = new LabelsRepository(database.executor);

      const group = await groups.create("作品分类");
      expect(await groups.list()).toEqual([group]);
      await expect(groups.create("作品分类")).rejects.toThrow("已存在同名标签组");
    const label = await labels.create("示例标签", "#7c3aed", group.id);
      expect(label.groupId).toBe(group.id);

      const renamed = await groups.update(group.id, "分类");
      expect(renamed.name).toBe("分类");
      await expect(groups.update(9999, "不存在")).rejects.toThrow("标签组不存在");

      await groups.remove(group.id);
      expect(await groups.list()).toEqual([]);
      const kept = await labels.get(label.id);
    expect(kept?.name).toBe("示例标签");
      expect(kept?.groupId).toBeNull();
      await expect(labels.create("坏组", null, 9999)).rejects.toThrow(
        "标签组不存在",
      );
    } finally {
      database.cleanup();
    }
  });
});
