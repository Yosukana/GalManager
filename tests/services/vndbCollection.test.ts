import { describe, expect, it } from "vitest";
import { ValidationError } from "../../src/errors";
import {
  buildVndbCollectionPatch,
  mergeVndbEntryIntoLocal,
  sanitizeVndbCollectionPatch,
  statusLabelPatch,
  vndbStatusFromLabels,
  vndbStatusLabelId,
} from "../../src/services/vndbCollection";
import type { GameStatus } from "../../src/types/domain";

describe("vndbCollection", () => {
  it("maps every local status to one mutually exclusive VNDB label", () => {
    expect(vndbStatusLabelId(0)).toBeNull();
    expect(vndbStatusLabelId(1)).toBe(5);
    expect(vndbStatusLabelId(2)).toBe(1);
    expect(vndbStatusLabelId(3)).toBe(2);
    expect(vndbStatusLabelId(4)).toBe(3);
    expect(vndbStatusLabelId(5)).toBe(4);

    expect(statusLabelPatch(0)).toEqual({ labels_unset: [1, 2, 3, 4, 5] });
    expect(statusLabelPatch(2 as GameStatus)).toEqual({
      labels_set: [1],
      labels_unset: [2, 3, 4, 5],
    });
  });

  it("builds a patch only for selected fields", () => {
    const game = {
      status: 3 as GameStatus,
      vote: 88,
      startDate: "2026-01-01",
      finishDate: "2026-02-02",
      notes: "local note",
    };
    expect(buildVndbCollectionPatch(game, ["status", "vote", "notes"])).toEqual({
      vote: 88,
      notes: "local note",
      labels_set: [2],
      labels_unset: [1, 3, 4, 5],
    });
    expect(buildVndbCollectionPatch(game, ["startDate", "finishDate"])).toEqual({
      started: "2026-01-01",
      finished: "2026-02-02",
    });
  });

  it("validates vote, dates, labels and empty patches", () => {
    expect(sanitizeVndbCollectionPatch({ vote: null })).toEqual({ vote: null });
    expect(
      sanitizeVndbCollectionPatch({ labels_set: [1, 1], labels_unset: [2] }),
    ).toEqual({ labels_set: [1], labels_unset: [2] });

    expect(() => sanitizeVndbCollectionPatch({ vote: 9 })).toThrow(ValidationError);
    expect(() => sanitizeVndbCollectionPatch({ vote: 101 })).toThrow(ValidationError);
    expect(() => sanitizeVndbCollectionPatch({ vote: 85.5 })).toThrow(ValidationError);
    expect(() =>
      sanitizeVndbCollectionPatch({ started: "2026/01/01" }),
    ).toThrow(ValidationError);
    expect(() => sanitizeVndbCollectionPatch({ labels_set: [0] })).toThrow(
      ValidationError,
    );
    expect(() => sanitizeVndbCollectionPatch({ labels_set: [7] })).toThrow(
      ValidationError,
    );
    expect(() =>
      sanitizeVndbCollectionPatch({ labels_set: [1], labels_unset: [1] }),
    ).toThrow(ValidationError);
    expect(() => sanitizeVndbCollectionPatch({})).toThrow(
      "没有需要同步的 VNDB 字段",
    );
  });

  it("omits unknown local values instead of clearing cloud fields", () => {
    expect(
      buildVndbCollectionPatch(
        {
          status: 0,
          vote: null,
          startDate: null,
          finishDate: null,
          notes: "   ",
        },
        ["status", "vote", "startDate", "finishDate", "notes"],
      ),
    ).toEqual({});
  });

  it("fills only unknown local fields from the account entry", () => {
    const result = mergeVndbEntryIntoLocal(
      {
        status: 3,
        vote: null,
        startDate: null,
        finishDate: "2026-01-05",
        notes: "本地备注",
      },
      {
        id: "v1",
        added: 0,
        voted: 0,
        lastmod: 0,
        vote: 92,
        started: "2025-12-01",
        finished: "2026-02-01",
        notes: "云端备注",
        labels: [{ id: 2, label: "Finished" }],
      },
    );
    expect(result.patch).toEqual({
      vote: 92,
      startDate: "2025-12-01",
    });
    expect(result.mergedFields).toEqual(["vote", "startDate"]);
    expect(result.patch.status).toBeUndefined();
    expect(result.patch.finishDate).toBeUndefined();
    expect(result.patch.notes).toBeUndefined();
  });

  it("maps cloud labels with a deterministic priority and ignores invalid data", () => {
    expect(vndbStatusFromLabels([{ id: 5 }, { id: 1 }])).toBe(2);
    expect(vndbStatusFromLabels([{ id: 7 }])).toBeNull();
    const result = mergeVndbEntryIntoLocal(
      {
        status: 0,
        vote: null,
        startDate: null,
        finishDate: null,
        notes: null,
      },
      {
        id: "v1",
        added: 0,
        voted: 0,
        lastmod: 0,
        vote: 5,
        started: "2025/12/01",
        finished: null,
        notes: null,
        labels: [],
      },
    );
    expect(result).toEqual({ patch: {}, mergedFields: [] });
  });
});
