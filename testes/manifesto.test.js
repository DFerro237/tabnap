import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PERMISSAO } from '../extensao/youtube.js';

const pasta = fileURLToPath(new URL('../extensao/', import.meta.url));
const m = JSON.parse(readFileSync(`${pasta}manifest.json`, 'utf8'));

test('permissões exatas; acesso a site só no YouTube e só se a pessoa ligar', () => {
  assert.deepEqual([...m.permissions].sort(), ['alarms', 'storage', 'tabs']);
  assert.deepEqual(m.optional_permissions, ['scripting']);
  assert.deepEqual(m.optional_host_permissions, ['https://www.youtube.com/*']);
  assert.deepEqual(PERMISSAO, { permissions: m.optional_permissions, origins: m.optional_host_permissions });
  for (const k of ['host_permissions', 'content_scripts', 'externally_connectable', 'web_accessible_resources'])
    assert.ok(!(k in m), k);
});
test('todo arquivo citado no manifesto existe', () => {
  assert.deepEqual(Object.keys(m.icons), ['16', '32', '48', '128']);
  for (const a of [m.background.service_worker, m.action.default_popup, ...Object.values(m.icons), ...Object.values(m.action.default_icon)])
    assert.ok(existsSync(pasta + a), a);
});
test('a extensão não usa rede nem HTML dinâmico', () => {
  const proibido = /\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|importScripts/;
  for (const f of readdirSync(pasta).filter((f) => f.endsWith('.js'))) assert.doesNotMatch(readFileSync(pasta + f, 'utf8'), proibido, f);
  for (const f of ['janela.html', 'janela.css']) assert.doesNotMatch(readFileSync(pasta + f, 'utf8'), /https?:|\son\w+=|url\(/, f);
});
