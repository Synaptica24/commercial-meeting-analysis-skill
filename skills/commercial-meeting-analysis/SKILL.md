---
name: commercial-meeting-analysis
description: Transcribe and analyze commercial meetings, sales calls, discovery calls, or Google Meet recordings. Use when given a local audio, video, or Fathom transcript and asked for executive insights, buyer pain, objections, qualification gaps, sales coaching, next steps, a follow-up message, or an optional Notion export.
---

# Análise de reunião comercial

Use esta skill depois que o usuário baixar uma gravação ou transcrição do Fathom. A skill não grava chamadas nem acessa o Fathom; ela processa apenas o arquivo local fornecido pelo usuário.

## Execução

1. Confirme que há autorização dos participantes para processar a gravação.
2. Aceite `.mp4`, `.mp3`, `.m4a`, `.wav`, `.webm`, `.txt` ou `.md`. Prefira sempre a transcrição `.txt` ou `.md` do Fathom: ela evita nova transcrição, preserva participantes e não exige API externa.
3. Para `.txt` e `.md`, leia o arquivo diretamente e faça a análise nesta sessão do Codex/Claude. Entregue o relatório ao usuário e crie Markdown/JSON no diretório de trabalho se solicitado.
4. Para áudio/vídeo sem transcrição, peça que o usuário exporte a transcrição do Fathom. Use o script opcional apenas se o usuário já tiver uma `OPENAI_API_KEY` e solicitar transcrição por Whisper.

```powershell
node <pasta-da-skill>/scripts/analyze-meeting.mjs "C:\Downloads\Reuniao cliente.mp4" --company "Produto vendido" --notion
```

5. Para Notion, use o conector do Notion já autorizado quando ele estiver disponível. Caso não esteja, entregue o Markdown e explique como o usuário pode importá-lo; não peça credenciais desnecessárias.

## Configuração

Nenhuma API é necessária para o fluxo recomendado: transcrição do Fathom + análise pela sessão atual do Codex/Claude.

O script incluído é opcional e exige `OPENAI_API_KEY`; ele usa Whisper para áudio/vídeo e pula essa etapa para `.txt` e `.md`. Para sua exportação própria ao Notion, defina `NOTION_API_KEY` e `NOTION_PARENT_PAGE_ID`; a página precisa estar compartilhada com a integração.

## Saída obrigatória

O script gera Markdown e JSON com: resumo executivo, score comercial, dor e contexto, critérios, stakeholders, oportunidade, objeções com evidências, pontos fortes, melhorias, riscos, próximos passos e e-mail de follow-up. Registre como lacuna tudo que não foi dito na reunião.
