/* JosefPlay — sem servidor e sem instalação.
   O catálogo vem de catalogo.js (o que veio junto) + extras.json (o que o administrador publicou).
   Também dá para salvar títulos só no navegador (IndexedDB). */
(() => {
'use strict';

// Se a pasta videos/ não estiver junto (zip pequeno), os episódios vêm do site.
const SITE = 'https://upvar-lal.github.io/Streaming-/';

const $ = (s, r = document) => r.querySelector(s);
function el(tag, attrs, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) n.append(f);
  return n;
}

const guarda = {
  ler(chave, padrao) { try { return JSON.parse(localStorage.getItem(chave)) ?? padrao; } catch { return padrao; } },
  gravar(chave, valor) { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem armazenamento */ } }
};

/* ───────── banco do navegador ───────── */
let bancoP;
function abrirBanco() {
  if (!bancoP) bancoP = new Promise((ok, erro) => {
    const r = indexedDB.open('josefplay', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('titulos', { keyPath: 'id' });
      r.result.createObjectStore('arquivos');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
  return bancoP;
}
async function transacao(loja, modo, fn) {
  const db = await abrirBanco();
  return new Promise((ok, erro) => {
    const t = db.transaction(loja, modo);
    const pedido = fn(t.objectStore(loja));
    t.oncomplete = () => ok(pedido && pedido.result);
    t.onerror = t.onabort = () => erro(t.error);
  });
}
const Banco = {
  titulos: () => transacao('titulos', 'readonly', s => s.getAll()),
  salvar: t => transacao('titulos', 'readwrite', s => s.put(t)),
  apagar: id => transacao('titulos', 'readwrite', s => s.delete(id)),
  arquivo: id => transacao('arquivos', 'readonly', s => s.get(id)),
  salvarArquivo: (id, blob) => transacao('arquivos', 'readwrite', s => s.put(blob, id)),
  apagarArquivo: id => transacao('arquivos', 'readwrite', s => s.delete(id))
};
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ───────── catálogo ───────── */
// fixo = está no site (todo mundo vê); embutido = veio junto com o app (só ganha episódios)
let extras = { titulos: [], mais: {} };
let fixos = [];
let meus = [];
function montarCatalogo() {
  fixos = [
    ...(window.CATALOGO || []).map(t => ({ ...t, fixo: true, embutido: true, episodios: [...t.episodios, ...(extras.mais[t.id] || [])] })),
    ...extras.titulos.map(t => ({ ...t, fixo: true, episodios: t.episodios || [] }))
  ];
}
montarCatalogo();
const todos = () => [...fixos, ...meus];
const achar = id => todos().find(t => t.id === id);

const noDisco = location.protocol === 'file:';
const recentes = new Map(); // o que acabou de ser publicado, enquanto o site não atualiza
function endereco(caminho) {
  if (!caminho || /^(https?|data|blob):/.test(caminho)) return caminho || null;
  if (recentes.has(caminho)) return recentes.get(caminho);
  return noDisco && caminho.includes('/extras/') ? SITE + caminho : caminho;
}

async function carregarExtras() {
  try {
    const r = await fetch((noDisco ? SITE : '') + 'extras.json', { cache: 'no-cache' });
    if (r.ok) { extras = Admin.arrumar(await r.json()); montarCatalogo(); }
  } catch { /* sem internet: fica o que veio junto */ }
}

const urlsDeCapa = new Map();
async function capaDe(t) {
  if (t.fixo) return endereco(t.capa || (t.episodios.find(e => e.miniatura) || {}).miniatura);
  if (t.capaId) {
    if (!urlsDeCapa.has(t.capaId)) {
      const blob = await Banco.arquivo(t.capaId);
      if (blob) urlsDeCapa.set(t.capaId, URL.createObjectURL(blob));
    }
    if (urlsDeCapa.has(t.capaId)) return urlsDeCapa.get(t.capaId);
  }
  return (t.episodios.find(e => e.miniatura) || {}).miniatura || null;
}

/* ───────── progresso ───────── */
let progresso = guarda.ler('jp_progresso', {});
const chaveDe = (t, ep) => t.id + '/' + (ep.id || t.episodios.indexOf(ep) + 1);
const pct = (t, ep) => {
  const p = progresso[chaveDe(t, ep)];
  if (!p) return 0;
  return p.visto ? 100 : Math.min(100, p.d ? (p.t / p.d) * 100 : 0);
};
function ondeParei(t) {
  // episódio para continuar: o último mexido; se já terminou, o seguinte
  let melhor = null;
  t.episodios.forEach((ep, i) => {
    const p = progresso[chaveDe(t, ep)];
    if (p && (!melhor || p.quando > melhor.p.quando)) melhor = { i, p };
  });
  if (!melhor) return null;
  if (!melhor.p.visto) return melhor.i;
  return melhor.i + 1 < t.episodios.length ? melhor.i + 1 : null;
}

const tempo = s => {
  if (!s) return '';
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, seg = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${seg}` : `${m}:${seg}`;
};
const irPara = hash => { location.hash = hash; };
const linkVer = (t, i) => `#/v/${encodeURIComponent(t.id)}/${i + 1}`;
const linkTitulo = t => `#/t/${encodeURIComponent(t.id)}`;

/* ───────── peças da tela ───────── */
function quadro(src, nomeSemImagem, extras) {
  const q = el('div', { class: 'quadro' });
  if (src) q.append(el('img', { src, alt: '', loading: 'lazy' }));
  else q.append(el('div', { class: 'sem' }, nomeSemImagem));
  q.append(...(extras || []).filter(Boolean));
  return q;
}
const barra = p => p > 0 ? el('div', { class: 'barra' }, el('i', { style: `width:${p}%` })) : null;

function cartaoEpisodio(t, i, mostrarSerie) {
  const ep = t.episodios[i];
  const numero = t.tipo === 'serie' ? `${i + 1}. ` : '';
  const q = quadro(endereco(ep.miniatura), ep.titulo,[ep.duracao ? el('span', { class: 'tempo' }, tempo(ep.duracao)) : null, barra(pct(t, ep))]);
  return el('a', { class: 'cartao', href: linkVer(t, i) }, q,
    el('h3', null, numero + ep.titulo),
    mostrarSerie ? el('p', null, t.titulo) : (ep.resumo ? el('p', null, ep.resumo) : null));
}

async function cartaoTitulo(t) {
  const n = t.episodios.length;
  return el('a', { class: 'cartao', href: linkTitulo(t) },
    quadro(await capaDe(t), t.titulo),
    el('h3', null, t.titulo),
    el('p', null, t.tipo === 'serie' ? `Série · ${n} ${n === 1 ? 'episódio' : 'episódios'}` : 'Filme'));
}

function cartaoNovo() {
  if (!Admin.logado()) return null;
  return el('button', { type: 'button', class: 'cartao novo', onclick: () => abrirFormulario() },
    el('div', { class: 'quadro' }, el('span', null, '＋'), 'Adicionar'),
    el('h3', null, 'Série ou filme'),
    el('p', null, 'Do seu aparelho ou por link'));
}

function fila(titulo, filhos, classe) {
  return el('section', { class: 'fila' }, el('h2', null, titulo), el('div', { class: 'grade ' + (classe || '') }, filhos));
}

function botaoAssistir(t) {
  if (!t.episodios.length) return null;
  const i = ondeParei(t);
  const texto = i === null ? '▶ Assistir' : t.tipo === 'serie' ? `▶ Continuar o episódio ${i + 1}` : '▶ Continuar';
  return el('a', { class: 'botao', href: linkVer(t, i ?? 0) }, texto);
}

/* ───────── telas ───────── */
async function telaInicio() {
  const partes = [];
  const d = fixos[0];
  if (d) {
    const hero = el('div', { class: 'destaque' },
      el('div', null,
        d.logo ? el('img', { class: 'logo', src: d.logo, alt: d.titulo }) : el('h1', null, d.titulo),
        el('p', { class: 'ficha' }, `Série · ${d.episodios.length} episódios · criada por ${d.criador || 'Vitor'}`),
        d.frase ? el('p', { class: 'frase' }, d.frase) : null,
        el('p', { class: 'sobre' }, d.descricao),
        el('div', { class: 'acoes' }, botaoAssistir(d), el('a', { class: 'botao fantasma', href: linkTitulo(d) }, 'Ver episódios'))));
    if (d.banner) { hero.style.backgroundImage = `url("${d.banner}")`; hero.style.setProperty('--foto', `url("${new URL(d.banner, location.href)}")`); }
    partes.push(hero);
  }
  const continuar = todos().map(t => ({ t, i: ondeParei(t) })).filter(x => x.i !== null)
    .sort((a, b) => ultimo(b.t) - ultimo(a.t));
  if (continuar.length) partes.push(fila('Continuar assistindo', continuar.map(x => cartaoEpisodio(x.t, x.i, true))));
  if (d) partes.push(fila(`Episódios de ${d.titulo}`, d.episodios.map((_, i) => cartaoEpisodio(d, i))));
  const outros = todos().filter(t => t !== d);
  if (outros.length || Admin.logado()) partes.push(fila('Outras séries e filmes', [...await Promise.all(outros.map(cartaoTitulo)), cartaoNovo()], 'capas'));
  return partes;
}
const ultimo = t => Math.max(0, ...t.episodios.map(ep => (progresso[chaveDe(t, ep)] || {}).quando || 0));

async function telaTipo(tipo) {
  const lista = todos().filter(t => t.tipo === tipo);
  const cartoes = [...await Promise.all(lista.map(cartaoTitulo)), cartaoNovo()];
  if (!lista.length && !Admin.logado()) cartoes.push(el('p', { class: 'vazio' }, tipo === 'serie' ? 'Ainda não tem séries.' : 'Ainda não tem filmes.'));
  return [fila(tipo === 'serie' ? 'Séries' : 'Filmes', cartoes, 'capas')];
}

async function telaTitulo(id) {
  const t = achar(id);
  if (!t) return [fila('Não encontrei esse título', [el('a', { class: 'botao', href: '#/' }, 'Ir para o início')])];
  const n = t.episodios.length;
  const info = el('div', { class: 'info' },
    el('h1', null, t.titulo),
    el('p', { class: 'ficha' }, [t.tipo === 'serie' ? `Série · ${n} ${n === 1 ? 'episódio' : 'episódios'}` : 'Filme',
      t.criador ? ` · criada por ${t.criador}` : '', t.fixo ? '' : ' · salvo neste aparelho'].join('')),
    el('p', { class: 'sobre' }, t.descricao || ''),
    el('div', { class: 'acoes' }, botaoAssistir(t),
      !Admin.logado() ? null : el('button', { type: 'button', class: 'botao fantasma', onclick: () => abrirFormulario(t) }, t.embutido ? '＋ Adicionar episódio' : 'Editar'),
      !t.fixo || (Admin.logado() && !t.embutido) ? el('button', { type: 'button', class: 'botao perigo', onclick: () => apagarTitulo(t) }, 'Apagar') : null));
  const partes = [el('div', { class: 'cabecalho' }, quadro(await capaDe(t), t.titulo), info)];
  if (t.tipo === 'serie' || n > 1) {
    partes.push(n ? fila(t.tipo === 'serie' ? 'Episódios' : 'Partes', t.episodios.map((_, i) => cartaoEpisodio(t, i)))
      : fila('Episódios', [el('p', { class: 'vazio' }, 'Ainda não tem episódio.')]));
  }
  return partes;
}

function telaBusca(q) {
  const limpa = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const alvo = limpa(q);
  const titulos = todos().filter(t => limpa(t.titulo + ' ' + t.descricao).includes(alvo));
  const eps = [];
  for (const t of todos()) t.episodios.forEach((ep, i) => { if (limpa(ep.titulo + ' ' + (ep.resumo || '')).includes(alvo)) eps.push([t, i]); });
  return Promise.all(titulos.map(cartaoTitulo)).then(cartoes => {
    const partes = [];
    if (cartoes.length) partes.push(fila('Séries e filmes', cartoes, 'capas'));
    if (eps.length) partes.push(fila('Episódios', eps.map(([t, i]) => cartaoEpisodio(t, i, true))));
    if (!partes.length) partes.push(fila('Nada encontrado', [el('p', { class: 'vazio' }, `Não achei nada com “${q}”.`)]));
    return partes;
  });
}

let desenho = 0;
let rotaAnterior = null;
async function desenhar() {
  const vez = ++desenho;
  const [, pagina = '', id = '', n = ''] = location.hash.split('/');
  if (pagina === 'v') {
    const t = achar(decodeURIComponent(id));
    const i = Number(n) - 1;
    if (t && t.episodios[i]) { tocar(t, i); return; }
  }
  fecharPlayer();
  const q = $('#busca').value.trim();
  let partes;
  if (q) partes = await telaBusca(q);
  else if (pagina === 't') partes = await telaTitulo(decodeURIComponent(id));
  else if (pagina === 'series') partes = await telaTipo('serie');
  else if (pagina === 'filmes') partes = await telaTipo('filme');
  else partes = await telaInicio();
  if (vez !== desenho) return;
  $('#tela').replaceChildren(...partes);
  const aba = pagina === 'series' || pagina === 'filmes' ? pagina : pagina ? '' : 'inicio';
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('ativa', a.dataset.aba === aba));
  if (rotaAnterior !== location.hash) window.scrollTo({ top: 0, behavior: 'instant' });
  rotaAnterior = location.hash;
  mostrarEspaco();
}

async function mostrarEspaco() {
  if (!meus.length || !navigator.storage || !navigator.storage.estimate) { $('#espaco').textContent = ''; return; }
  const { usage = 0 } = await navigator.storage.estimate();
  $('#espaco').textContent = `Seus vídeos ocupam ${(usage / 1048576).toFixed(0)} MB neste navegador. Se você limpar os dados do navegador, eles somem.`;
}

/* ───────── reprodutor ───────── */
let atual = null; // { t, i, video, url, contagem }
let legendasLigadas = guarda.ler('jp_legendas', false);
let entrouPeloApp = false;

function idYouTube(u) {
  const m = u.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
  return m && m[1];
}
function idDrive(u) {
  const m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:.*&)?id=)([\w-]{10,})/);
  return m && m[1];
}

