import { ConflictError, ValidationError } from "../errors";

export type MetadataCapability =
  | "search"
  | "game-metadata"
  | "user-collection"
  | "character-metadata";

export interface MetadataProvider {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly capabilities: readonly MetadataCapability[];
}

export interface GalManagerPlugin {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly description?: string;
  readonly metadataProviders?: readonly MetadataProvider[];
}

/**
 * Holds plugin descriptors contributed at startup. Metadata providers are the
 * first extension point; future Bangumi support can register here instead of
 * being compiled into the core application.
 */
export class PluginRegistry {
  private readonly plugins = new Map<string, GalManagerPlugin>();
  private readonly providers = new Map<string, MetadataProvider>();

  register(plugin: GalManagerPlugin): void {
    if (!plugin.id.trim() || !plugin.name.trim() || !plugin.version.trim()) {
      throw new ValidationError("插件 ID、名称和版本不能为空");
    }
    if (this.plugins.has(plugin.id)) {
      throw new ConflictError(`插件已注册：${plugin.id}`);
    }
    const pendingProviders: MetadataProvider[] = [];
    for (const provider of plugin.metadataProviders ?? []) {
      if (!provider.id.trim() || !provider.name.trim()) {
        throw new ValidationError("元数据提供器的 ID 和名称不能为空");
      }
      if (
        this.providers.has(provider.id) ||
        pendingProviders.some((item) => item.id === provider.id)
      ) {
        throw new ConflictError(`元数据提供器已注册：${provider.id}`);
      }
      pendingProviders.push(provider);
    }
    this.plugins.set(plugin.id, plugin);
    for (const provider of pendingProviders) this.providers.set(provider.id, provider);
  }

  list(): readonly GalManagerPlugin[] {
    return [...this.plugins.values()];
  }

  metadataProviders(): readonly MetadataProvider[] {
    return [...this.providers.values()];
  }
}
