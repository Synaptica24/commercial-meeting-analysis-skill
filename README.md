# Commercial Meeting Analysis Skill

Transforme a transcrição de uma reunião comercial em um diagnóstico executivo acionável: dores, objeções, riscos, oportunidades, próximos passos e uma mensagem de follow-up pronta.

O fluxo recomendado é simples: use o Fathom para registrar a call no Google Meet, baixe a transcrição e entregue o arquivo ao Codex ou Claude Code.

```text
Google Meet → Fathom → transcrição .txt/.md → Skill → análise comercial
```

## O que a skill entrega

- Resumo executivo da conversa.
- Score comercial de 0 a 100.
- Dores, objetivos, necessidades e critérios de decisão.
- Decisores, influenciadores e lacunas de qualificação.
- Objeções com evidências textuais.
- Pontos fortes e oportunidades de melhoria para o vendedor.
- Riscos da oportunidade e próximos passos.
- E-mail de follow-up personalizado.
- Exportação opcional para Notion.

## Instalação

Pré-requisito: Node.js 20 ou superior.

Clone ou baixe este repositório. No diretório do projeto, instale a skill:

```powershell
# Codex
node install-skill.mjs codex

# Claude Code
node install-skill.mjs claude
```

Abra uma nova sessão do Codex ou Claude Code após a instalação.

## Como usar

1. Grave ou transcreva sua reunião com o Fathom.
2. Baixe a transcrição em `.txt` ou `.md`.
3. No terminal, peça ao agente:

```text
Use a skill commercial-meeting-analysis para analisar
"C:\Users\Nome\Downloads\Reuniao Cliente.txt"
e entregue os pontos comerciais mais importantes.
```

Esse é o modo recomendado: a análise é feita pela sessão atual do Codex/Claude, sem precisar de API da OpenAI.

## Áudio ou vídeo sem transcrição

Se você só tiver `.mp4`, `.mp3`, `.m4a`, `.wav` ou `.webm`, peça primeiro a transcrição ao Fathom. Caso necessário, a skill inclui um script opcional que usa Whisper, mas ele requer uma `OPENAI_API_KEY`:

```powershell
node ~/.codex/skills/commercial-meeting-analysis/scripts/analyze-meeting.mjs "C:\Reunioes\cliente.mp4" --company "Seu produto"
```

## Notion opcional

Com o conector do Notion autorizado no Codex/Claude, peça ao agente para criar a página diretamente. Como alternativa, importe o Markdown gerado. O script opcional também suporta `NOTION_API_KEY` e `NOTION_PARENT_PAGE_ID` via `.env`.

## Estrutura

```text
skills/commercial-meeting-analysis/
├── SKILL.md                         # instruções para o agente
├── agents/openai.yaml               # metadados do Codex
├── .env.example                     # configuração opcional
└── scripts/analyze-meeting.mjs      # Whisper + relatório para áudio/vídeo
```

## Privacidade

Processe somente reuniões para as quais os participantes tenham autorizado gravação e análise. Revise o relatório antes de enviá-lo a terceiros, especialmente nomes, compromissos e informações confidenciais.