function lerLegenda(texto) {
  const seg = s => s.replace(',', '.').split(':').reduce((a, p) => a * 60 + parseFloat(p), 0);
  const cues = [];
  for (const bloco of texto.replace(/\r/g, '').split(/\n\s*\n/)) {
    const linhas = bloco.split('\n');
    const k = linhas.findIndex(l => l.includes('-->'));
    if (k < 0) continue;
    const m = linhas[k].match(/([\d:.,]+)\s*-->\s*([\d:.,]+)/);
    if (m) cues.push([seg(m[1]), seg(m[2]), linhas.slice(k + 1).join('\n').replace(/<[^>]+>/g, '')]);
  }
  return cues;
}

function aplicarLegendas(video, cues) {
  if (!cues || !cues.length || !window.VTTCue) return;
  const faixa = video.addTextTrack('subtitles', 'Português', 'pt');
  for (const [a, b, txt] of cues) if (b > a) faixa.addCue(new VTTCue(a, b, txt));
  faixa.mode = legendasLigadas ? 'showing' : 'hidden';
  atual.faixa = faixa;
  $('#p-leg').hidden = false;
}

function rotuloLegenda() { $('#p-leg').textContent = legendasLigadas ? 'Legendas: ligadas' : 'Legendas: desligadas'; }

