import { invoke } from "@tauri-apps/api/core";
import { NotFoundError, ValidationError } from "../errors";
import type { GameCoversRepository } from "../repositories/gameCovers";
import type { GamesRepository } from "../repositories/games";
import type { GameDetail } from "../types/domain";
import type { VndbService } from "./vndb";

const MAX_COVER_DATA_URL_LENGTH = 8_100_000;

export interface CoverServiceDeps {
  games: GamesRepository;
  covers: GameCoversRepository;
  vndb: VndbService;
  readImageFile?: (path: string) => Promise<string>;
}

export class CoverService {
  constructor(private readonly deps: CoverServiceDeps) {}

  private async readImage(path: string): Promise<string> {
    const trimmed = path.trim();
    if (!trimmed) throw new ValidationError("图片路径不能为空");
    const read = this.deps.readImageFile ?? ((value: string) =>
      invoke<string>("read_image_file", { path: value }));
    const dataUrl = await read(trimmed);
    if (!/^data:image\/(png|jpeg|webp|gif);base64,/.test(dataUrl)) {
      throw new ValidationError("所选文件不是受支持的图片");
    }
    if (dataUrl.length > MAX_COVER_DATA_URL_LENGTH) {
      throw new ValidationError("图片不能超过 8 MB");
    }
    return dataUrl;
  }

  private async requireGame(gameId: string): Promise<GameDetail> {
    const game = await this.deps.games.get(gameId);
    if (!game) throw new NotFoundError("游戏不存在");
    return game;
  }

  async setCustomCover(gameId: string, path: string): Promise<GameDetail> {
    const dataUrl = await this.readImage(path);
    await this.deps.covers.set(gameId, "custom", dataUrl);
    return this.requireGame(gameId);
  }

  /**
   * Replaces a custom cover with the VNDB image. The image URL is fetched via
   * the normal cached VN read so this also works after an offline refresh.
   */
  async restoreVndbCover(gameId: string): Promise<GameDetail> {
    const game = await this.requireGame(gameId);
    const link = game.externalLinks.find((item) => item.provider === "vndb");
    if (!link) throw new ValidationError("该游戏尚未绑定 VNDB 条目");
    const result = await this.deps.vndb.getVn(link.externalId);
    const url = result.data.image?.url;
    if (!url) throw new ValidationError("该 VNDB 条目没有封面");
    await this.deps.covers.set(gameId, "vndb", url);
    return this.requireGame(gameId);
  }
}
