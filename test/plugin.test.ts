import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));
const readJson = (path: string) => JSON.parse(readFileSync(root + path, "utf8"));

describe("plugin manifest", () => {
  const plugin = readJson(".claude-plugin/plugin.json");

  it("registers the hosted Hatchbox Streamable HTTP MCP server", () => {
    expect(plugin.mcpServers.hatchbox).toEqual({ type: "http", url: "https://hatchbox.io/api/mcp" });
  });

  it("is listed in the marketplace manifest", () => {
    const marketplace = readJson(".claude-plugin/marketplace.json");
    expect(marketplace.plugins.map((p: { name: string }) => p.name)).toContain(plugin.name);
  });
});
