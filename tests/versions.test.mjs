/**
 * Distribution-manifest version equality — all six manifests must parse and
 * carry the same version as package.json.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

const versions = [
  ['package.json', read('package.json').version],
  ['.claude-plugin/plugin.json', read('.claude-plugin/plugin.json').version],
  ['.claude-plugin/marketplace.json', read('.claude-plugin/marketplace.json').plugins?.[0]?.version],
  ['.cursor-plugin/plugin.json', read('.cursor-plugin/plugin.json').version],
  ['gemini-extension.json', read('gemini-extension.json').version],
  ['skill.json', read('skill.json').version],
];

const descriptions = [
  ['package.json', read('package.json').description],
  ['.claude-plugin/plugin.json', read('.claude-plugin/plugin.json').description],
  ['.claude-plugin/marketplace.json', read('.claude-plugin/marketplace.json').plugins?.[0]?.description],
  ['.cursor-plugin/plugin.json', read('.cursor-plugin/plugin.json').description],
  ['gemini-extension.json', read('gemini-extension.json').description],
  ['skill.json', read('skill.json').description],
];

test('every distribution manifest defines a version', () => {
  for (const [file, version] of versions) {
    assert.equal(typeof version, 'string', `${file} must define a version string`);
    assert.notEqual(version, '', `${file} version must not be empty`);
  }
});

test('all distribution manifests carry the same version as package.json', () => {
  const [, reference] = versions[0];
  for (const [file, version] of versions) {
    assert.equal(version, reference, `${file} version must equal package.json's ${reference}`);
  }
});

test('the runtime header and the changelog name the same version', () => {
  const version = versions[0][1];
  const text = (p) => readFileSync(join(root, p), 'utf8');
  assert.ok(text('skills/webmcpify/templates/webmcpify.ts').includes(` * webmcpify ${version} |`));
  assert.ok(text('CHANGELOG.md').includes(`\n## [${version}]`));
  assert.ok(text(`release/v${version}.md`).startsWith(`# webmcpify v${version}`));
});

test('all distribution manifests carry the same description, with the search phrase', () => {
  const [, reference] = descriptions[0];
  for (const [file, description] of descriptions) {
    assert.equal(description, reference, `${file} description must equal package.json`);
  }
  assert.match(reference, /^WebMCP agent skill/);
  const skill = readFileSync(join(root, 'skills/webmcpify/SKILL.md'), 'utf8');
  const front = skill.match(/^---\n([\s\S]*?)\n---\n/)[1];
  const description = front.match(/^description: (.*)$/m)[1];
  assert.match(description, /^WebMCP agent skill/);
  assert.doesNotMatch(description, /: /, 'an unquoted YAML value must not contain ": "');
});

test('every file the skill mentions exists', () => {
  const skillDir = join(root, 'skills/webmcpify');
  for (const doc of ['SKILL.md', 'references/patterns.md', 'references/checking.md', 'references/browsers.md']) {
    const mentioned = readFileSync(join(skillDir, doc), 'utf8').matchAll(/\b(?:references|templates|scripts)\/[\w-]+(?:\.d)?\.(?:md|ts|js|mjs)\b/g);
    for (const [path] of mentioned) assert.ok(existsSync(join(skillDir, path)), `${doc} mentions ${path}`);
  }
});
