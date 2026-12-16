import { ValidationError } from "../errors";
import type { SqlExecutor } from "../db/executor";
import {
  CHARACTER_ROLES,
  type CharacterDetail,
  type CharacterProfile,
  type CharacterRole,
  type CharacterVoiceActor,
  type GameCharacter,
  type LabeledCharacter,
} from "../types/character";
import type { Label } from "../types/domain";
import { assertPositiveInteger } from "../utils/validation";

interface CharacterRow {
  id: string;
  name: string;
  original_name: string | null;
  image_url: string | null;
  notes: string | null;
  sex_apparent: string | null;
  sex_real: string | null;
  gender_apparent: string | null;
  gender_real: string | null;
  blood_type: string | null;
  birthday_month: number | null;
  birthday_day: number | null;
  age: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  bust_cm: number | null;
  waist_cm: number | null;
  hips_cm: number | null;
  cup_size: string | null;
}

interface CharacterAliasRow {
  character_id: string;
  alias: string;
}

interface CharacterAppearanceGameRow {
  game_id: string;
  display_title: string;
  display_title_custom: number;
  vndb_title_original: string | null;
  vndb_title_zh_hans: string | null;
  vndb_title_en: string | null;
  status: number;
  role: CharacterRole;
  spoiler: number;
}

interface CharacterLabelRow {
  character_id: string;
  id: number;
  name: string;
  color: string | null;
  position: number;
  group_id: number | null;
}

export interface CharacterAppearanceInput {
  characterId: string;
  role: CharacterRole;
  spoiler: number;
  voiceActors: CharacterVoiceActor[];
}

const VNDB_CHARACTER_ID_PATTERN = /^c\d+$/;

function characterIdFor(vndbId: string): string {
  return `character_${vndbId}`;
}

function requireText(value: string, label: string, maxLength = 300): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new ValidationError(`${label}不能为空`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${label}不能超过 ${maxLength} 个字符`);
  }
  return trimmed;
}

function optionalText(
  value: string | null | undefined,
  label: string,
  maxLength: number,
): string | null {
  if (value == null) return null;
  if (typeof value !== "string") {
    throw new ValidationError(`${label}格式无效`);
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${label}不能超过 ${maxLength} 个字符`);
  }
  return trimmed;
}

function optionalInteger(
  value: number | null | undefined,
  label: string,
  min = 0,
  max = 100_000,
): number | null {
  if (value == null) return null;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ValidationError(`${label}格式无效`);
  }
  return value;
}

function validateSpoiler(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0 || value > 2) {
    throw new ValidationError(`${label}必须是 0、1 或 2`);
  }
  return value;
}

function normalizeProfile(profile: CharacterProfile): CharacterProfile {
  const vndbId = requireText(profile.vndbId, "VNDB 角色 ID", 40);
  if (!VNDB_CHARACTER_ID_PATTERN.test(vndbId)) {
    throw new ValidationError("VNDB 角色 ID 格式不正确，应类似 c12345");
  }
  const aliases: string[] = [];
  const seenAliases = new Set<string>();
  for (const alias of profile.aliases) {
    const normalized = requireText(alias, "角色别名", 200);
    if (!seenAliases.has(normalized)) {
      seenAliases.add(normalized);
      aliases.push(normalized);
    }
  }
  return {
    vndbId,
    name: requireText(profile.name, "角色名称", 300),
    originalName: optionalText(profile.originalName, "角色原名", 300),
    imageUrl: optionalText(profile.imageUrl, "角色图片地址", 2_000),
    aliases,
    sexApparent: optionalText(profile.sexApparent, "角色表面性别", 20),
    sexReal: optionalText(profile.sexReal, "角色真实性别", 20),
    genderApparent: optionalText(profile.genderApparent, "角色表面性别认同", 20),
    genderReal: optionalText(profile.genderReal, "角色真实性别认同", 20),
    bloodType: optionalText(profile.bloodType, "角色血型", 20),
    birthdayMonth: optionalInteger(profile.birthdayMonth, "角色生日月份", 1, 12),
    birthdayDay: optionalInteger(profile.birthdayDay, "角色生日日期", 0, 31),
    age: optionalInteger(profile.age, "角色年龄", 0, 1_000),
    heightCm: optionalInteger(profile.heightCm, "角色身高", 0, 1_000),
    weightKg: optionalInteger(profile.weightKg, "角色体重", 0, 1_000),
    bustCm: optionalInteger(profile.bustCm, "角色胸围", 0, 1_000),
    waistCm: optionalInteger(profile.waistCm, "角色腰围", 0, 1_000),
    hipsCm: optionalInteger(profile.hipsCm, "角色臀围", 0, 1_000),
    cupSize: optionalText(profile.cupSize, "角色罩杯", 20),
  };
}