function salvarPosicao() {
  if (!atual || !atual.video) return;
  const v = atual.video;
  if (!v.duration || !isFinite(v.duration) || v.currentTime < 3) return;
  const visto = v.currentTime > v.duration * 0.93;
  progresso[chaveDe(atual.t, atual.t.episodios[atual.i])] = { t: Math.round(v.currentTime), d: Math.round(v.duration), visto, quando: Date.now() };
  guarda.gravar('jp_progresso', progresso);
}

function soltarVideo() {
  if (!atual) return;
  salvarPosicao();
  clearInterval(atual.contagem);
  if (atual.video) { atual.video.pause(); atual.video.removeAttribute('src'); atual.video.load(); }
  if (atual.url) URL.revokeObjectURL(atual.url);
  atual = null;
}
function fecharPlayer() {
  soltarVideo();
  $('#player').hidden = true;
  $('#p-palco').replaceChildren();
  document.body.style.overflow = '';
}

function aviso(texto, ...botoes) {
  return el('div', { class: 'p-aviso' }, el('p', null, texto), botoes.length ? el('div', { class: 'acoes' }, botoes) : null);
}

async function tocar(t, i) {
  soltarVideo();
  const ep = t.episodios[i];
  const eu = atual = { t, i };
  const palco = $('#p-palco');
  palco.replaceChildren();
  $('#player').hidden = false;
  document.body.style.overflow = 'hidden';
  $('#p-titulo').textContent = t.tipo === 'serie' ? `${t.titulo} · ${i + 1}. ${ep.titulo}` : ep.titulo;
  $('#p-ant').disabled = i === 0;
  $('#p-prox').disabled = i === t.episodios.length - 1;
  $('#p-ant').hidden = $('#p-prox').hidden = t.episodios.length < 2;
  $('#p-leg').hidden = true;
  rotuloLegenda();

  let src = endereco(ep.arquivo || ep.url) || '';
  if (ep.arquivoId) {
    const blob = await Banco.arquivo(ep.arquivoId);
    if (atual !== eu) return;
    if (!blob) { palco.append(aviso('O arquivo desse vídeo não está mais salvo neste navegador. Edite o título e coloque de novo.')); return; }
    src = eu.url = URL.createObjectURL(blob);
  }

  const yt = idYouTube(src), drive = idDrive(src);
  if (yt || drive) {
    const endereco = yt ? `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0` : `https://drive.google.com/file/d/${drive}/preview`;
    palco.append(el('iframe', { src: endereco, title: ep.titulo, allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture', referrerpolicy: 'strict-origin-when-cross-origin' }));
    progresso[chaveDe(t, ep)] = { t: 0, d: 0, visto: true, quando: Date.now() };
    guarda.gravar('jp_progresso', progresso);
    return;
  }

  const video = eu.video = el('video', { controls: true, playsinline: true, preload: 'auto', poster: endereco(ep.miniatura) });
  let tentouSite = false;
  video.addEventListener('error', () => {
    if (atual !== eu) return;
    if (!tentouSite && t.fixo && ep.arquivo && !/^(https?|blob):/.test(src) && !location.href.startsWith(SITE)) {
      tentouSite = true;
      video.src = SITE + ep.arquivo;
      video.play().catch(() => {});
      return;
    }
    palco.append(aviso(!(t.fixo && ep.arquivo) ? 'Não consegui tocar esse vídeo. O navegador toca MP4 (H.264) e WebM; confira também o link ou a internet.'
      : ep.arquivo.includes('/extras/') ? 'Este vídeo acabou de ser publicado ou a internet falhou. Tente de novo em alguns minutos.'
      : `Não achei o vídeo deste episódio. Confira a internet, ou coloque o arquivo na pasta videos com o nome ${ep.arquivo.split('/').pop()}.`));
  });
  video.addEventListener('loadedmetadata', () => {
    const p = progresso[chaveDe(t, ep)];
    if (p && !p.visto && p.t > 5 && p.t < video.duration - 8) video.currentTime = p.t;
  });
  let ultimaGravacao = 0;
  video.addEventListener('timeupdate', () => {
    if (Date.now() - ultimaGravacao > 3000) { ultimaGravacao = Date.now(); salvarPosicao(); }
  });
  video.addEventListener('pause', salvarPosicao);
  video.addEventListener('play', () => { clearInterval(eu.contagem); palco.querySelector('.p-aviso')?.remove(); });
  video.addEventListener('ended', () => { salvarPosicao(); oferecerProximo(eu); });
  video.src = src;
  palco.append(video);
  video.play().catch(() => { /* o navegador pede um toque no play */ });

  let cues = ep.cues || null;
  if (!cues && t.embutido) cues = (window.LEGENDAS || {})[`${t.id}/${i + 1}`];
  else if (!cues && ep.legendaId) {
    const blob = await Banco.arquivo(ep.legendaId);
    if (blob) cues = lerLegenda(await textoDe(blob));
  }
  if (atual === eu) aplicarLegendas(video, cues);
}

async function textoDe(blob) {
  const bytes = await blob.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); } // legendas antigas em ANSI
}

function oferecerProximo(eu) {
  const { t, i } = eu;
  if (i + 1 >= t.episodios.length) return;
  let falta = 6;
  const texto = () => `Próximo: ${t.episodios[i + 1].titulo} — começa em ${falta}s`;
  const caixa = aviso(texto(),
    el('button', { type: 'button', class: 'botao', onclick: () => trocar(i + 1) }, 'Assistir agora'),
    el('button', { type: 'button', class: 'botao fantasma', onclick: () => { clearInterval(eu.contagem); caixa.remove(); } }, 'Cancelar'));
  $('#p-palco').append(caixa);
  eu.contagem = setInterval(() => {
    falta -= 1;
    if (falta <= 0) { clearInterval(eu.contagem); trocar(i + 1); }
    else $('p', caixa).textContent = texto();
  }, 1000);
}
// trocar de episódio sem encher o botão "voltar" do navegador
function trocar(i) {
  history.replaceState(history.state, '', linkVer(atual.t, i));
  desenhar();
}

$('#p-voltar').addEventListener('click', () => {
  if (entrouPeloApp) history.back(); else irPara(atual ? linkTitulo(atual.t) : '#/');
});
$('#p-ant').addEventListener('click', () => trocar(atual.i - 1));
$('#p-prox').addEventListener('click', () => trocar(atual.i + 1));
$('#p-leg').addEventListener('click', () => {
  legendasLigadas = !legendasLigadas;
  guarda.gravar('jp_legendas', legendasLigadas);
  if (atual && atual.faixa) atual.faixa.mode = legendasLigadas ? 'showing' : 'hidden';
  rotuloLegenda();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#player').hidden && !document.fullscreenElement) $('#p-voltar').click();
});
window.addEventListener('pagehide', salvarPosicao);

/* ───────── adicionar e editar ───────── */
const LIMITE_MB = 80; // o GitHub recusa arquivos maiores que 100 MB
const dlg = $('#formulario');
const form = $('#form');
let editando = null; // título em edição
let mantidos = [];   // episódios que continuam na edição
let originais = [];  // como estavam ao abrir
let ocupado = false; // enviando: não deixa fechar

function desenharLista() {
  const caixa = $('#f-lista');
  if (!mantidos.length) { caixa.replaceChildren(); return; }
  caixa.replaceChildren(el('small', null, 'Já salvos (mude o nome ou toque em × para tirar):'),
    ...mantidos.map((ep, k) => el('div', { class: 'linha' },
      el('input', { value: ep.titulo, 'aria-label': `Nome do item ${k + 1}`, oninput: e => { ep.titulo = e.target.value; } }),
      el('button', { type: 'button', 'aria-label': `Tirar ${ep.titulo}`, onclick: () => { mantidos.splice(k, 1); desenharLista(); } }, '×'))));
}

const vaiProSite = () => editando ? !!editando.fixo : form.elements.onde.value === 'site';
function explicarDestino() {
  $('#f-nota').textContent = vaiProSite()
    ? `Vai para o site: todo mundo vê. Cada vídeo pode ter até ${LIMITE_MB} MB. Publique só o que é seu ou que você tem permissão para publicar.`
    : 'Fica salvo só neste aparelho, neste navegador. Não vai para o site.';
}

function abrirFormulario(t) {
  if (!Admin.logado() || ocupado) return;
  editando = t || null;
  form.reset();
  // na série que veio com o app, só mexe nos episódios adicionados depois
  originais = !t ? [] : t.embutido ? (extras.mais[t.id] || []) : t.episodios;
  mantidos = originais.map(e => ({ ...e }));
  $('#f-cabeca').textContent = !t ? 'Adicionar série ou filme' : t.embutido ? `Novos episódios de ${t.titulo}` : 'Editar';
  $('#f-dados').hidden = !!(t && t.embutido);
  $('#f-onde').hidden = !!t;
  $('#f-aviso').textContent = '';
  $('#f-salvar').disabled = false;
  if (t) {
    form.elements.tipo.value = t.tipo;
    form.elements.titulo.value = t.titulo;
    form.elements.descricao.value = t.descricao || '';
  }
  explicarDestino();
  desenharLista();
  dlg.showModal();
}
form.elements.onde.addEventListener('change', explicarDestino);

function lerLinks(texto) {
  const itens = [];
  for (const linha of texto.split('\n').map(l => l.trim()).filter(Boolean)) {
    const corte = linha.lastIndexOf('|');
    const nome = corte >= 0 ? linha.slice(0, corte).trim() : '';
    const url = (corte >= 0 ? linha.slice(corte + 1) : linha).trim();
    let ok = false;
    try { ok = /^https?:$/.test(new URL(url).protocol); } catch { /* não é link */ }
    if (!ok) throw new Error(`Este link não parece certo: ${url}`);
    itens.push({ nome, url });
  }
  return itens;
}

// tira um quadro do vídeo para servir de miniatura
function examinar(blob) {
  return new Promise(ok => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(blob);
    let fim = false;
    const acabar = r => {
      if (fim) return;
      fim = true;
      clearTimeout(limite);
      v.removeAttribute('src'); v.load();
      URL.revokeObjectURL(url);
      ok(r);
    };
    const limite = setTimeout(() => acabar({ duracao: isFinite(v.duration) ? v.duration : 0 }), 10000);
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onerror = () => acabar({ naoToca: true });
    v.onloadeddata = () => { v.currentTime = isFinite(v.duration) ? Math.min(v.duration * 0.15, Math.max(0, v.duration - 0.1)) : 1; };
    v.onseeked = () => {
      const c = document.createElement('canvas');
      c.width = 480; c.height = 270;
      const esc = Math.max(c.width / v.videoWidth, c.height / v.videoHeight);
      const w = v.videoWidth * esc, h = v.videoHeight * esc;
      let miniatura = null;
      try { c.getContext('2d').drawImage(v, (c.width - w) / 2, (c.height - h) / 2, w, h); miniatura = c.toDataURL('image/jpeg', 0.75); }
      catch { /* sem miniatura */ }
      acabar({ miniatura, duracao: isFinite(v.duration) ? v.duration : 0 });
    };
    v.src = url;
  });
}

