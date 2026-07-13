import { createHmac, timingSafeEqual } from "node:crypto";
import OpenAI from "openai";
import { Client as Notion } from "@notionhq/client";

export const runtime = "nodejs";

type TranscriptItem = { speaker?: { display_name?: string; matched_calendar_invitee_email?: string }; text?: string; timestamp?: string };
type FathomPayload = { title?: string; meeting_title?: string; recording_id?: number; transcript?: TranscriptItem[]; url?: string; share_url?: string; calendar_invitees?: { name?: string; email?: string }[] };

function blocks(markdown: string) {
  return markdown.split(/\n{2,}/).flatMap((p) => p.match(/.{1,1800}(?:\s|$)/g) ?? [p]).slice(0, 95).map((content) => ({
    object: "block" as const,
    type: "paragraph" as const,
    paragraph: { rich_text: [{ type: "text" as const, text: { content } }] },
  }));
}

function validSignature(request: Request, body: string) {
  const secret = process.env.FATHOM_WEBHOOK_SECRET;
  const id = request.headers.get("webhook-id");
  const timestamp = request.headers.get("webhook-timestamp");
  const signatures = request.headers.get("webhook-signature");
  if (!secret || !id || !timestamp || !signatures || !secret.startsWith("whsec_")) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = Buffer.from(secret.slice(6), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64");
  return signatures.split(" ").some((signed) => {
    const [, value] = signed.split(",");
    if (!value) return false;
    const actual = Buffer.from(value); const candidate = Buffer.from(expected);
    return actual.length === candidate.length && timingSafeEqual(actual, candidate);
  });
}

async function fetchTranscript(recordingId: number): Promise<TranscriptItem[]> {
  const apiKey = process.env.FATHOM_API_KEY;
  if (!apiKey) throw new Error("FATHOM_API_KEY não configurada.");
  const response = await fetch(`https://api.fathom.ai/external/v1/recordings/${recordingId}/transcript`, { headers: { "X-Api-Key": apiKey } });
  if (!response.ok) throw new Error(`Fathom não retornou a transcrição (${response.status}).`);
  return ((await response.json()) as { transcript: TranscriptItem[] }).transcript;
}

async function analyse(title: string, transcript: TranscriptItem[], payload: FathomPayload) {
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY não configurada.");
  const transcriptText = transcript.map((item) => `[${item.timestamp ?? ""}] ${item.speaker?.display_name ?? "Participante"}: ${item.text ?? ""}`).join("\n");
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const prompt = `Você é um diretor comercial B2B. Produza um relatório executivo de venda em português do Brasil, apenas com fatos sustentados pela transcrição. Use Markdown e exatamente estas seções: Resumo executivo; Diagnóstico e score comercial (0–100); Dor e contexto; Necessidades e critérios; Decisores e stakeholders; Oportunidade; Objeções; O que funcionou; O que melhorar; Riscos; Próximos passos; Follow-up sugerido. Para cada objeção, melhoria, risco e próximo passo, inclua uma evidência curta e literal. Declare lacunas sem inventar dados.\n\nContexto da empresa: ${process.env.SALES_CONTEXT || "não informado"}\nReunião: ${title}\nLink Fathom: ${payload.url || "não disponível"}\n\nTRANSCRIÇÃO:\n${transcriptText}`;
  const response = await client.responses.create({ model: process.env.ANALYSIS_MODEL || "gpt-4o-mini", input: prompt });
  if (!response.output_text) throw new Error("A análise retornou vazia.");
  return `# ${title}\n\n> Fonte: Fathom · Processado automaticamente\n\n${response.output_text}\n\n---\n\n## Participantes\n${(payload.calendar_invitees ?? []).map((p) => `- ${p.name ?? "Sem nome"}${p.email ? ` (${p.email})` : ""}`).join("\n") || "- Não informado"}`;
}

async function exportNotion(title: string, report: string) {
  if (!process.env.NOTION_API_KEY || !process.env.NOTION_PARENT_PAGE_ID) throw new Error("Credenciais do Notion não configuradas.");
  const notion = new Notion({ auth: process.env.NOTION_API_KEY });
  await notion.pages.create({ parent: { type: "page_id", page_id: process.env.NOTION_PARENT_PAGE_ID }, properties: { title: { title: [{ type: "text", text: { content: title.slice(0, 190) } }] } }, children: blocks(report) });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!validSignature(request, rawBody)) return Response.json({ error: "Assinatura inválida." }, { status: 401 });
  try {
    const payload = JSON.parse(rawBody) as FathomPayload;
    const title = payload.meeting_title || payload.title || "Reunião comercial";
    const transcript = payload.transcript?.length ? payload.transcript : payload.recording_id ? await fetchTranscript(payload.recording_id) : [];
    if (!transcript.length) return Response.json({ error: "Evento sem transcrição." }, { status: 422 });
    const report = await analyse(title, transcript, payload);
    await exportNotion(title, report);
    return Response.json({ ok: true, title });
  } catch (error) {
    console.error("Fathom webhook error:", error);
    return Response.json({ error: "Não foi possível processar a reunião." }, { status: 500 });
  }
}
