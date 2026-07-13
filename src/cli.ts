#!/usr/bin/env node
import "dotenv/config";
import { Command } from "commander";
import OpenAI from "openai";
import { Client as Notion } from "@notionhq/client";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";

type Finding = { title: string; detail: string; evidence: string; priority?: "alta" | "media" | "baixa" };
type Analysis = { titulo: string; resumo_executivo: string; score_comercial: number; diagnostico: string; dor_e_contexto: string[]; necessidades_e_criterios: string[]; decisores_e_stakeholders: string[]; oportunidade: string[]; objecoes: Finding[]; pontos_fortes: Finding[]; pontos_a_melhorar: Finding[]; riscos: Finding[]; proximos_passos: Finding[]; follow_up_sugerido: string };

const finding = { type: "object", additionalProperties: false, required: ["title", "detail", "evidence"], properties: { title: { type: "string" }, detail: { type: "string" }, evidence: { type: "string" }, priority: { type: "string", enum: ["alta", "media", "baixa"] } } };
const schema = { type: "object", additionalProperties: false, required: ["titulo", "resumo_executivo", "score_comercial", "diagnostico", "dor_e_contexto", "necessidades_e_criterios", "decisores_e_stakeholders", "oportunidade", "objecoes", "pontos_fortes", "pontos_a_melhorar", "riscos", "proximos_passos", "follow_up_sugerido"], properties: { titulo: { type: "string" }, resumo_executivo: { type: "string" }, score_comercial: { type: "integer", minimum: 0, maximum: 100 }, diagnostico: { type: "string" }, dor_e_contexto: { type: "array", items: { type: "string" } }, necessidades_e_criterios: { type: "array", items: { type: "string" } }, decisores_e_stakeholders: { type: "array", items: { type: "string" } }, oportunidade: { type: "array", items: { type: "string" } }, objecoes: { type: "array", items: finding }, pontos_fortes: { type: "array", items: finding }, pontos_a_melhorar: { type: "array", items: finding }, riscos: { type: "array", items: finding }, proximos_passos: { type: "array", items: finding }, follow_up_sugerido: { type: "string" } } };

function bullet(items: string[]) { return items.length ? items.map((item) => `- ${item}`).join("\n") : "- Não identificado na reunião."; }
function evidence(items: Finding[]) { return items.length ? items.map((item) => `- **${item.title}**${item.priority ? ` (${item.priority})` : ""}: ${item.detail}\n  - Evidência: “${item.evidence}”`).join("\n") : "- Não identificado na reunião."; }
function report(a: Analysis, transcript: string) { return `# ${a.titulo}\n\n> Score comercial: **${a.score_comercial}/100**\n\n## Resumo executivo\n${a.resumo_executivo}\n\n## Diagnóstico\n${a.diagnostico}\n\n## Dor e contexto\n${bullet(a.dor_e_contexto)}\n\n## Necessidades e critérios\n${bullet(a.necessidades_e_criterios)}\n\n## Decisores e stakeholders\n${bullet(a.decisores_e_stakeholders)}\n\n## Oportunidade\n${bullet(a.oportunidade)}\n\n## Objeções\n${evidence(a.objecoes)}\n\n## O que funcionou\n${evidence(a.pontos_fortes)}\n\n## O que melhorar\n${evidence(a.pontos_a_melhorar)}\n\n## Riscos\n${evidence(a.riscos)}\n\n## Próximos passos\n${evidence(a.proximos_passos)}\n\n## Follow-up sugerido\n${a.follow_up_sugerido}\n\n---\n\n## Transcrição\n${transcript}`; }
function blocks(text: string) { return text.split(/\n{2,}/).flatMap((paragraph) => paragraph.match(/.{1,1800}(?:\s|$)/g) ?? [paragraph]).slice(0, 95).map((content) => ({ object: "block" as const, type: "paragraph" as const, paragraph: { rich_text: [{ type: "text" as const, text: { content } }] } })); }

async function transcription(file: string, client: OpenAI) {
  if ([".txt", ".md"].includes(extname(file).toLowerCase())) return readFile(file, "utf8");
  if (!existsSync(file)) throw new Error(`Arquivo não encontrado: ${file}`);
  console.log("→ Transcrevendo com Whisper…");
  const result = await client.audio.transcriptions.create({ file: createReadStream(file), model: process.env.TRANSCRIPTION_MODEL || "whisper-1", language: "pt", response_format: "verbose_json" });
  return result.text;
}
async function analyse(transcript: string, client: OpenAI, company?: string): Promise<Analysis> {
  console.log("→ Extraindo inteligência comercial…");
  const input = `Você é um diretor comercial B2B criterioso. Analise esta transcrição${company ? ` sobre a empresa/produto ${company}` : ""}. Escreva em português do Brasil. Não invente fatos; registre lacunas como não identificadas. Analise dor, impacto, qualificação, decisores, urgência, valor, objeções e fechamento. Para cada finding, use uma evidência literal curta da transcrição. O follow_up_sugerido deve ser um e-mail curto e personalizado.\n\nTRANSCRIÇÃO:\n${transcript}`;
  const response = await client.responses.create({ model: process.env.ANALYSIS_MODEL || "gpt-4o-mini", input, text: { format: { type: "json_schema", name: "analise_comercial", strict: true, schema } } });
  if (!response.output_text) throw new Error("A análise retornou vazia.");
  return JSON.parse(response.output_text) as Analysis;
}
async function toNotion(title: string, content: string) {
  if (!process.env.NOTION_API_KEY || !process.env.NOTION_PARENT_PAGE_ID) throw new Error("Defina NOTION_API_KEY e NOTION_PARENT_PAGE_ID no .env.");
  console.log("→ Exportando para o Notion…");
  const notion = new Notion({ auth: process.env.NOTION_API_KEY });
  await notion.pages.create({ parent: { type: "page_id", page_id: process.env.NOTION_PARENT_PAGE_ID }, properties: { title: { title: [{ type: "text", text: { content: title.slice(0, 190) } }] } }, children: blocks(content) });
}

const program = new Command();
program.name("meet-ia").description("Analisa reuniões comerciais e exporta para o Notion.").argument("<arquivo>", "Gravação ou transcrição .txt/.md").option("-c, --company <nome>", "Empresa/produto sendo vendido").option("-n, --notion", "Exporta para o Notion").option("-o, --output <pasta>", "Pasta de saída", "output").action(async (file, options) => {
  if (!process.env.OPENAI_API_KEY) throw new Error("Defina OPENAI_API_KEY no .env.");
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const text = await transcription(file, client); const analysis = await analyse(text, client, options.company); const content = report(analysis, text);
  await mkdir(options.output, { recursive: true }); const name = basename(file, extname(file)).replace(/[^a-z0-9-_]/gi, "-").toLowerCase(); const base = join(options.output, `${new Date().toISOString().slice(0, 10)}-${name}`);
  await writeFile(`${base}.md`, content); await writeFile(`${base}.json`, JSON.stringify({ analysis, transcript: text }, null, 2)); if (options.notion) await toNotion(analysis.titulo, content);
  console.log(`✓ Relatório salvo: ${base}.md`); console.log(`✓ Score comercial: ${analysis.score_comercial}/100`);
});
program.parseAsync().catch((error: Error) => { console.error(`\nErro: ${error.message}`); process.exitCode = 1; });