async function encolherImagem(arquivo) {
  let img;
  try { img = await createImageBitmap(arquivo); } catch { throw new Error('Não consegui abrir a imagem da capa.'); }
  const esc = Math.min(1, 600 / img.width, 900 / img.height);
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
}

const semExtensao = n => n.replace(/\.[^.]+$/, '');
const emOrdem = lista => [...lista].sort((a, b) => a.name.localeCompare(b.name, 'pt', { numeric: true }));
const videoDoLink = l => {
  const yt = idYouTube(l.url);
  return { id: novoId(), titulo: l.nome, url: l.url, miniatura: yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : null };
};

function darNomes(novos, antes, tipo, titulo) {
  if (tipo === 'filme' && !antes && novos.length === 1) { novos[0].titulo = titulo; return; }
  novos.forEach((ep, k) => { if (!ep.titulo) ep.titulo = `${tipo === 'serie' ? 'Episódio' : 'Parte'} ${antes + k + 1}`; });
}

// legendas: pelo mesmo nome do vídeo; as que sobrarem, pela ordem
function parearLegendas(arquivos, antigos, novos) {
  const alvos = [...antigos, ...novos];
  const pares = [], sobras = [];
  for (const f of arquivos) {
    const ep = alvos.find(e => e.base === semExtensao(f.name).toLowerCase());
    if (ep) pares.push([ep, f]); else sobras.push(f);
  }
  const usados = new Set(pares.map(p => p[0]));
  const livres = (novos.length ? novos : antigos).filter(e => !usados.has(e) && !e.legendaId && !e.cues && !(e.url && (idYouTube(e.url) || idDrive(e.url))));
  sobras.slice(0, livres.length).forEach((f, k) => pares.push([livres[k], f]));
  return pares;
}

