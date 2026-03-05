import { z } from 'zod';
import { tool, createSdkMcpServer } from '@qwen-code/sdk';

/** Texto base único para instrução e descrição da ferramenta report_to_main. */
const REPORT_TO_MAIN_BASE =
  'ao agente principal apenas o que ele deve saber: um resumo conciso (recomendado até 500 caracteres). Evite spammar. Cada chamada substitui a anterior.';

/** Instrução de formato: o report é exibido no Telegram, então sem Markdown. */
const TELEGRAM_PLAIN_TEXT =
  'O texto do report será exibido no Telegram: use apenas texto simples, sem Markdown (não use **, ##, ###, -, listas em markdown, etc.); quebras de linha e parágrafos são ok.';

/** Instrução para o subagente usar report_to_main (usada no system prompt em modo background). */
export const REPORT_TO_MAIN_INSTRUCTION = `
Você tem a ferramenta report_to_main. Use-a para enviar ${REPORT_TO_MAIN_BASE} ${TELEGRAM_PLAIN_TEXT} Ao concluir sua análise, chame report_to_main com o resumo final.
`;

const REPORT_TO_MAIN_DESCRIPTION = `Envie ${REPORT_TO_MAIN_BASE} ${TELEGRAM_PLAIN_TEXT} Chame ao concluir ou quando tiver algo relevante.`;

/**
 * Cria o MCP server com report_to_main.
 */
export function createReportToMainMcpServer(reportRef: { current: string }) {
  const reportToMainTool = tool(
    'report_to_main',
    REPORT_TO_MAIN_DESCRIPTION,
    {
      text: z.string().describe('Resumo ou resultado que o main agent deve saber'),
    },
    async (args) => {
      reportRef.current = args.text;
      return { content: [{ type: 'text', text: 'Report enviado ao main agent.' }] };
    }
  );

  return createSdkMcpServer({
    name: 'report_to_main',
    version: '1.0.0',
    tools: [reportToMainTool] as Parameters<typeof createSdkMcpServer>[0]['tools'],
  });
}
