import type { VndbVn } from "../types/vndb";
import { formatPersonalRating } from "./rating";

const LANGUAGE_LABELS: Record<string, string> = {
  ja: "日本語",
  en: "English",
  "zh-Hans": "简体中文",
  "zh-Hant": "繁體中文",
  ko: "한국어",
  ru: "Русский",
  fr: "Français",
  de: "Deutsch",
  es: "Español",
  it: "Italiano",
};

const PLATFORM_LABELS: Record<string, string> = {
  win: "Windows",
  lin: "Linux",
  mac: "macOS",
  web: "Web",
  and: "Android",
  ios: "iOS",
  swi: "Switch",
  ps1: "PlayStation",
  ps2: "PlayStation 2",
  ps3: "PlayStation 3",
  ps4: "PlayStation 4",
  ps5: "PlayStation 5",
  psp: "PSP",
  vita: "PS Vita",
  xb1: "Xbox One",
  xb2: "Xbox Series",
};

const DEVSTATUS_LABELS: Record<number, string> = {
  0: "已完成",
  1: "开发中",
  2: "已取消",
};

export function formatVndbLanguage(value: string): string {
  return LANGUAGE_LABELS[value] ?? value;
}

export function formatVndbPlatform(value: string): string {
  return PLATFORM_LABELS[value] ?? value;
}

export function formatVndbDevStatus(value: number): string {
  return DEVSTATUS_LABELS[value] ?? `未知（${value}）`;
}

export function formatVndbScore(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "暂无评分";
  return formatPersonalRating(value);
}

export interface VndbTitleVariants {
  original: string | null;
  zhHans: string | null;
  en: string | null;
}

export function extractVndbTitleVariants(vn: VndbVn): VndbTitleVariants {
  const titles = Array.isArray(vn.titles) ? vn.titles : [];
  const mainTitle = titles.find((item) => item.main)?.title ?? null;
  const original =
    titles.find((item) => item.lang === vn.olang)?.title ??
    mainTitle ??
    vn.title ??
    null;
  return {
    original,
    zhHans: titles.find((item) => item.lang === "zh-Hans")?.title ?? null,
    en: titles.find((item) => item.lang === "en")?.title ?? null,
  };
}

export function formatVndbLength(minutes: number | null | undefined): string {
  if (minutes == null || !Number.isFinite(minutes) || minutes <= 0) return "未知";
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  if (hours === 0) return `${rest} 分钟`;
  return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分钟`;
}

export function formatVndbDate(value: string | null | undefined): string {
  if (!value) return "未知";
  if (value === "TBA") return "未定";
  return value;
}

export function formatVndbTimestamp(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return "未知";
  const date = new Date(value * 1000);
  if (Number.isNaN(date.getTime())) return "未知";
  return date.toLocaleString("zh-CN", { hour12: false });
}
