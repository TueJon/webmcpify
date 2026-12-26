/** Writes templates/webmcpify.js from webmcpify.ts, so there is one source. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const file = (extension) => fileURLToPath(new URL(`../skills/webmcpify/templates/webmcpify.${extension}`, import.meta.url));

export function compile() {
  const { outputText } = ts.transpileModule(readFileSync(file('ts'), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, newLine: ts.NewLineKind.LineFeed },
  });
  return outputText.replace(/^( {4})+/gm, (indent) => ' '.repeat(indent.length / 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(file('js'), compile());
