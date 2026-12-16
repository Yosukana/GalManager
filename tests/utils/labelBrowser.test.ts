import { describe, expect, it } from "vitest";
import { applySavedOrder, moveListItem } from "../../src/utils/labelBrowser";

describe("label browser helpers", () => {
  it("applies a saved order and appends newly added items", () => {
    const items = [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
      { id: "d", name: "D" },
    ];
    expect(
      applySavedOrder(items, ["c", "a"], (item) => item.id).map(
        (item) => item.id,
      ),
    ).toEqual(["c", "a", "b", "d"]);
    expect(
      applySavedOrder(items, ["missing", "d"], (item) => item.id).map(
        (item) => item.id,
      ),
    ).toEqual(["d", "a", "b", "c"]);
    expect(
      applySavedOrder(items, [], (item) => item.id).map((item) => item.id),
    ).toEqual(["a", "b", "c", "d"]);
  });

  it("moves an item without mutating the original list", () => {
    const items = ["a", "b", "c", "d"];
    expect(moveListItem(items, 1, 3)).toEqual(["a", "c", "d", "b"]);
    expect(items).toEqual(["a", "b", "c", "d"]);
    expect(moveListItem(items, -1, 0)).toEqual(items);
    expect(moveListItem(items, 0, 4)).toEqual(items);
    expect(moveListItem(items, 2, 2)).toEqual(items);
  });
});
