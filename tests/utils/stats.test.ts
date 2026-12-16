import { describe, expect, it } from "vitest";
import {
  buildCalendarDays,
  buildRatingDifferences,
  buildRatingHistogram,
  personalRatingBucket,
  summarizeRatingDifferences,
} from "../../src/utils/stats";
import type { Game } from "../../src/types/domain";

function game(
  id: string,
  overrides: Partial<Game> = {},
): Game {
  return {
    id,
    directoryPath: `C:\\Games\\${id}`,
    exePath: null,
    workingDir: null,
    launchArgs: "",
    displayTitle: id,
    status: 0,
    vote: null,
    startDate: null,
    finishDate: null,
    playedMinutes: null,
    notes: null,
    ratingVndb: null,
    ratingBangumi: null,
    addedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    lastPlayedAt: null,
    vndbAverage: null,
    vndbTitleOriginal: null,
    vndbTitleZhHans: null,
    vndbTitleEn: null,
    displayTitleCustom: false,
    coverUrl: null,
    coverSource: null,
    ...overrides,
  };
}

describe("rating statistics", () => {
  it("rounds personal votes to ten-point histogram buckets", () => {
    expect(personalRatingBucket(82)).toBe(8);
    expect(personalRatingBucket(88)).toBe(9);
    expect(personalRatingBucket(85)).toBe(9);
    expect(personalRatingBucket(100)).toBe(10);
    expect(personalRatingBucket(1)).toBe(1);

    const histogram = buildRatingHistogram([
      { vote: 82 },
      { vote: 88 },
      { vote: null },
      { vote: 60 },
    ]);
    expect(histogram).toHaveLength(10);
    expect(histogram.map((bucket) => bucket.score)).toEqual([
      10, 9, 8, 7, 6, 5, 4, 3, 2, 1,
    ]);
    expect(histogram.find((bucket) => bucket.score === 6)?.count).toBe(1);
    expect(histogram.find((bucket) => bucket.score === 8)?.count).toBe(1);
    expect(histogram.find((bucket) => bucket.score === 9)?.count).toBe(1);
  });

  it("computes ten-point personal/VNDB differences only for games with both scores", () => {
    const rows = buildRatingDifferences([
      game("a", { vote: 82, vndbAverage: 80.5 }),
      game("b", { vote: 70, vndbAverage: null }),
      game("c", { vote: null, vndbAverage: 85 }),
      game("d", { vote: 90, vndbAverage: 85 }),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].personal).toBeCloseTo(8.2);
    expect(rows[0].vndb).toBeCloseTo(8.05);
    expect(rows[0].diff).toBeCloseTo(0.15);

    const summary = summarizeRatingDifferences(rows);
    expect(summary.count).toBe(2);
    expect(summary.mean).toBeCloseTo(0.325);
    expect(summary.mae).toBeCloseTo(0.325);
    expect(summary.above).toBe(2);
    expect(summary.below).toBe(0);
    expect(summary.equal).toBe(0);
  });

  it("merges starts and finishes by date within the selected year", () => {
    const games = [
      game("a", { startDate: "2025-03-01", finishDate: "2025-03-10" }),
      game("b", { startDate: "2025-03-10", finishDate: "2025-04-02" }),
      game("c", { startDate: "2024-12-31", finishDate: "invalid" }),
    ];
    const calendar = buildCalendarDays(games, 2025);
    expect(calendar.get("2025-03-01")?.starts.map((item) => item.id)).toEqual(["a"]);
    expect(calendar.get("2025-03-10")?.finishes.map((item) => item.id)).toEqual(["a"]);
    expect(calendar.get("2025-03-10")?.starts.map((item) => item.id)).toEqual(["b"]);
    expect(calendar.get("2025-04-02")?.finishes.map((item) => item.id)).toEqual(["b"]);
    expect(calendar.has("2024-12-31")).toBe(false);
    expect(calendar.has("invalid")).toBe(false);
  });
});
