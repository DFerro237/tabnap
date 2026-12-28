import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ICONE, anotarPonto, ehYouTube, escurecerIcone, restaurarIcone } from '../extensao/youtube.js';

// Roda a função injetada com uma página imitada e devolve o endereço que ela deixou.
function anotar(endereco, video, { aoVivo = false, anuncio = false } = {}) {
  let final = endereco;
  const globais = {
    location: { href: endereco },
    history: { state: { a: 1 }, replaceState: (estado, _titulo, url) => { assert.deepEqual(estado, { a: 1 }); final = String(url); } },
    document: {
      querySelector: (s) => {
        if (s.includes('ad-showing')) return anuncio ? {} : null;
        if (s.includes('ytp-live')) return aoVivo ? {} : null;
        return video;
      },
    },
  };
  const nomes = Object.keys(globais);
  // A função vai sozinha para a página: recriá-la do texto prova que não depende de nada do módulo.
  new Function(...nomes, `(${anotarPonto})()`)(...nomes.map((n) => globais[n]));
  return final;
}
const video = (currentTime, extra = {}) => ({ currentTime, duration: 600, ended: false, ...extra });
const V = 'https://www.youtube.com/watch?v=abc';

test('só o site principal do YouTube conta', () => {
  for (const u of [V, 'https://www.youtube.com/', 'https://www.youtube.com/shorts/abc']) assert.equal(ehYouTube(u), true, u);
  for (const u of ['https://music.youtube.com/watch?v=abc', 'http://www.youtube.com/watch?v=abc', 'https://www.youtube.com.exemplo.com/watch?v=abc', 'nada', undefined])
    assert.equal(ehYouTube(u), false, String(u));
});

test('anota o segundo inteiro e preserva o resto do endereço', () => {
  assert.equal(anotar(V, video(317.8)), `${V}&t=317s`);
  assert.equal(anotar(`${V}&list=L&index=3&t=10s`, video(42)), `${V}&list=L&index=3&t=42s`);
});

test('vídeo que ainda não tocou mantém o tempo do link', () => {
  assert.equal(anotar(`${V}&t=100s`, video(0)), `${V}&t=100s`);
  assert.equal(anotar(V, video(0.4)), V);
});

test('vídeo terminado volta ao começo', () => {
  assert.equal(anotar(`${V}&t=100s`, video(600, { ended: true })), V);
});

test('ao vivo, anúncio, sem vídeo ou fora da página de vídeo: não mexe', () => {
  assert.equal(anotar(V, video(50), { aoVivo: true }), V);
  assert.equal(anotar(V, video(50, { duration: Infinity })), V);
  assert.equal(anotar(V, video(50, { duration: NaN })), V);
  assert.equal(anotar(V, video(9), { anuncio: true }), V);
  assert.equal(anotar(V, null), V);
  assert.equal(anotar('https://www.youtube.com/', video(50)), 'https://www.youtube.com/');
});

test('escurecer troca o ícone uma vez só e restaurar devolve os originais', () => {
  const links = [{ rel: 'icon', dataset: {} }, { rel: 'shortcut icon', dataset: {} }, { rel: 'stylesheet', dataset: {} }];
  // O navegador reconhece a palavra em qualquer posição: "tabnap icon" ainda seria um ícone.
  const ehIcone = (l) => l.rel.split(' ').includes('icon');
  const document = {
    head: { append: (l) => links.push(Object.assign(l, { remove: () => links.splice(links.indexOf(l), 1) })) },
    createElement: () => ({}),
    getElementById: (id) => links.find((l) => l.id === id) ?? null,
    querySelectorAll: (s) => links.filter((l) => (s.includes('tabnap') ? l.dataset?.tabnapRel : ehIcone(l))),
  };
  const rodar = (f, ...args) => new Function('document', 'args', `(${f})(...args)`)(document, args);
  const antes = links.map((l) => l.rel);
  rodar(escurecerIcone, ICONE);
  rodar(escurecerIcone, ICONE);
  assert.deepEqual(links.filter(ehIcone).map((l) => l.href), [ICONE]);
  rodar(restaurarIcone);
  assert.deepEqual(links.map((l) => l.rel), antes);
});

test('o ícone é uma imagem embutida, sem buscar nada na rede', () => {
  assert.match(ICONE, /^data:image\/svg\+xml,/);
  assert.doesNotMatch(decodeURIComponent(ICONE), /href|url\(|<script/);
});
