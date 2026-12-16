export const GAME_STATUSES = [0, 1, 2, 3, 4, 5] as const;
export type GameStatus = (typeof GAME_STATUSES)[number];

export const GAME_STATUS_LABELS: Record<GameStatus, string> = {
  0: "未知",
  1: "想玩",
  2: "在玩",
  3: "玩过",
  4: "搁置",
  5: "抛弃",
};

export const TITLE_KINDS = ["original", "romaji", "zh", "alias", "folder"] as const;
export type TitleKind = (typeof TITLE_KINDS)[number];

export const GAME_COVER_SOURCES = ["vndb", "custom"] as const;
export type GameCoverSource = (typeof GAME_COVER_SOURCES)[number];

export const NAME_LANGUAGES = ["original", "zh-Hans", "en"] as const;
export type NameLanguage = (typeof NAME_LANGUAGES)[number];

export const GAME_LIST_COLUMNS = [
  "status",
  "vote",
  "startDate",
  "finishDate",
  "vndbAverage",
  "notes",
] as const;
export type GameListColumn = (typeof GAME_LIST_COLUMNS)[number];

export interface Game {
  id: string;
  directoryPath: string;
  exePath: string | null;
  workingDir: string | null;
  launchArgs: string | null;
  displayTitle: string;
  status: GameStatus;
  vote: number | null;
  startDate: string | null;
  finishDate: string | null;
  playedMinutes: number | null;
  notes: string | null;
  ratingVndb: number | null;
  vndbAverage: number | null;
  vndbTitleOriginal: string | null;
  vndbTitleZhHans: string | null;
  vndbTitleEn: string | null;
  displayTitleCustom: boolean;
  ratingBangumi: number | null;
  addedAt: string;
  updatedAt: string;
  lastPlayedAt: string | null;
  coverUrl: string | null;
  coverSource: GameCoverSource | null;
}

export interface GameTitle {
  gameId: string;
  kind: TitleKind;
  language: string;
  title: string;
}

export interface Label {
  id: number;
  name: string;
  color: string | null;
  position: number;
  groupId: number | null;
}

export interface LabelGroup {
  id: number;
  name: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export const LINK_PROVIDERS = ["vndb", "bangumi"] as const;
export type LinkProvider = (typeof LINK_PROVIDERS)[number];

export interface ExternalLink {
  gameId: string;
  provider: LinkProvider;
  externalId: string;
  matchedTitle: string | null;
  url: string | null;
  linkedAt: string;
}

export interface GameDetail extends Game {
  titles: GameTitle[];
  labels: Label[];
  externalLinks: ExternalLink[];
}

export interface TitleInput {
  kind: TitleKind;
  language?: string | null;
  title: string;
}

export interface GameCreateInput {
  directoryPath: string;
  displayTitle: string;
  exePath?: string | null;
  workingDir?: string | null;
  launchArgs?: string | null;
  status?: GameStatus;
  vote?: number | null;
  startDate?: string | null;
  finishDate?: string | null;
  playedMinutes?: number | null;
  notes?: string | null;
  ratingVndb?: number | null;
  vndbAverage?: number | null;
  vndbTitleOriginal?: string | null;
  vndbTitleZhHans?: string | null;
  vndbTitleEn?: string | null;
  displayTitleCustom?: boolean;
  ratingBangumi?: number | null;
  titles?: TitleInput[];
  labelIds?: number[];
}

export interface GameUpdatePatch {
  directoryPath?: string;
  displayTitle?: string;
  exePath?: string | null;
  workingDir?: string | null;
  launchArgs?: string | null;
  status?: GameStatus;
  vote?: number | null;
  startDate?: string | null;
  finishDate?: string | null;
  playedMinutes?: number | null;
  notes?: string | null;
  ratingVndb?: number | null;
  vndbAverage?: number | null;
  vndbTitleOriginal?: string | null;
  vndbTitleZhHans?: string | null;
  vndbTitleEn?: string | null;
  displayTitleCustom?: boolean;
  ratingBangumi?: number | null;
  lastPlayedAt?: string | null;
  titles?: TitleInput[];
  labelIds?: number[];
}

export const GAME_SORT_FIELDS = [
  "title",
  "status",
  "vote",
  "startDate",
  "finishDate",
  "vndbAverage",
] as const;
export type GameSortField = (typeof GAME_SORT_FIELDS)[number];
export type SortDirection = "asc" | "desc";

export const GAME_SORT_DEFAULT_DIRECTION: Record<GameSortField, SortDirection> = {
  title: "asc",
  status: "asc",
  vote: "desc",
  startDate: "desc",
  finishDate: "desc",
  vndbAverage: "desc",
};

export interface GameListOptions {
  search?: string;
  status?: GameStatus;
  labelId?: number;
  labelGroupId?: number;
  sortBy?: GameSortField;
  sortDir?: SortDirection;
  nameLanguage?: NameLanguage;
}

export type LabelListScopeType = "group" | "label";
export type LabelListEntityType = "game" | "character";

export interface LabelListScope {
  type: LabelListScopeType;
  id: number;
}

export interface PagedGameListOptions extends GameListOptions {
  page?: number;
  pageSize?: number;
}

export interface GameListPage {
  items: Game[];
  total: number;
  page: number;
  pageSize: number;
}

export interface LibraryRoot {
  id: number;
  path: string;
  addedAt: string;
}
