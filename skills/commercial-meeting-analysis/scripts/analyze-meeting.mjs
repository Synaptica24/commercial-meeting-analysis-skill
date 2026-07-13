#!/usr/bin/env node
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";

const TEXT_EXTENSIONS = new Set([".txt", ".md"]);

function usage() {
  console.log(`Uso:
  node analyze-meeting.mjs <arquivo> [--company "Produto"] [--notion] [--output pasta]

Variáveis obrigatórias: OPENAI_API_KEY
Notion opcional: NOTION_API_KEY e NOTION_PARENT_PAGE_ID`);
}

async function loadEnv() {
  try {
    const raw = await readFile(join(process.cwd(), ".env"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!match || match[2].startsWith("#") || process.env[match[1]]) continue;
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function args(argv) {
  const values = { file: "", company: "", notion: false, output: "output" };
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i];
    if (value === "--help" || value === "-h") return { help: true };
    if (value === "--company" || value === "-c") values.company = argv[++i] ?? "";
    else if (value === "--notion" || value === "-n") values.notion = true;
    else if (value === "--output" || value === "-o") values.output = argv[++i] ?? "output";
    else if (!value.startsWith("-") && !values.file) values.file = value;
    else throw new Error(`Argumento inválido: ${value}`);
  }
  return values;
}

async function openAi(path, options) {
  const extension = extname(path).toLowerCase();
  if (TEXT_EXTENSIONS.has(extension)) return readFile(path, "utf8");
  console.log("→ Transcrevendo com Whisper…");
  const file = await readFile(path);
  const form = new FormData();
  form.append("file", new Blob([file]), basename(path));
  form.append("model", process.env.TRANSCRIPTION_MODEL || "whisper-1");
  form.append("language", "pt");
  form.append("response_format", "verbose_json");
  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: form });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error?.message || "Falha na transcrição.");
  return result.text;
}

async function commercialAnalysis(transcript, company, sourceName) {
  console.log("→ Fazendo a análise comercial…");
  const prompt = `Você é um diretor comercial B2B criterioso. Analise a transcrição da reunião abaixo${company ? ` sobre o produto/empresa "${company}"` : ""}. Escreva em português do Brasil. Não invente fatos e marque lacunas explicitamente. Para objeções, riscos, pontos a melhorar e próximos passos, inclua uma evidência curta e literal entre aspas. Use exatamente estas seções Markdown: Resumo executivo; Diagnóstico e score comercial (0–100); Dor e contexto; Necessidades e critérios; Decisores e stakeholders; Oportunidade; Objeções; O que funcionou; O que melhorar; Riscos; Próximos passos; Follow-up sugerido. O follow-up deve ser um e-mail curto, específico e pronto para revisão.\n\nARQUIVO: ${sourceName}\n\nTRANSCRIÇÃO:\n${transcript}`;
  const response = await fetch("https://api.openai.com/v1/responses", { method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: process.env.ANALYSIS_MODEL || "gpt-4o-mini", input: prompt }) });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error?.message || "Falha na análise comercial.");
  const text = result.output_text || result.output?.flatMap((item) => item.content || []).filter((content) => content.type === "output_text").map((content) => content.text).join("\n");
  if (!text) throw new Error("A análise retornou vazia.");
  return text;
}

function notionBlocks(text) {
  return text.split(/\n{2,}/).flatMap((paragraph) => paragraph.match(/.{1,1800}(?:\s|$)/g) || [paragraph]).slice(0, 95).map((content) => ({ object: "block", type: "paragraph", paragraph: { rich_text: [{ type: "text", text: { content } }] } }));
}

async function exportNotion(title, markdown) {
  if (!process.env.NOTION_API_KEY || !process.env.NOTION_PARENT_PAGE_ID) throw new Error("Para usar --notion, defina NOTION_API_KEY e NOTION_PARENT_PAGE_ID.");
  console.log("→ Exportando para o Notion…");
  const response = await fetch("https://api.notion.com/v1/pages", { method: "POST", headers: { Authorization: `Bearer ${process.env.NOTION_API_KEY}`, "Notion-Version": "2022-06-28", "Content-Type": "application/json" }, body: JSON.stringify({ parent: { type: "page_id", page_id: process.env.NOTION_PARENT_PAGE_ID }, properties: { title: { title: [{ type: "text", text: { content: title.slice(0, 190) } }] } }, children: notionBlocks(markdown) }) });
  if (!response.ok) { const result = await response.json(); throw new Error(result?.message || "Falha ao exportar para o Notion."); }
}

async function main() {
  await loadEnv();
  const options = args(process.argv.slice(2));
  if (options.help) return usage();
  if (!options.file) { usage(); process.exitCode = 1; return; }
  if (!process.env.OPENAI_API_KEY) throw new Error("Defina OPENAI_API_KEY no ambiente ou no arquivo .env.");
  const path = resolve(options.file);
  const transcript = await openAi(path, options);
  const analysis = await commercialAnalysis(transcript, options.company, basename(path));
  const title = `Análise comercial — ${basename(path, extname(path))}`;
  const markdown = `# ${title}\n\n> Processado em ${new Date().toLocaleString("pt-BR")}\n\n${analysis}\n`;
  const output = resolve(options.output);
  const safe = basename(path, extname(path)).replace(/[^a-z0-9-_]/gi, "-").toLowerCase();
  const base = join(output, `${new Date().toISOString().slice(0, 10)}-${safe}`);
  await mkdir(output, { recursive: true });
  await writeFile(`${base}.md`, markdown, "utf8");
  await writeFile(`${base}.json`, JSON.stringify({ source: path, transcript, analysis }, null, 2), "utf8");
  if (options.notion) await exportNotion(title, markdown);
  console.log(`✓ Relatório: ${base}.md`);
  console.log(`✓ Dados: ${base}.json`);
}

main().catch((error) => { console.error(`\nErro: ${error.message}`); process.exitCode = 1; });
