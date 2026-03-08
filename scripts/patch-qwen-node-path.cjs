#!/usr/bin/env node
/**
 * Patch @qwen-code/sdk: usa "node" (resolvido via PATH) em vez de process.execPath.
 * Corrige spawn ENOENT com nvm e Docker (path absoluto do nvm pode não existir no subprocess).
 */
const fs = require('fs');
const path = require('path');

const distDir = path.join(process.cwd(), 'node_modules/@qwen-code/sdk/dist');
if (!fs.existsSync(distDir)) {
  console.warn('[patch-qwen] @qwen-code/sdk não encontrado, skip.');
  process.exit(0);
}

const needle = 'process.execPath';
// Usa `command -v node` em runtime (path correto com nvm). Fallback: process.execPath
const replacement = '(function(){try{var r=require("child_process").execSync("command -v node",{encoding:"utf8"}).trim();if(r)return r;}catch(e){}return process.execPath;})()';
let patched = 0;

for (const name of ['index.cjs', 'index.mjs']) {
  const filePath = path.join(distDir, name);
  if (!fs.existsSync(filePath)) continue;
  let content = fs.readFileSync(filePath, 'utf8');
  if (!content.includes(needle)) continue;
  content = content.split(needle).join(replacement);
  fs.writeFileSync(filePath, content);
  patched++;
  console.log(`[patch-qwen] ${name}: substituído process.execPath por "node".`);
}

if (patched === 0) {
  console.warn('[patch-qwen] process.execPath não encontrado no SDK, skip.');
}
