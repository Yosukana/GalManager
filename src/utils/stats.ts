import type { Game } from "../types/domain";

export interface RatingHistogramBucket {
  score: number;
  count: number;
}

export interface RatingDifference {
  game: Game;
  personal: number;
  vndb: number;
  diff: number;
}

export interface DifferenceSummary {
  count: number;
  mean: number;
  mae: number;
  above: number;
  below: number;
  equal: number;
}

/** 将 0–100 的内部个人评分四舍五入到 1–10 分，用于直方图分箱。 */
export function personalRatingBucket(vote: number): number {
  return Math.min(10, Math.max(1, Math.round(vote / 10)));
}

export function buildRatingHistogram(
  games: ReadonlyArray<Pick<Game, "vote">>,
): RatingHistogramBucket[] {
  const counts = new Array<number>(10).fill(0);
  for (const game of games) {
    if (game.vote == null || !Number.isFinite(game.vote)) continue;
    counts[personalRatingBucket(game.vote) - 1] += 1;
  }
  return counts
    .map((count, index) => ({ score: index + 1, count }))
    .reverse();
}

export function buildRatingDifferences(games: ReadonlyArray<Game>): RatingDifference[] {
  return games
    .filter(
      (game): game is Game & { vote: number; vndbAverage: number } =>
        game.vote != null && game.vndbAverage != null,
    )
    .map((game) => ({
      game,
      personal: game.vote / 10,
      vndb: game.vndbAverage / 10,
      diff: (game.vote - game.vndbAverage) / 10,
    }));
}

export function summarizeRatingDifferences(
  rows: ReadonlyArray<Pick<RatingDifference, "diff">>,
): DifferenceSummary {
  if (!rows.length) {
    return { count: 0, mean: 0, mae: 0, above: 0, below: 0, equal: 0 };
  }
  const mean = rows.reduce((sum, row) => sum + row.diff, 0) / rows.length;
  const mae = rows.reduce((sum, row) => sum + Math.abs(row.diff), 0) / rows.length;
  const above = rows.filter((row) => row.diff > 0.0001).length;
  const below = rows.filter((row) => row.diff < -0.0001).length;
  return {
    count: rows.length,
    mean,
    mae,
    above,
    below,
    equal: rows.length - above - below,
  };
}

export interface CalendarDay<T> {
  date: string;
  starts: T[];
  finishes: T[];
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

/** 将年度开始/完成记录按日期合并到同一张日历数据中。 */
export function buildCalendarDays<
  T extends { startDate: string | null; finishDate: string | null },
>(games: ReadonlyArray<T>, year: number): Map<string, CalendarDay<T>> {
  const prefix = `${year}-`;
  const days = new Map<string, CalendarDay<T>>();
  const add = (
    date: string | null,
    kind: "starts" | "finishes",
    game: T,
  ): void => {
    if (!date || !date.startsWith(prefix) || !isValidIsoDate(date)) return;
    const day = days.get(date) ?? { date, starts: [], finishes: [] };
    day[kind].push(game);
    days.set(date, day);
  };
  for (const game of games) {
    add(game.startDate, "starts", game);
    add(game.finishDate, "finishes", game);
  }
  return days;
}
