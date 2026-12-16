import { describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "../../src/errors";
import {
  PluginRegistry,
  type GalManagerPlugin,
} from "../../src/plugins/registry";

const plugin: GalManagerPlugin = {
  id: "example-bangumi",
  name: "Bangumi Example",
  version: "1.0.0",
  description: "Example metadata plugin",
  metadataProviders: [
    {
      id: "bangumi",
      name: "Bangumi",
      capabilities: ["search", "game-metadata", "user-collection"],
    },
  ],
};

describe("PluginRegistry", () => {
  it("registers plugins and exposes their metadata providers", () => {
    const registry = new PluginRegistry();
    registry.register(plugin);

    expect(registry.list()).toEqual([plugin]);
    expect(registry.metadataProviders()).toEqual(plugin.metadataProviders);
  });

  it("rejects duplicate plugins and duplicate providers without partial registration", () => {
    const registry = new PluginRegistry();
    registry.register(plugin);

    expect(() => registry.register(plugin)).toThrow(ConflictError);
    expect(() =>
      registry.register({
        id: "another-plugin",
        name: "Another",
        version: "1.0.0",
        metadataProviders: [
          {
            id: "bangumi",
            name: "Duplicate provider",
            capabilities: ["search"],
          },
        ],
      }),
    ).toThrow(ConflictError);
    expect(registry.list().map((item) => item.id)).toEqual(["example-bangumi"]);
    expect(registry.metadataProviders().map((provider) => provider.id)).toEqual([
      "bangumi",
    ]);
  });

  it("validates plugin and provider identity fields", () => {
    const registry = new PluginRegistry();

    expect(() =>
      registry.register({ id: "", name: "Empty id", version: "1.0.0" }),
    ).toThrow(ValidationError);
    expect(() =>
      registry.register({ id: "empty-name", name: " ", version: "1.0.0" }),
    ).toThrow(ValidationError);
    expect(() =>
      registry.register({ id: "empty-version", name: "Name", version: "" }),
    ).toThrow(ValidationError);
    expect(() =>
      registry.register({
        id: "bad-provider",
        name: "Bad provider",
        version: "1.0.0",
        metadataProviders: [
          { id: "missing-name", name: "", capabilities: ["search"] },
        ],
      }),
    ).toThrow(ValidationError);
    expect(registry.list()).toEqual([]);
    expect(registry.metadataProviders()).toEqual([]);
  });
});