function lerFormulario() {
  const embutido = !!(editando && editando.embutido);
  const d = {
    tipo: form.elements.tipo.value,
    titulo: embutido ? editando.titulo : form.elements.titulo.value.trim(),
    descricao: form.elements.descricao.value.trim(),
    videos: emOrdem(form.elements.videos.files),
    legendas: emOrdem(form.elements.legendas.files),
    links: lerLinks(form.elements.links.value),
    capa: embutido ? null : form.elements.capa.files[0]
  };
  if (!d.titulo) throw new Error('Escreva o nome.');
  const semNada = !d.videos.length && !d.links.length;
  if (semNada && (embutido ? !originais.length && !d.legendas.length : !mantidos.length)) throw new Error('Escolha pelo menos um vídeo ou cole um link.');
  return d;
}

async function publicarNoSite(d) {
  const aviso_ = $('#f-aviso');
  const embutido = !!(editando && editando.embutido);
  const id = editando ? editando.id : 'site-' + novoId();
  const grande = d.videos.find(f => f.size > LIMITE_MB * 1048576);
  if (grande) throw new Error(`“${grande.name}” tem ${Math.ceil(grande.size / 1048576)} MB. No site cabem até ${LIMITE_MB} MB por vídeo: diminua o vídeo ou use um link do YouTube ou do Drive.`);

  const arquivos = [];
  const juntar = (caminho, blob) => { arquivos.push({ caminho, blob }); return caminho; };
  const novos = [];
  for (const [k, f] of d.videos.entries()) {
    aviso_.textContent = `Preparando vídeo ${k + 1} de ${d.videos.length}…`;
    const info = await examinar(f);
    if (info.naoToca) throw new Error(`“${f.name}” não toca no navegador. Converta para MP4 (H.264) e tente de novo.`);
    const eid = novoId();
    const ext = (f.name.match(/\.(mp4|webm|m4v|mov)$/i) || [0, 'mp4'])[1].toLowerCase();
    const ep = { id: eid, titulo: semExtensao(f.name), base: semExtensao(f.name).toLowerCase(), arquivo: juntar(`videos/extras/${eid}.${ext}`, f), duracao: Math.round(info.duracao || 0) };
    if (info.miniatura) ep.miniatura = juntar(`img/extras/${eid}.jpg`, await (await fetch(info.miniatura)).blob());
    novos.push(ep);
  }
  novos.push(...d.links.map(videoDoLink));
  const antes = embutido ? editando.episodios.length - (originais.length - mantidos.length) : mantidos.length;
  darNomes(novos, antes, d.tipo, d.titulo);

  const cuesDosAntigos = new Map();
  for (const [ep, f] of parearLegendas(d.legendas, mantidos, novos)) {
    const cues = lerLegenda(await textoDe(f));
    if (novos.includes(ep)) ep.cues = cues; else cuesDosAntigos.set(ep.id, cues);
  }
  const capaNova = d.capa ? juntar(`img/extras/capa-${novoId()}.jpg`, await encolherImagem(d.capa)) : null;

  const nomes = new Map(mantidos.map(e => [e.id, e.titulo.trim() || 'Sem nome']));
  const tirados = new Set(originais.filter(e => !nomes.has(e.id)).map(e => e.id));
  const publicado = c => c && c.startsWith('img/extras/') || c && c.startsWith('videos/extras/');
  const mudar = ex => {
    const apagar = [];
    const ajustar = lista => [
      ...lista.filter(e => {
        if (!tirados.has(e.id)) return true;
        apagar.push(...[e.arquivo, e.miniatura].filter(publicado));
        return false;
      }).map(e => ({ ...e, titulo: nomes.get(e.id) ?? e.titulo, ...(cuesDosAntigos.has(e.id) ? { cues: cuesDosAntigos.get(e.id) } : {}) })),
      ...novos
    ];
    if (embutido) ex.mais[id] = ajustar(ex.mais[id] || []);
    else {
      let t = ex.titulos.find(x => x.id === id);
      if (!t) {
        if (editando) throw new Error('Esse título foi apagado em outro aparelho.');
        t = { id, episodios: [], criado: Date.now() };
        ex.titulos.push(t);
      }
      Object.assign(t, { tipo: d.tipo, titulo: d.titulo, descricao: d.descricao, episodios: ajustar(t.episodios) });
      if (capaNova) { if (publicado(t.capa)) apagar.push(t.capa); t.capa = capaNova; }
    }
    return apagar;
  };

  aviso_.textContent = 'Publicando…';
  const depois = await Admin.publicar({
    arquivos, mudar, mensagem: `Admin: ${editando ? 'atualiza' : 'adiciona'} ${d.titulo}`,
    aoAndar: (k, n, p) => { aviso_.textContent = `Enviando arquivo ${k + 1} de ${n}: ${Math.round(p * 100)}%. Não feche esta tela.`; }
  });
  for (const a of arquivos) recentes.set(a.caminho, URL.createObjectURL(a.blob));
  extras = depois;
  montarCatalogo();
  return id;
}

