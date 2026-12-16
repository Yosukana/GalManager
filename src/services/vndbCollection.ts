import { ValidationError } from "../errors";
import type {
  Game,
  GameStatus,
  GameUpdatePatch,
} from "../types/domain";
import type { VndbCollectionPatch, VndbUserEntry } from "../types/vndb";
import {
  validateDateString,
  validateOptionalIntegerInRange,
  validateOptionalString,
} from "../utils/validation";

export const VNDB_STATUS_LABEL_IDS = [1, 2, 3, 4, 5] as const;
export const VNDB_VOTED_LABEL_ID = 7;

export type VndbCollectionField =
  | "status"
  | "vote"
  | "startDate"
  | "finishDate"
  | "notes";

export const VNDB_COLLECTION_FIELDS: readonly VndbCollectionField[] = [
  "status",
  "vote",
  "startDate",
  "finishDate",
  "notes",
];

// Local status 1-5 use VNDB's built-in status labels: Wishlist, Playing,
// Finished, Stalled, Dropped. Label 7 (Voted) is managed by VNDB from `vote`.
const STATUS_TO_LABEL: Record<Exclude<GameStatus, 0>, number> = {
  1: 5,
  2: 1,
  3: 2,
  4: 3,
  5: 4,
};

export function vndbStatusLabelId(status: GameStatus): number | null {
  if (status === 0) return null;
  return STATUS_TO_LABEL[status];
}

export function statusLabelPatch(
  status: GameStatus,
): Pick<VndbCollectionPatch, "labels_set" | "labels_unset"> {
  const target = vndbStatusLabelId(status);
  const patch: Pick<VndbCollectionPatch, "labels_set" | "labels_unset"> = {
    labels_unset: VNDB_STATUS_LABEL_IDS.filter((id) => id !== target),
  };
  if (target !== null) patch.labels_set = [target];
  return patch;
}

// One VNDB entry may in theory carry several status labels. Pick the first
// one in VNDB's built-in status order (Playing, Finished, Stalled, Dropped,
// Wishlist) so the result is deterministic.
const LABEL_TO_STATUS: Record<number, Exclude<GameStatus, 0>> = {
  1: 2,
  2: 3,
  3: 4,
  4: 5,
  5: 1,
};

export function vndbStatusFromLabels(
  labels: readonly { id: number }[],
): GameStatus | null {
  const ids = new Set(labels.map((label) => label.id));
  for (const labelId of VNDB_STATUS_LABEL_IDS) {
    if (ids.has(labelId)) return LABEL_TO_STATUS[labelId];
  }
  return null;
}

function normalizeLabelIds(
  value: number[] | undefined,
  label: string,
): number[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new ValidationError(`${label}格式无效`);
  }
  const unique = new Set<number>();
  for (const id of value) {
    if (
      !Number.isInteger(id) ||
      id <= 0 ||
      id === VNDB_VOTED_LABEL_ID
    ) {
      throw new ValidationError(`${label}包含无效的 VNDB 标签 ID`);
    }
    unique.add(id);
  }
  return [...unique];
}

/**
 * Validates and normalizes a PATCH payload for /ulist/<vn>. Empty values
 * intentionally mean "clear this field" and are preserved as null.
 */