function parseVoiceActors(value: string): CharacterVoiceActor[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CharacterVoiceActor =>
          typeof item === "object" &&
          item !== null &&
          typeof (item as CharacterVoiceActor).id === "string" &&
          typeof (item as CharacterVoiceActor).name === "string",
      )
      .map((item) => ({
        id: item.id,
        name: item.name,
        original: typeof item.original === "string" ? item.original : null,
      }));
  } catch {
    return [];
  }
}

export class CharactersRepository {
  private readonly db: SqlExecutor;
  private readonly now: () => string;

  constructor(db: SqlExecutor, now: () => string = () => new Date().toISOString()) {
    this.db = db;
    this.now = now;
  }

  async upsertVndbCharacter(profileInput: CharacterProfile): Promise<string> {
    const profile = normalizeProfile(profileInput);
    const existing = await this.db.select<Array<{ character_id: string }>>(
      "SELECT character_id FROM character_links WHERE provider = 'vndb' AND external_id = ?",
      [profile.vndbId],
    );
    const characterId = existing[0]?.character_id ?? characterIdFor(profile.vndbId);
    const timestamp = this.now();
    await this.db.execute(
      `INSERT INTO characters (
        id, name, original_name, image_url, created_at, updated_at,
        sex_apparent, sex_real, gender_apparent, gender_real, blood_type,
        birthday_month, birthday_day, age, height_cm, weight_kg, bust_cm,
        waist_cm, hips_cm, cup_size
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        original_name = excluded.original_name,
        image_url = excluded.image_url,
        updated_at = excluded.updated_at,
        sex_apparent = excluded.sex_apparent,
        sex_real = excluded.sex_real,
        gender_apparent = excluded.gender_apparent,
        gender_real = excluded.gender_real,
        blood_type = excluded.blood_type,
        birthday_month = excluded.birthday_month,
        birthday_day = excluded.birthday_day,
        age = excluded.age,
        height_cm = excluded.height_cm,
        weight_kg = excluded.weight_kg,
        bust_cm = excluded.bust_cm,
        waist_cm = excluded.waist_cm,
        hips_cm = excluded.hips_cm,
        cup_size = excluded.cup_size`,
      [
        characterId,
        profile.name,
        profile.originalName,
        profile.imageUrl,
        timestamp,
        timestamp,
        profile.sexApparent,
        profile.sexReal,
        profile.genderApparent,
        profile.genderReal,
        profile.bloodType,
        profile.birthdayMonth,
        profile.birthdayDay,
        profile.age,
        profile.heightCm,
        profile.weightKg,
        profile.bustCm,
        profile.waistCm,
        profile.hipsCm,
        profile.cupSize,
      ],
    );
    await this.db.execute(
      `INSERT INTO character_links (character_id, provider, external_id, linked_at)
       VALUES (?, 'vndb', ?, ?)
       ON CONFLICT(character_id, provider) DO UPDATE SET external_id = excluded.external_id`,
      [characterId, profile.vndbId, timestamp],
    );
    await this.db.execute(
      "DELETE FROM character_aliases WHERE character_id = ?",
      [characterId],
    );
    for (const [position, alias] of profile.aliases.entries()) {
      await this.db.execute(
        "INSERT INTO character_aliases (character_id, alias, position) VALUES (?, ?, ?)",
        [characterId, alias, position],
      );
    }
    return characterId;
  }

  async setGameCharacters(
    gameId: string,
    entries: readonly CharacterAppearanceInput[],
  ): Promise<void> {
    const id = requireText(gameId, "游戏 ID", 200);
    const seen = new Set<string>();
    const normalized = entries.map((entry) => {
      const characterId = requireText(entry.characterId, "角色 ID", 200);
      if (seen.has(characterId)) {
        throw new ValidationError("同一游戏中的角色不能重复");
      }
      seen.add(characterId);
      if (!(CHARACTER_ROLES as readonly string[]).includes(entry.role)) {
        throw new ValidationError("角色定位无效，只支持主人公或主要角色");
      }
      return {
        characterId,
        role: entry.role,
        spoiler: validateSpoiler(entry.spoiler, "角色登场剧透等级"),
        voiceActors: entry.voiceActors,
      };
    });
    await this.db.execute(
      "DELETE FROM character_appearances WHERE game_id = ?",
      [id],
    );
    for (const entry of normalized) {
      await this.db.execute(
        `INSERT INTO character_appearances
          (character_id, game_id, role, spoiler, voice_actors_json)
         VALUES (?, ?, ?, ?, ?)`,
        [
          entry.characterId,
          id,
          entry.role,
          entry.spoiler,
          JSON.stringify(entry.voiceActors),
        ],
      );
    }
  }