async function salvarNoAparelho(d) {
  const aviso_ = $('#f-aviso');
  const id = editando ? editando.id : 'meu-' + novoId();
  const gravados = [];
  const guardarArquivo = async blob => { const a = novoId(); await Banco.salvarArquivo(a, blob); gravados.push(a); return a; };
  try {
    if (d.videos.length && navigator.storage) {
      if (navigator.storage.persist) navigator.storage.persist().catch(() => {});
      if (navigator.storage.estimate) {
        const { quota = 0, usage = 0 } = await navigator.storage.estimate();
        const precisa = d.videos.reduce((s, f) => s + f.size, 0);
        if (quota && precisa > quota - usage) throw new Error('Não cabe: falta espaço no navegador para esses vídeos.');
      }
    }
    const novos = [];
    let ruins = 0;
    for (const [k, f] of d.videos.entries()) {
      aviso_.textContent = `Guardando vídeo ${k + 1} de ${d.videos.length}…`;
      const info = await examinar(f);
      if (info.naoToca) ruins++;
      novos.push({ id: novoId(), titulo: semExtensao(f.name), base: semExtensao(f.name).toLowerCase(), arquivoId: await guardarArquivo(f), miniatura: info.miniatura || null, duracao: info.duracao || 0 });
    }
    novos.push(...d.links.map(videoDoLink));
    darNomes(novos, mantidos.length, d.tipo, d.titulo);
    for (const [ep, f] of parearLegendas(d.legendas, mantidos, novos)) ep.legendaId = await guardarArquivo(f);
    const episodios = [...mantidos, ...novos];
    const capaId = d.capa ? await guardarArquivo(d.capa) : editando ? editando.capaId : null;

    await Banco.salvar({ id, tipo: d.tipo, titulo: d.titulo, descricao: d.descricao, capaId, episodios, criado: editando ? editando.criado : Date.now() });

    // limpa o que deixou de ser usado
    if (editando) {
      const usados = new Set([capaId, ...episodios.flatMap(e => [e.arquivoId, e.legendaId])]);
      for (const a of [editando.capaId, ...editando.episodios.flatMap(e => [e.arquivoId, e.legendaId])]) {
        if (a && !usados.has(a)) await Banco.apagarArquivo(a);
      }
    }
    await recarregarMeus();
    if (ruins) alert('Salvei, mas um dos vídeos pode não tocar neste navegador. Se não tocar, converta para MP4.');
    return id;
  } catch (erro) {
    for (const a of gravados) await Banco.apagarArquivo(a).catch(() => {});
    if (erro && erro.name === 'QuotaExceededError') throw new Error('Não coube: o navegador ficou sem espaço.');
    throw erro;
  }
}