export function sanitizeVndbCollectionPatch(
  input: VndbCollectionPatch,
): VndbCollectionPatch {
  if (typeof input !== "object" || input === null) {
    throw new ValidationError("VNDB 收藏更新内容格式无效");
  }
  const result: VndbCollectionPatch = {};

  if (input.vote !== undefined) {
    result.vote = validateOptionalIntegerInRange(
      input.vote,
      10,
      100,
      "VNDB 个人评分",
    );
  }
  if (input.started !== undefined) {
    result.started = validateDateString(input.started, "开始日期");
  }
  if (input.finished !== undefined) {
    result.finished = validateDateString(input.finished, "完成日期");
  }
  if (input.notes !== undefined) {
    if (input.notes !== null && typeof input.notes !== "string") {
      throw new ValidationError("备注必须是文本");
    }
    result.notes = validateOptionalString(input.notes, "备注", 100_000);
  }

  const labelsSet = normalizeLabelIds(input.labels_set, "设置标签");
  const labelsUnset = normalizeLabelIds(input.labels_unset, "取消标签");
  if (labelsSet !== undefined) result.labels_set = labelsSet;
  if (labelsUnset !== undefined) result.labels_unset = labelsUnset;
  if (labelsSet && labelsUnset) {
    const unset = new Set(labelsUnset);
    if (labelsSet.some((id) => unset.has(id))) {
      throw new ValidationError("同一个 VNDB 标签不能同时设置和取消");
    }
  }

  const meaningful = Object.values(result).some((value) =>
    Array.isArray(value) ? value.length > 0 : value !== undefined,
  );
  if (!meaningful) {
    throw new ValidationError("没有需要同步的 VNDB 字段");
  }
  return result;
}

export function buildVndbCollectionPatch(
  game: Pick<Game, "status" | "vote" | "startDate" | "finishDate" | "notes">,
  fields: readonly VndbCollectionField[] = VNDB_COLLECTION_FIELDS,
): VndbCollectionPatch {
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new ValidationError("请选择要同步的 VNDB 收藏字段");
  }
  for (const field of fields) {
    if (!VNDB_COLLECTION_FIELDS.includes(field)) {
      throw new ValidationError("包含不支持的 VNDB 同步字段");
    }
  }
  const selected = new Set(fields);
  const patch: VndbCollectionPatch = {};

  // Empty local values mean "unknown", not "clear the cloud value". Unknown
  // fields are filled from the VNDB account entry before this builder runs.
  if (selected.has("status") && game.status !== 0) {
    Object.assign(patch, statusLabelPatch(game.status));
  }
  if (selected.has("vote") && game.vote != null) patch.vote = game.vote;
  if (selected.has("startDate") && game.startDate) patch.started = game.startDate;
  if (selected.has("finishDate") && game.finishDate) patch.finished = game.finishDate;
  if (selected.has("notes") && game.notes?.trim()) patch.notes = game.notes;

  if (Object.keys(patch).length === 0) return {};
  return sanitizeVndbCollectionPatch(patch);
}

export interface VndbLocalMerge {
  patch: GameUpdatePatch;
  mergedFields: VndbCollectionField[];
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Fills only unknown local collection fields (status 0, null vote/dates,
 * empty notes) from a VNDB account entry. Known local values are never
 * changed here; they win when pushing back to VNDB.
 */
export function mergeVndbEntryIntoLocal(
  game: Pick<
    Game,
    "status" | "vote" | "startDate" | "finishDate" | "notes"
  >,
  entry: VndbUserEntry | null,
): VndbLocalMerge {
  const patch: GameUpdatePatch = {};
  const mergedFields: VndbCollectionField[] = [];
  if (!entry) return { patch, mergedFields };

  if (game.status === 0) {
    const cloudStatus = vndbStatusFromLabels(entry.labels);
    if (cloudStatus != null) {
      patch.status = cloudStatus;
      mergedFields.push("status");
    }
  }
  if (
    game.vote == null &&
    entry.vote != null &&
    entry.vote >= 10 &&
    entry.vote <= 100
  ) {
    patch.vote = entry.vote;
    mergedFields.push("vote");
  }
  if (game.startDate == null && entry.started && ISO_DATE.test(entry.started)) {
    patch.startDate = entry.started;
    mergedFields.push("startDate");
  }
  if (game.finishDate == null && entry.finished && ISO_DATE.test(entry.finished)) {
    patch.finishDate = entry.finished;
    mergedFields.push("finishDate");
  }
  if (!game.notes?.trim() && entry.notes?.trim()) {
    patch.notes = entry.notes;
    mergedFields.push("notes");
  }

  return { patch, mergedFields };
}
