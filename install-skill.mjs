#!/usr/bin/env node
import { cp, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const platform = process.argv[2]?.toLowerCase() || "codex";
const force = process.argv.includes("--force");
if (!["codex", "claude"].includes(platform)) {
  console.error("Uso: node install-skill.mjs [codex|claude] [--force]");
  process.exit(1);
}

const root = dirname(fileURLToPath(import.meta.url));
const source = join(root, "skills", "commercial-meeting-analysis");
const target = join(homedir(), platform === "codex" ? ".codex" : ".claude", "skills", "commercial-meeting-analysis");
try {
  await stat(target);
  if (!force) throw new Error(`Já existe uma skill em ${target}. Execute novamente com --force para atualizá-la.`);
  await rm(target, { recursive: true, force: true });
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
await cp(source, target, { recursive: true });
console.log(`✓ Skill instalada em ${target}`);
console.log("Reinicie o Codex/Claude Code ou abra uma nova sessão para carregá-la.");
