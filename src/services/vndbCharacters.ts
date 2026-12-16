import type {
  CharacterProfile,
  CharacterRole,
  CharacterVoiceActor,
} from "../types/character";
import type {
  VndbCharacter,
  VndbVn,
  VndbVoiceActor,
} from "../types/vndb";

export interface MappedGameCharacter {
  profile: CharacterProfile;
  role: CharacterRole;
  spoiler: number;
  voiceActors: CharacterVoiceActor[];
}

function isCharacterRole(value: string): value is CharacterRole {
  return value === "main" || value === "primary";
}

function optionalNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function optionalString(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function pairValue(value: [string | null, string | null] | null): [string | null, string | null] {
  if (!Array.isArray(value)) return [null, null];
  return [
    optionalString(value[0]),
    optionalString(value[1]),
  ];
}

function voiceActorCharacterIds(voiceActor: VndbVoiceActor): string[] {
  const character: unknown = voiceActor.character;
  if (Array.isArray(character)) {
    return character
      .map((entry) => (typeof entry === "object" && entry !== null && typeof (entry as { id?: unknown }).id === "string" ? (entry as { id: string }).id : null))
      .filter((id): id is string => id !== null);
  }
  if (
    typeof character === "object" &&
    character !== null &&
    typeof (character as { id?: unknown }).id === "string"
  ) {
    return [(character as { id: string }).id];
  }
  return [];
}

function voiceActorsFor(
  vn: VndbVn | null | undefined,
  characterId: string,
): CharacterVoiceActor[] {
  const result: CharacterVoiceActor[] = [];
  const seen = new Set<string>();
  for (const voiceActor of vn?.va ?? []) {
    if (!voiceActorCharacterIds(voiceActor).includes(characterId)) continue;
    const staff = voiceActor.staff;
    if (!staff || seen.has(staff.id)) continue;
    seen.add(staff.id);
    result.push({
      id: staff.id,
      name: staff.name,
      original: optionalString(staff.original),
    });
  }
  return result;
}

/**
 * Maps only the main/primary characters of a VN into profiles for storage.
 * VNDB can list the same character several times for different releases of
 * the same VN; the strongest role (main > primary) and lowest spoiler level
 * are kept for that VN.
 */
export function mapVndbCharactersForVn(
  vnId: string,
  characters: readonly VndbCharacter[],
  vn?: VndbVn | null,
): MappedGameCharacter[] {
  const mapped: MappedGameCharacter[] = [];
  for (const character of characters) {
    const appearances = character.vns.filter(
      (entry) => entry.id === vnId && isCharacterRole(entry.role),
    );
    if (!appearances.length) continue;
    const hasMain = appearances.some((entry) => entry.role === "main");
    const role: CharacterRole = hasMain ? "main" : "primary";
    const roleAppearances = appearances.filter((entry) => entry.role === role);
    const spoiler = roleAppearances.reduce(
      (minimum, entry) =>
        Math.min(minimum, Math.min(2, Math.max(0, Math.trunc(optionalNumber(entry.spoiler) ?? 0)))),
      2,
    );
    const name = optionalString(character.name);
    if (!name) continue;
    const [sexApparent, sexReal] = pairValue(character.sex);
    const [genderApparent, genderReal] = pairValue(character.gender);
    const birthday = Array.isArray(character.birthday) ? character.birthday : null;
    const profile: CharacterProfile = {
      vndbId: character.id,
      name,
      originalName: optionalString(character.original),
      imageUrl: optionalString(character.image?.url),
      aliases: character.aliases
        .map((alias) => alias.trim())
        .filter((alias, index, list) => Boolean(alias) && list.indexOf(alias) === index),
      sexApparent,
      sexReal,
      genderApparent,
      genderReal,
      bloodType: optionalString(character.blood_type),
      birthdayMonth: birthday ? optionalNumber(birthday[0]) : null,
      birthdayDay: birthday ? optionalNumber(birthday[1]) : null,
      age: optionalNumber(character.age),
      heightCm: optionalNumber(character.height),
      weightKg: optionalNumber(character.weight),
      bustCm: optionalNumber(character.bust),
      waistCm: optionalNumber(character.waist),
      hipsCm: optionalNumber(character.hips),
      cupSize: optionalString(character.cup),
    };
    mapped.push({
      profile,
      role,
      spoiler,
      voiceActors: voiceActorsFor(vn, character.id),
    });
  }
  return mapped;
}
