import type { Game, NameLanguage } from "../types/domain";

export interface LocalizedCharacterName {
  name: string;
  originalName: string | null;
  aliases?: readonly string[];
}

/**
 * Resolves the title shown for a game. A local rename always wins; otherwise
 * the VNDB title for the selected language is used when one is available.
 */
export function resolveGameTitle(
  game: Pick<
    Game,
    | "displayTitle"
    | "displayTitleCustom"
    | "vndbTitleOriginal"
    | "vndbTitleZhHans"
    | "vndbTitleEn"
  >,
  language: NameLanguage,
): string {
  if (game.displayTitleCustom) return game.displayTitle;
  const localized =
    language === "zh-Hans"
      ? game.vndbTitleZhHans
      : language === "en"
        ? game.vndbTitleEn
        : game.vndbTitleOriginal;
  return localized || game.vndbTitleOriginal || game.displayTitle;
}

/**
 * VNDB only exposes one romanized name and an original-language name for a
 * character. For Simplified Chinese we use an alias that reads as Chinese
 * (CJK text without kana), and otherwise fall back to the original name.
 */
export function resolveCharacterName(
  character: LocalizedCharacterName,
  language: NameLanguage,
): string {
  if (language === "en") return character.name || character.originalName || "";
  if (language === "original") {
    return character.originalName || character.name || "";
  }
  const chineseAlias = character.aliases?.find(
    (alias) =>
      /[\u3400-\u9fff]/.test(alias) && !/[\u3040-\u30ff]/.test(alias),
  );
  return chineseAlias || character.originalName || character.name || "";
}
