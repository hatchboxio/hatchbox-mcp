import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SKILLS_DIR = fileURLToPath(new URL("../skills/", import.meta.url));

function markdownFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(path);
    return entry.name.endsWith(".md") ? [path] : [];
  });
}

describe("skill tool references", () => {
  // The README's Tools table lists every tool the hosted server offers. hatchbox_domain is a field
  // on hatchbox_get_app, which the tool-name pattern below also matches
  const registered = new Set([
    ...(readFileSync(new URL("../README.md", import.meta.url), "utf8").match(/hatchbox_[a-z_]+/g) ?? []),
    "hatchbox_domain",
  ]);

  it("finds skill markdown to check", () => {
    expect(markdownFiles(SKILLS_DIR).length).toBeGreaterThan(0);
  });

  it("keeps a Phase 2 completeness gate with its invariants intact", () => {
    const skill = readFileSync(join(SKILLS_DIR, "migrate-from-heroku/SKILL.md"), "utf8");
    const gate = skill.split("### Completeness gate")[1];
    expect(gate, "SKILL.md has lost its Phase 2 completeness gate").toBeDefined();

    const invariants = (gate.split("Stop here")[0].match(/^- \[ \] /gm) ?? []).length;
    expect(invariants, "the completeness gate should list every silent-emptiness trap").toBeGreaterThanOrEqual(8);
  });

  it("keeps the Phase 6 reconciliation gate intact", () => {
    const skill = readFileSync(join(SKILLS_DIR, "migrate-from-heroku/SKILL.md"), "utf8");
    const gate = skill.split("### Reconciliation gate")[1];
    expect(gate, "SKILL.md has lost its reconciliation gate").toBeDefined();

    const invariants = (gate.split("## Phase 7")[0].match(/^- \[ \] /gm) ?? []).length;
    expect(invariants, "the reconciliation gate should list every process outcome").toBeGreaterThanOrEqual(5);

    expect(gate, "the create pass is the one that gets skipped; the gate must name it").toMatch(/created/);
  });

  it("keeps the Phase 7 cutover gate intact", () => {
    const skill = readFileSync(join(SKILLS_DIR, "migrate-from-heroku/SKILL.md"), "utf8");
    const gate = skill.split("### Cutover gate")[1];
    expect(gate, "SKILL.md has lost its cutover gate").toBeDefined();

    const invariants = (gate.match(/^- \[ \] /gm) ?? []).length;
    expect(invariants, "the cutover gate should list every precondition").toBeGreaterThanOrEqual(6);

    expect(gate, "rollback depends on Heroku still holding its data").toMatch(/rollback/i);
  });

  it("names only tools the README lists", () => {
    for (const file of markdownFiles(SKILLS_DIR)) {
      const referenced = new Set(readFileSync(file, "utf8").match(/hatchbox_[a-z_]+/g) ?? []);
      for (const name of referenced) {
        expect(registered.has(name), `${file} references unknown tool ${name}`).toBe(true);
      }
    }
  });
});
