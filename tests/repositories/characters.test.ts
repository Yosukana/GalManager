import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ValidationError } from "../../src/errors";
import { CharactersRepository } from "../../src/repositories/characters";
import { GamesRepository } from "../../src/repositories/games";
import { LabelGroupsRepository } from "../../src/repositories/labelGroups";
import { LabelsRepository } from "../../src/repositories/labels";
import type { CharacterProfile } from "../../src/types/character";
import {
  createMigratedDatabase,
  type TestDatabase,
} from "../helpers/testDatabase";

const PROFILE: CharacterProfile = {
  vndbId: "c1001",
  name: "Aoi Example",
  originalName: "サンプル アオイ",
  imageUrl: "https://example.test/character.jpg",
  aliases: ["サンプル別名", "Aoi"],
  sexApparent: "f",
  sexReal: "f",
  genderApparent: "f",
  genderReal: "f",
  bloodType: "B",
  birthdayMonth: 2,
  birthdayDay: 1,
  age: 17,
  heightCm: 158,
  weightKg: 46,
  bustCm: 82,
  waistCm: 59,
  hipsCm: 84,
  cupSize: "B",
};

describe("CharactersRepository", () => {
  let database: TestDatabase;
  let games: GamesRepository;
  let characters: CharactersRepository;

  beforeEach(async () => {
    database = await createMigratedDatabase();
    const now = () => "2026-01-01T00:00:00.000Z";
    games = new GamesRepository(database.executor, now);
    characters = new CharactersRepository(database.executor, now);
  });

  afterEach(() => {
    database.cleanup();
  });

  it("stores a character with aliases and the same appearance in two games", async () => {
    const firstGame = await games.create({
      directoryPath: "E:\\Games\\SampleGame",
      displayTitle: "Sample Game",
    });
    const secondGame = await games.create({
      directoryPath: "E:\\Games\\SampleGamePlus",
      displayTitle: "Sample Game Plus",
    });
    const characterId = await characters.upsertVndbCharacter(PROFILE);
    expect(characterId).toBe("character_c1001");
    await characters.setGameCharacters(firstGame.id, [
      {
        characterId,
        role: "main",
        spoiler: 2,
        voiceActors: [{ id: "s1", name: "Example Voice", original: "サンプル声優" }],
      },
    ]);
    await characters.setGameCharacters(secondGame.id, [
      {
        characterId,
        role: "primary",
        spoiler: 0,
        voiceActors: [],
      },
    ]);

    const listed = await characters.listByGame(firstGame.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      characterId,
      vndbId: "c1001",
      name: "Aoi Example",
      role: "main",
      spoiler: 2,
      aliases: ["サンプル別名", "Aoi"],
    });
    expect(listed[0]?.voiceActors).toEqual([
      { id: "s1", name: "Example Voice", original: "サンプル声優" },
    ]);

    const detail = await characters.getCharacter(characterId);
    expect(detail?.appearances).toEqual([
      {
        gameId: firstGame.id,
        displayTitle: "Sample Game",
        displayTitleCustom: false,
        status: 0,
        vndbTitleOriginal: null,
        vndbTitleZhHans: null,
        vndbTitleEn: null,
        role: "main",
        spoiler: 2,
      },
      {
        gameId: secondGame.id,
        displayTitle: "Sample Game Plus",
        displayTitleCustom: false,
        status: 0,
        vndbTitleOriginal: null,
        vndbTitleZhHans: null,
        vndbTitleEn: null,
        role: "primary",
        spoiler: 0,
      },
    ]);
  });

  it("stores user labels on a character without touching VNDB", async () => {
    const labels = new LabelsRepository(database.executor);
    const label = await labels.create("本地标签", "#7c3aed");
    const characterId = await characters.upsertVndbCharacter(PROFILE);
    await characters.setCharacterLabels(characterId, [label.id]);

    const detail = await characters.getCharacter(characterId);
    expect(detail?.labels.map((item) => item.name)).toEqual(["本地标签"]);
    await characters.setCharacterLabels(characterId, []);
    expect((await characters.getCharacter(characterId))?.labels).toEqual([]);
  });

  it("stores, trims and clears local character notes", async () => {
    const characterId = await characters.upsertVndbCharacter(PROFILE);
    const saved = await characters.setCharacterNotes(
      characterId,
      "  第一条\n第二条  ",
    );
    expect(saved.notes).toBe("第一条\n第二条");
    expect((await characters.getCharacter(characterId))?.notes).toBe(
      "第一条\n第二条",
    );
    expect((await characters.setCharacterNotes(characterId, "   ")).notes).toBeNull();
    expect((await characters.setCharacterNotes(characterId, null)).notes).toBeNull();
    await expect(
      characters.setCharacterNotes("missing", "note"),
    ).rejects.toThrow("角色不存在");
    await expect(
      characters.setCharacterNotes(characterId, "x".repeat(100_001)),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("lists characters by exact label or by any label in a group", async () => {
    const labels = new LabelsRepository(database.executor);
    const groups = new LabelGroupsRepository(
      database.executor,
      () => "2026-01-01T00:00:00.000Z",
    );
    const group = await groups.create("分组");
    const otherGroup = await groups.create("其他分组");
    const first = await labels.create("标签一", "#7c3aed", group.id);
    const second = await labels.create("标签二", "#0ea5e9", group.id);
    const unrelated = await labels.create("标签三", "#f97316", otherGroup.id);
    const alpha = await characters.upsertVndbCharacter({
      ...PROFILE,
      vndbId: "c20",
      name: "Alpha",
    });
    const beta = await characters.upsertVndbCharacter({
      ...PROFILE,
      vndbId: "c21",
      name: "Beta",
    });
    const gamma = await characters.upsertVndbCharacter({
      ...PROFILE,
      vndbId: "c22",
      name: "Gamma",
    });
    await characters.setCharacterLabels(alpha, [first.id]);
    await characters.setCharacterLabels(beta, [first.id, second.id]);
    await characters.setCharacterLabels(gamma, [unrelated.id]);

    expect(
      (await characters.listByLabel(first.id)).map((character) => character.name),
    ).toEqual(["Alpha", "Beta"]);
    expect(
      (await characters.listByGroup(group.id)).map((character) => character.name),
    ).toEqual(["Alpha", "Beta"]);
    expect(
      (await characters.listByGroup(otherGroup.id)).map(
        (character) => character.name,
      ),
    ).toEqual(["Gamma"]);
    expect(await characters.listByLabel(9999)).toEqual([]);
  });

  it("keeps distinct VNDB character entries with the same name separate", async () => {
    const game = await games.create({
      directoryPath: "E:\\Games\\SampleGame",
      displayTitle: "Sample Game",
    });
    const adult = await characters.upsertVndbCharacter(PROFILE);
    const child = await characters.upsertVndbCharacter({
      ...PROFILE,
      vndbId: "c1002",
      aliases: [],
      birthdayDay: 0,
    });
    expect(adult).not.toBe(child);
    await characters.setGameCharacters(game.id, [
      { characterId: adult, role: "main", spoiler: 2, voiceActors: [] },
      { characterId: child, role: "primary", spoiler: 2, voiceActors: [] },
    ]);
    const listed = await characters.listByGame(game.id);
    expect(listed.map((character) => character.vndbId)).toEqual([
      "c1001",
      "c1002",
    ]);
    expect(listed[1]?.birthdayDay).toBe(0);
  });

  it("replaces game roles and clears appearances on unbind", async () => {
    const game = await games.create({
      directoryPath: "E:\\Games\\Replace",
      displayTitle: "Replace",
    });
    const first = await characters.upsertVndbCharacter(PROFILE);
    const second = await characters.upsertVndbCharacter({
      ...PROFILE,
      vndbId: "c2",
      aliases: [],
    });
    await characters.setGameCharacters(game.id, [
      { characterId: first, role: "main", spoiler: 0, voiceActors: [] },
    ]);
    await characters.setGameCharacters(game.id, [
      { characterId: second, role: "primary", spoiler: 1, voiceActors: [] },
    ]);
    expect((await characters.listByGame(game.id)).map((item) => item.characterId)).toEqual([
      second,
    ]);
    await characters.clearGameCharacters(game.id);
    expect(await characters.listByGame(game.id)).toEqual([]);
    expect((await characters.getCharacter(first))?.appearances).toEqual([]);
  });

  it("validates VNDB ids, roles and duplicate game characters", async () => {
    const game = await games.create({
      directoryPath: "E:\\Games\\Invalid",
      displayTitle: "Invalid",
    });
    await expect(
      characters.upsertVndbCharacter({ ...PROFILE, vndbId: "nope" }),
    ).rejects.toBeInstanceOf(ValidationError);
    const id = await characters.upsertVndbCharacter({ ...PROFILE, vndbId: "c3" });
    await expect(
      characters.setGameCharacters(game.id, [
        { characterId: id, role: "main", spoiler: 0, voiceActors: [] },
        { characterId: id, role: "primary", spoiler: 0, voiceActors: [] },
      ]),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      characters.setGameCharacters(game.id, [
        { characterId: id, role: "side" as "main", spoiler: 0, voiceActors: [] },
      ]),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