  async clearGameCharacters(gameId: string): Promise<void> {
    await this.db.execute(
      "DELETE FROM character_appearances WHERE game_id = ?",
      [gameId],
    );
  }

  async listByGame(gameId: string): Promise<GameCharacter[]> {
    const rows = await this.db.select<
      Array<CharacterRow & { role: CharacterRole; spoiler: number; voice_actors_json: string; game_id: string }>
    >(
      `SELECT c.*, a.game_id, a.role, a.spoiler, a.voice_actors_json
       FROM character_appearances a
       JOIN characters c ON c.id = a.character_id
       WHERE a.game_id = ?
       ORDER BY CASE a.role WHEN 'main' THEN 0 ELSE 1 END,
                c.name COLLATE NOCASE ASC,
                c.id ASC`,
      [gameId],
    );
    const characterIds = rows.map((row) => row.id);
    const aliases = await this.loadAliases(characterIds);
    return rows.map((row) => ({
      ...this.toProfile(row, aliases.get(row.id) ?? []),
      characterId: row.id,
      role: row.role,
      spoiler: row.spoiler,
      voiceActors: parseVoiceActors(row.voice_actors_json),
    }));
  }

  async getCharacter(characterId: string): Promise<CharacterDetail | null> {
    const id = requireText(characterId, "角色 ID", 200);
    const rows = await this.db.select<CharacterRow[]>(
      "SELECT * FROM characters WHERE id = ?",
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    const [aliases, labels] = await Promise.all([
      this.loadAliases([id]),
      this.loadLabels([id]),
    ]);
    const linkRows = await this.db.select<Array<{ external_id: string }>>(
      "SELECT external_id FROM character_links WHERE character_id = ? AND provider = 'vndb'",
      [id],
    );
    const appearances = await this.db.select<CharacterAppearanceGameRow[]>(
      `SELECT a.game_id, g.display_title, g.display_title_custom,
              g.vndb_title_original, g.vndb_title_zh_hans, g.vndb_title_en,
              g.status, a.role, a.spoiler
       FROM character_appearances a
       JOIN games g ON g.id = a.game_id
       WHERE a.character_id = ?
       ORDER BY g.display_title COLLATE NOCASE ASC`,
      [id],
    );
    return {
      ...this.toProfile(
        row,
        aliases.get(id) ?? [],
        linkRows[0]?.external_id ?? "",
      ),
      characterId: id,
      labels: labels.get(id) ?? [],
      notes: row.notes ?? null,
      appearances: appearances.map((appearance) => ({
        gameId: appearance.game_id,
        displayTitle: appearance.display_title,
        displayTitleCustom: appearance.display_title_custom === 1,
        vndbTitleOriginal: appearance.vndb_title_original,
        vndbTitleZhHans: appearance.vndb_title_zh_hans,
        vndbTitleEn: appearance.vndb_title_en,
        status: appearance.status as CharacterDetail["appearances"][number]["status"],
        role: appearance.role,
        spoiler: appearance.spoiler,
      })),
    };
  }

  private async loadAliases(characterIds: readonly string[]): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();
    if (!characterIds.length) return result;
    const placeholders = characterIds.map(() => "?").join(", ");
    const rows = await this.db.select<CharacterAliasRow[]>(
      `SELECT character_id, alias FROM character_aliases
       WHERE character_id IN (${placeholders})
       ORDER BY character_id ASC, position ASC`,
      [...characterIds],
    );
    for (const row of rows) {
      const list = result.get(row.character_id) ?? [];
      list.push(row.alias);
      result.set(row.character_id, list);
    }
    return result;
  }

  async setCharacterLabels(
    characterId: string,
    labelIds: readonly number[],
  ): Promise<Label[]> {
    const id = requireText(characterId, "角色 ID", 200);
    const unique = [...new Set(labelIds)];
    for (const labelId of unique) assertPositiveInteger(labelId, "标签 ID");
    const exists = await this.db.select<{ id: string }[]>(
      "SELECT id FROM characters WHERE id = ?",
      [id],
    );
    if (!exists[0]) throw new ValidationError("角色不存在");
    if (unique.length) {
      const placeholders = unique.map(() => "?").join(", ");
      const found = await this.db.select<{ id: number }[]>(
        `SELECT id FROM labels WHERE id IN (${placeholders})`,
        unique,
      );
      if (found.length !== unique.length) throw new ValidationError("标签不存在");
    }
    await this.db.execute(
      "DELETE FROM character_labels WHERE character_id = ?",
      [id],
    );
    for (const labelId of unique) {
      await this.db.execute(
        "INSERT INTO character_labels (character_id, label_id) VALUES (?, ?)",
        [id, labelId],
      );
    }
    return (await this.loadLabels([id])).get(id) ?? [];
  }

