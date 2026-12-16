import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CharactersRepository } from "../../src/repositories/characters";
import { GamesRepository } from "../../src/repositories/games";
import { LabelGroupsRepository } from "../../src/repositories/labelGroups";
import { LabelListOrdersRepository } from "../../src/repositories/labelListOrders";
import { LabelsRepository } from "../../src/repositories/labels";
import { LabelBrowserService } from "../../src/services/labelBrowser";
import { applySavedOrder } from "../../src/utils/labelBrowser";
import {
  createMigratedDatabase,
  type TestDatabase,
} from "../helpers/testDatabase";

const NOW = "2026-01-01T00:00:00.000Z";

describe("LabelBrowserService", () => {
  let database: TestDatabase;
  let service: LabelBrowserService;
  let groups: LabelGroupsRepository;
  let labels: LabelsRepository;
  let games: GamesRepository;
  let characters: CharactersRepository;

  beforeEach(async () => {
    database = await createMigratedDatabase();
    const now = () => NOW;
    groups = new LabelGroupsRepository(database.executor, now);
    labels = new LabelsRepository(database.executor);
    games = new GamesRepository(database.executor, now);
    characters = new CharactersRepository(database.executor, now);
    service = new LabelBrowserService({
      games,
      characters,
      orders: new LabelListOrdersRepository(database.executor, now),
    });
  });

  afterEach(() => {
    database.cleanup();
  });

  it("lists games and characters by group or exact label", async () => {
    const group = await groups.create("分类");
    const otherGroup = await groups.create("其他");
    const first = await labels.create("标签一", "#7c3aed", group.id);
    const second = await labels.create("标签二", "#0ea5e9", group.id);
    const unrelated = await labels.create("标签三", "#f97316", otherGroup.id);

    const gameA = await games.create({
      directoryPath: "E:\\Games\\A",
      displayTitle: "Game A",
      labelIds: [first.id],
    });
    const gameB = await games.create({
      directoryPath: "E:\\Games\\B",
      displayTitle: "Game B",
      labelIds: [second.id],
    });
    const gameC = await games.create({
      directoryPath: "E:\\Games\\C",
      displayTitle: "Game C",
      labelIds: [unrelated.id],
    });
    const gameD = await games.create({
      directoryPath: "E:\\Games\\D",
      displayTitle: "Game D",
      labelIds: [first.id, second.id],
    });
    expect(
      (await games.list({ labelId: first.id })).map((game) => game.id),
    ).toEqual([gameA.id, gameD.id]);
    expect(
      (await games.list({ labelGroupId: group.id })).map((game) => game.id),
    ).toEqual([gameA.id, gameB.id, gameD.id]);
    expect(
      (await games.list({ labelGroupId: group.id, labelId: first.id })).map(
        (game) => game.id,
      ),
    ).toEqual([gameA.id, gameD.id]);
    expect(await games.list({ labelGroupId: 9999 })).toEqual([]);
    expect(gameC.id).toBeTruthy();

    const profile = (vndbId: string, name: string) => ({
      vndbId,
      name,
      originalName: null,
      imageUrl: null,
      aliases: [],
      sexApparent: null,
      sexReal: null,
      genderApparent: null,
      genderReal: null,
      bloodType: null,
      birthdayMonth: null,
      birthdayDay: null,
      age: null,
      heightCm: null,
      weightKg: null,
      bustCm: null,
      waistCm: null,
      hipsCm: null,
      cupSize: null,
    });
    const characterA = await characters.upsertVndbCharacter(profile("c1", "Alpha"));
    const characterB = await characters.upsertVndbCharacter(profile("c2", "Beta"));
    const characterC = await characters.upsertVndbCharacter(profile("c3", "Gamma"));
    await characters.setCharacterLabels(characterA, [first.id]);
    await characters.setCharacterLabels(characterB, [first.id, second.id]);
    await characters.setCharacterLabels(characterC, [unrelated.id]);

    expect(
      (await service.listCharacters({ type: "group", id: group.id })).map(
        (character) => character.name,
      ),
    ).toEqual(["Alpha", "Beta"]);
    expect(
      (await service.listCharacters({ type: "label", id: first.id })).map(
        (character) => character.name,
      ),
    ).toEqual(["Alpha", "Beta"]);
    expect(
      (await service.listCharacters({ type: "label", id: unrelated.id })).map(
        (character) => character.name,
      ),
    ).toEqual(["Gamma"]);
  });

  it("saves and clears a default order for each scope and entity type", async () => {
    const group = await groups.create("分类");
    const label = await labels.create("标签", "#7c3aed", group.id);
    const gameA = await games.create({
      directoryPath: "E:\\Games\\A",
      displayTitle: "Game A",
      labelIds: [label.id],
    });
    const gameB = await games.create({
      directoryPath: "E:\\Games\\B",
      displayTitle: "Game B",
      labelIds: [label.id],
    });
    const profile = {
      vndbId: "c10",
      name: "Character",
      originalName: null,
      imageUrl: null,
      aliases: [],
      sexApparent: null,
      sexReal: null,
      genderApparent: null,
      genderReal: null,
      bloodType: null,
      birthdayMonth: null,
      birthdayDay: null,
      age: null,
      heightCm: null,
      weightKg: null,
      bustCm: null,
      waistCm: null,
      hipsCm: null,
      cupSize: null,
    };
    const firstCharacter = await characters.upsertVndbCharacter(profile);
    const secondCharacter = await characters.upsertVndbCharacter({
      ...profile,
      vndbId: "c11",
      name: "Another",
    });
    await characters.setCharacterLabels(firstCharacter, [label.id]);
    await characters.setCharacterLabels(secondCharacter, [label.id]);

    const labelScope = { type: "label" as const, id: label.id };
    const groupScope = { type: "group" as const, id: group.id };
    await service.saveOrder(labelScope, "game", [gameB.id, gameA.id, gameB.id]);
    expect(await service.getOrder(labelScope, "game")).toEqual([gameB.id, gameA.id]);
    expect(await service.getOrder(groupScope, "game")).toEqual([]);
    const defaultGames = await service.listGames(labelScope);
    const orderedGames = applySavedOrder(
      defaultGames,
      await service.getOrder(labelScope, "game"),
      (game) => game.id,
    );
    expect(orderedGames.map((game) => game.id)).toEqual([gameB.id, gameA.id]);

    await service.saveOrder(labelScope, "character", [
      secondCharacter,
      firstCharacter,
    ]);
    expect(
      applySavedOrder(
        await service.listCharacters(labelScope),
        await service.getOrder(labelScope, "character"),
        (character) => character.characterId,
      ).map((character) => character.characterId),
    ).toEqual([secondCharacter, firstCharacter]);

    await service.clearOrder(labelScope, "game");
    expect(await service.getOrder(labelScope, "game")).toEqual([]);
    await expect(
      service.listGames({ type: "bad" as "label", id: label.id }),
    ).rejects.toThrow("标签浏览范围无效");
    await expect(
      service.getOrder(labelScope, "bad" as "game"),
    ).rejects.toThrow("列表排序实体类型无效");
  });
});
