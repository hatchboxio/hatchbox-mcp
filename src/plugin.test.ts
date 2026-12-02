import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));
const readJson = (path: string) => JSON.parse(readFileSync(root + path, "utf8"));

describe("plugin manifest", () => {
  const plugin = readJson(".claude-plugin/plugin.json");
  const pkg = readJson("package.json");

  it("registers the hosted Hatchbox Streamable HTTP MCP server", () => {
    const server = plugin.mcpServers.hatchbox;
    expect(server.type).toBe("http");
    expect(server.url).toBe("https://hatchbox.io/api/mcp");
    expect(server.command).toBeUndefined();
    expect(server.env).toBeUndefined();
  });

  it("uses a valid semantic version", () => {
    expect(plugin.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  // The version lived in three places and the test only covered two, so src/server.ts sat at
  // 0.7.0 while npm published 0.8.0 -- the server told every client the wrong version of itself.
  // Reading it from package.json removes the third copy rather than adding a third thing to
  // remember; this test just proves the copy is gone.
  it("reports the package version over MCP, not a hardcoded copy", async () => {
    const src = readFileSync(root + "src/server.ts", "utf8");
    expect(src).not.toMatch(/version:\s*"\d+\.\d+\.\d+"/);

    const { createServer } = await import("./server.js");
    const { HatchboxClient } = await import("./client.js");
    const server = createServer(new HatchboxClient({ baseUrl: "https://example.com", token: "t" }));
    expect((server.server as any)._serverInfo.version).toBe(pkg.version);
  });

  it("is listed in the marketplace manifest", () => {
    const marketplace = readJson(".claude-plugin/marketplace.json");
    expect(marketplace.plugins.map((p: { name: string }) => p.name)).toContain(plugin.name);
  });
});
