import { z } from 'zod';
import { tool, createSdkMcpServer } from '@qwen-code/sdk';
import { exec } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import fs from 'fs/promises';

const execAsync = promisify(exec);

export function createLatexMcpServer() {
  const compileLatexTool = tool(
    'compile_latex',
    'Converte um arquivo LaTeX (.tex) ou uma pasta contendo arquivos LaTeX em um PDF. ' +
    'Se for uma pasta, você deve especificar o arquivo principal (main file). Opcionalmente limpa os arquivos auxiliares após a compilação.',
    {
      inputPath: z.string().describe('Caminho absoluto para o arquivo .tex ou para a pasta do projeto LaTeX'),
      mainFile: z.string().optional().describe('Nome do arquivo principal (ex: main.tex) se inputPath for uma pasta. Padrão: main.tex'),
      outputDir: z.string().optional().describe('Caminho para salvar o PDF gerado. Se omitido, usa a mesma pasta do inputPath.'),
      clean: z.boolean().optional().default(true).describe('Se verdadeiro, remove os arquivos auxiliares (.log, .aux, etc) após a compilação. Padrão: true.'),
    },
    async (args) => {
      try {
        let fullPath = args.inputPath;
        const stats = await fs.stat(fullPath);
        
        let workingDir: string;
        let texFile: string;

        if (stats.isDirectory()) {
          workingDir = fullPath;
          texFile = args.mainFile || 'main.tex';
        } else {
          workingDir = path.dirname(fullPath);
          texFile = path.basename(fullPath);
        }

        // Garante que o arquivo existe
        const texFilePath = path.join(workingDir, texFile);
        await fs.access(texFilePath);

        const outDir = args.outputDir || workingDir;
        
        // Comando latexmk: -pdf gera PDF, -interaction=nonstopmode evita travar em erros, -output-directory define onde salvar
        const command = `latexmk -pdf -interaction=nonstopmode -outdir="${outDir}" "${texFile}"`;

        const { stdout, stderr } = await execAsync(command, { cwd: workingDir });

        const pdfName = texFile.replace(/\.tex$/, '.pdf');
        const pdfPath = path.join(outDir, pdfName);

        // Verifica se o PDF foi realmente criado
        try {
          await fs.access(pdfPath);
        } catch {
          return {
            content: [
              { 
                type: 'text', 
                text: `Erro: O comando terminou mas o PDF não foi encontrado em ${pdfPath}.\n\nSaída:\n${stdout}\n${stderr}` 
              }
            ]
          };
        }

        // Se clean for true, roda o comando de limpeza
        let cleanStatus = '';
        if (args.clean !== false) {
          try {
            await execAsync(`latexmk -c -outdir="${outDir}" "${texFile}"`, { cwd: workingDir });
            cleanStatus = '\nArquivos auxiliares removidos.';
          } catch (cleanErr: any) {
            cleanStatus = `\n(Aviso: Erro ao limpar arquivos auxiliares: ${cleanErr.message})`;
          }
        }

        return {
          content: [
            { 
              type: 'text', 
              text: `Compilação concluída com sucesso.${cleanStatus}\n\nPDF gerado em: ${pdfPath}\n\nSaída (resumo):\n${stdout.slice(-500)}` 
            }
          ]
        };
      } catch (err: any) {
        return {
          content: [
            { 
              type: 'text', 
              text: `Erro ao compilar LaTeX: ${err.message}\n\nCertifique-se de que 'latexmk' e 'pdflatex' estão instalados.` 
            }
          ]
        };
      }
    }
  );

  return createSdkMcpServer({
    name: 'latex',
    version: '1.0.0',
    tools: [compileLatexTool],
  });
}
