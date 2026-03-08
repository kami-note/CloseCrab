#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const distDir = path.join(process.cwd(), 'node_modules/@qwen-code/sdk/dist');
if (!fs.existsSync(distDir)) {
  console.warn('[patch-qwen] @qwen-code/sdk não encontrado, skip.');
  process.exit(0);
}

const replacements = [
  {
    name: 'CJS Function',
    needle: /command:\s*\(function\(\)\{try\{return require\("child_process"\)\.execSync\("command -v node".*?catch\(e\)\{return "node";\}\}\)\(\)/g,
    replacement: 'command: process.execPath'
  },
  {
    name: 'ESM Function',
    needle: /command:\s*\(function\(\)\{try\{return [a-z0-9]+\("command -v node".*?catch\(e\)\{return "node";\}\}\)\(\)/g,
    replacement: 'command: process.execPath'
  },
  {
    name: 'Literal node',
    needle: /command:"node",args:\[([a-z0-9])\]/g,
    replacement: 'command:process.execPath,args:[$1]'
  }
];

let totalPatched = 0;

for (const name of ['index.cjs', 'index.mjs']) {
  const filePath = path.join(distDir, name);
  if (!fs.existsSync(filePath)) continue;

  let content = fs.readFileSync(filePath, 'utf8');
  let changed = false;
  
  for (const r of replacements) {
    if (r.needle.test(content)) {
      content = content.replace(r.needle, r.replacement);
      console.log(`[patch-qwen] ${name}: Aplicado patch '${r.name}'.`);
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(filePath, content);
    totalPatched++;
  } else {
    // Se não encontrou os padrões complexos, tenta um replace simples na string "node" se estiver em contexto de spawn
    if (content.includes('command:"node"')) {
       content = content.replace(/command:"node"/g, 'command:process.execPath');
       fs.writeFileSync(filePath, content);
       console.log(`[patch-qwen] ${name}: Aplicado patch fallback 'command:"node"'.`);
       totalPatched++;
    }
  }
}

if (totalPatched === 0) {
  console.warn('[patch-qwen] Nenhum padrão encontrado. Verifique se o SDK mudou ou se já está corrigido.');
}