  async setCharacterNotes(
    characterId: string,
    notes: string | null,
  ): Promise<CharacterDetail> {
    const id = requireText(characterId, "角色 ID", 200);
    const normalized = optionalText(notes, "角色备注", 100_000);
    const existing = await this.getCharacter(id);
    if (!existing) throw new ValidationError("角色不存在");
    await this.db.execute(
      "UPDATE characters SET notes = ?, updated_at = ? WHERE id = ?",
      [normalized, this.now(), id],
    );
    return (await this.getCharacter(id)) as CharacterDetail;
  }

  async listByLabel(labelId: number): Promise<LabeledCharacter[]> {
    const id = assertPositiveInteger(labelId, "标签 ID");
    const rows = await this.db.select<CharacterRow[]>(
      `SELECT DISTINCT c.* FROM characters c
       JOIN character_labels cl ON cl.character_id = c.id
       WHERE cl.label_id = ?
       ORDER BY c.name COLLATE NOCASE ASC, c.id ASC`,
      [id],
    );
    return this.toLabeledCharacters(rows);
  }

  async listByGroup(groupId: number): Promise<LabeledCharacter[]> {
    const id = assertPositiveInteger(groupId, "标签组 ID");
    const rows = await this.db.select<CharacterRow[]>(
      `SELECT DISTINCT c.* FROM characters c
       JOIN character_labels cl ON cl.character_id = c.id
       JOIN labels l ON l.id = cl.label_id
       WHERE l.group_id = ?
       ORDER BY c.name COLLATE NOCASE ASC, c.id ASC`,
      [id],
    );
    return this.toLabeledCharacters(rows);
  }

  private async toLabeledCharacters(
    rows: readonly CharacterRow[],
  ): Promise<LabeledCharacter[]> {
    const characterIds = rows.map((row) => row.id);
    const [aliases, labels] = await Promise.all([
      this.loadAliases(characterIds),
      this.loadLabels(characterIds),
    ]);
    return rows.map((row) => ({
      characterId: row.id,
      name: row.name,
      originalName: row.original_name,
      aliases: aliases.get(row.id) ?? [],
      imageUrl: row.image_url,
      labels: labels.get(row.id) ?? [],
    }));
  }

  private async loadLabels(
    characterIds: readonly string[],
  ): Promise<Map<string, Label[]>> {
    const result = new Map<string, Label[]>();
    if (!characterIds.length) return result;
    const placeholders = characterIds.map(() => "?").join(", ");
    const rows = await this.db.select<CharacterLabelRow[]>(
      `SELECT cl.character_id, l.id, l.name, l.color, l.position, l.group_id
       FROM character_labels cl
       JOIN labels l ON l.id = cl.label_id
       WHERE cl.character_id IN (${placeholders})
       ORDER BY cl.character_id ASC, l.position ASC, l.id ASC`,
      [...characterIds],
    );
    for (const row of rows) {
      const list = result.get(row.character_id) ?? [];
      list.push({
        id: row.id,
        name: row.name,
        color: row.color,
        position: row.position,
        groupId: row.group_id,
      });
      result.set(row.character_id, list);
    }
    return result;
  }

  private toProfile(
    row: CharacterRow,
    aliases: string[],
    vndbId?: string,
  ): CharacterProfile {
    return {
      vndbId: vndbId ?? row.id.replace(/^character_/, ""),
      name: row.name,
      originalName: row.original_name,
      imageUrl: row.image_url,
      aliases,
      sexApparent: row.sex_apparent,
      sexReal: row.sex_real,
      genderApparent: row.gender_apparent,
      genderReal: row.gender_real,
      bloodType: row.blood_type,
      birthdayMonth: row.birthday_month,
      birthdayDay: row.birthday_day,
      age: row.age,
      heightCm: row.height_cm,
      weightKg: row.weight_kg,
      bustCm: row.bust_cm,
      waistCm: row.waist_cm,
      hipsCm: row.hips_cm,
      cupSize: row.cup_size,
    };
  }
}
