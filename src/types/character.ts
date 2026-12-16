import type { GameStatus, Label } from "./domain";

export const CHARACTER_ROLES = ["main", "primary"] as const;

export type CharacterRole = (typeof CHARACTER_ROLES)[number];

export const CHARACTER_ROLE_LABELS: Record<CharacterRole, string> = {
  main: "主人公",
  primary: "主要角色",
};

export interface CharacterVoiceActor {
  id: string;
  name: string;
  original: string | null;
}

export interface CharacterProfile {
  vndbId: string;
  name: string;
  originalName: string | null;
  imageUrl: string | null;
  aliases: string[];
  sexApparent: string | null;
  sexReal: string | null;
  genderApparent: string | null;
  genderReal: string | null;
  bloodType: string | null;
  birthdayMonth: number | null;
  birthdayDay: number | null;
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  bustCm: number | null;
  waistCm: number | null;
  hipsCm: number | null;
  cupSize: string | null;
}

export interface GameCharacter extends CharacterProfile {
  characterId: string;
  role: CharacterRole;
  spoiler: number;
  voiceActors: CharacterVoiceActor[];
}

export interface CharacterGameAppearance {
  gameId: string;
  displayTitle: string;
  displayTitleCustom: boolean;
  vndbTitleOriginal: string | null;
  vndbTitleZhHans: string | null;
  vndbTitleEn: string | null;
  status: GameStatus;
  role: CharacterRole;
  spoiler: number;
}

export interface CharacterDetail extends CharacterProfile {
  characterId: string;
  appearances: CharacterGameAppearance[];
  labels: Label[];
  notes: string | null;
}

export interface LabeledCharacter {
  characterId: string;
  name: string;
  originalName: string | null;
  aliases: string[];
  imageUrl: string | null;
  labels: Label[];
}