function travar(sim) {
  ocupado = sim;
  $('#f-salvar').disabled = sim;
  $('#f-cancelar').disabled = sim;
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (ocupado) return;
  travar(true);
  try {
    const d = lerFormulario();
    const noSite = vaiProSite();
    const id = noSite ? await publicarNoSite(d) : await salvarNoAparelho(d);
    travar(false);
    dlg.close();
    if (noSite) alert('Publicado! Em alguns minutos aparece para todo mundo.');
    const destino = linkTitulo({ id });
    if (location.hash === destino) desenhar(); else irPara(destino);
  } catch (erro) {
    $('#f-aviso').textContent = (erro && erro.message) || 'Não consegui salvar.';
    travar(false);
  }
});
$('#f-cancelar').addEventListener('click', () => dlg.close());
dlg.addEventListener('cancel', e => { if (ocupado) e.preventDefault(); });
window.addEventListener('beforeunload', e => { if (ocupado) e.preventDefault(); });
$('#btn-add').addEventListener('click', () => abrirFormulario());

async function apagarTitulo(t) {
  if (ocupado) return;
  if (!confirm(t.fixo ? `Apagar “${t.titulo}” do site? Ninguém mais vai ver.` : `Apagar “${t.titulo}” deste aparelho?`)) return;
  if (t.fixo) {
    ocupado = true;
    try {
      extras = await Admin.publicar({
        mensagem: `Admin: apaga ${t.titulo}`,
        mudar: ex => {
          const k = ex.titulos.findIndex(x => x.id === t.id);
          if (k < 0) return [];
          const [x] = ex.titulos.splice(k, 1);
          return [x.capa, ...(x.episodios || []).flatMap(e => [e.arquivo, e.miniatura])].filter(c => c && /^(img|videos)\/extras\//.test(c));
        }
      });
      montarCatalogo();
    } catch (erro) { ocupado = false; alert(erro.message); return; }
    ocupado = false;
  } else {
    for (const a of [t.capaId, ...t.episodios.flatMap(e => [e.arquivoId, e.legendaId])]) if (a) await Banco.apagarArquivo(a);
    await Banco.apagar(t.id);
    await recarregarMeus();
  }
  for (const k of Object.keys(progresso)) if (k.startsWith(t.id + '/')) delete progresso[k];
  guarda.gravar('jp_progresso', progresso);
  irPara('#/');
}

async function recarregarMeus() {
  try { meus = ((await Banco.titulos()) || []).sort((a, b) => a.criado - b.criado); }
  catch { meus = []; }
}

/* ───────── começo ───────── */
let esperaBusca;
$('#busca').addEventListener('input', () => { clearTimeout(esperaBusca); esperaBusca = setTimeout(desenhar, 180); });
window.addEventListener('hashchange', e => {
  entrouPeloApp = !/#\/v\//.test(new URL(e.oldURL).hash) && /#\/v\//.test(new URL(e.newURL).hash);
  if (!location.hash.startsWith('#/v/')) entrouPeloApp = false;
  $('#busca').value = '';
  if (dlg.open && !ocupado) dlg.close();
  desenhar();
});

Admin.ligarJanela(async () => {
  if (Admin.logado()) {
    // o admin vê a lista mais nova direto do GitHub, sem esperar o site atualizar
    try { extras = await Admin.lerExtras(); montarCatalogo(); }
    catch (erro) { alert(erro.message); }
  }
  desenhar();
});

(async () => {
  await recarregarMeus();
  const lista = carregarExtras();
  const demorou = await Promise.race([lista.then(() => false), new Promise(ok => setTimeout(ok, 2500, true))]);
  await desenhar();
  if (demorou) lista.then(() => { if ($('#player').hidden) desenhar(); });
})();
})();
