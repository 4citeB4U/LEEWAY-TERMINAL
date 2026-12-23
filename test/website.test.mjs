import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(root, 'docs');
const page = path.join(docs, 'index.html');
const imageFiles = [
  'docs/assets/branding/lewway-teminal-logo.png',
  'docs/assets/branding/leewaytermbutton.png',
  'docs/assets/branding/terminal banner.png'
];

test('existing UI package and source files are published from docs root', async () => {
  const html = await readFile(page, 'utf8');
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="viewport" content="width=device-width, initial-scale=1"/);
  assert.match(html, /type="module" src="app\.mjs"/);
  assert.match(html, /href="style\.css"/);
  assert.match(html, /id="tabs"/);
  assert.match(html, /id="codespace"/);
  assert.match(html, /id="run"[^>]*disabled/);
  assert.match(html, /id="cancel"[^>]*disabled/);
  assert.match(html, /Browser adapter: NOT QUALIFIED/);
  assert.ok(existsSync(path.join(docs, 'core.mjs')));
  assert.ok(existsSync(path.join(docs, 'app.mjs')));
  assert.ok(existsSync(path.join(docs, 'style.css')));
  assert.ok(existsSync(path.join(docs, 'test.mjs')));
});

test('all original branding images exist and are linked from the README', async () => {
  const readme = await readFile(path.join(root, 'README.md'), 'utf8');
  const html = await readFile(page, 'utf8');

  for (const imageFile of imageFiles) {
    assert.ok(existsSync(path.join(root, imageFile)), `missing ${imageFile}`);
    const markdownPath = imageFile.replaceAll(' ', '%20');
    const htmlPath = imageFile.slice('docs/'.length).replaceAll(' ', '%20');
    assert.ok(readme.includes(markdownPath), `README does not reference ${imageFile}`);
    if (imageFile.endsWith('lewway-teminal-logo.png')) {
      assert.ok(html.includes(htmlPath), `UI does not reference ${imageFile}`);
    }
  }
});

test('all local image, stylesheet and module URLs resolve under the Pages subpath', async () => {
  const html = await readFile(page, 'utf8');
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));

  for (const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
    const target = match[1];
    if (/^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(target)) continue;
    const [filePart, hash] = target.split('#');
    if (hash && !filePart) {
      assert.ok(ids.has(decodeURIComponent(hash)), `missing anchor ${target}`);
      continue;
    }
    const resolved = path.resolve(path.dirname(page), decodeURIComponent(filePart || ''));
    assert.ok(resolved.startsWith(docs), `link escapes the published docs root: ${target}`);
    assert.ok(existsSync(resolved), `missing published target: ${target}`);
  }
});

test('the published workspace never claims to be an operational shell', async () => {
  const html = await readFile(page, 'utf8');
  const core = await readFile(path.join(docs, 'core.mjs'), 'utf8');
  const app = await readFile(path.join(docs, 'app.mjs'), 'utf8');

  assert.match(html, /workspace labels only/);
  assert.match(html, /no native shell profile is confirmed/);
  assert.match(core, /node\.version/);
  assert.match(core, /node\.help/);
  assert.doesNotMatch(app, /\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/);
  assert.doesNotMatch(app, /\b(?:localStorage|sessionStorage)\b/);
});

test('the website has no external rendering framework dependency', async () => {
  for (const file of ['index.html', 'style.css', 'app.mjs', 'core.mjs']) {
    const contents = await readFile(path.join(docs, file), 'utf8');
    assert.doesNotMatch(contents, /<(?:script|link)[^>]+(?:three|spline|react|vue|angular)/i);
  }
});
