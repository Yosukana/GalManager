/**
 * 内部评分始终保存为 0–100 的整数（或 VNDB 的 0–100 小数），
 * 界面统一按十分制、一位小数展示和编辑。
 */
export function formatPersonalRating(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return (value / 10).toFixed(1);
}

export function personalRatingToStored(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.round(value * 10);
}

export function storedPersonalRatingToDisplay(
  value: number | null | undefined,
): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return value / 10;
}
