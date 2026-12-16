import type { CharactersRepository } from "../repositories/characters";
import type { GamesRepository } from "../repositories/games";
import type { LabelListOrdersRepository } from "../repositories/labelListOrders";
import type { LabeledCharacter } from "../types/character";
import type {
  Game,
  LabelListEntityType,
  LabelListScope,
} from "../types/domain";
import { assertPositiveInteger } from "../utils/validation";

export interface LabelBrowserDependencies {
  games: GamesRepository;
  characters: CharactersRepository;
  orders: LabelListOrdersRepository;
}

function validateScope(scope: LabelListScope): LabelListScope {
  if (scope.type !== "group" && scope.type !== "label") {
    throw new Error("标签浏览范围无效");
  }
  assertPositiveInteger(scope.id, "标签浏览范围 ID");
  return scope;
}

export class LabelBrowserService {
  constructor(private readonly deps: LabelBrowserDependencies) {}

  async listGames(scope: LabelListScope): Promise<Game[]> {
    const current = validateScope(scope);
    return this.deps.games.list({
      ...(current.type === "group"
        ? { labelGroupId: current.id }
        : { labelId: current.id }),
      sortBy: "title",
      sortDir: "asc",
    });
  }

  async listCharacters(scope: LabelListScope): Promise<LabeledCharacter[]> {
    const current = validateScope(scope);
    return current.type === "group"
      ? this.deps.characters.listByGroup(current.id)
      : this.deps.characters.listByLabel(current.id);
  }

  async getOrder(
    scope: LabelListScope,
    entityType: LabelListEntityType,
  ): Promise<string[]> {
    const current = validateScope(scope);
    return this.deps.orders.getOrder(current.type, current.id, entityType);
  }

  async saveOrder(
    scope: LabelListScope,
    entityType: LabelListEntityType,
    entityIds: readonly string[],
  ): Promise<void> {
    const current = validateScope(scope);
    await this.deps.orders.saveOrder(current.type, current.id, entityType, entityIds);
  }

  async clearOrder(
    scope: LabelListScope,
    entityType: LabelListEntityType,
  ): Promise<void> {
    const current = validateScope(scope);
    await this.deps.orders.clearOrder(current.type, current.id, entityType);
  }
}
