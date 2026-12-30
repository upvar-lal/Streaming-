/* Área do administrador.
   O código do site é público, então nenhuma senha escrita aqui protegeria nada.
   Quem protege é a chave do GitHub: sem ela ninguém grava. A senha só tranca a chave neste aparelho. */
window.Admin = (() => {
'use strict';
const REPO = 'https://api.github.com/repos/upvar-lal/Streaming-';
const RAMO = 'main';
const GUARDADA = 'jp_admin';
let chave = null; // só na memória: fechou a página, pede a senha de novo

const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function derivar(senha, sal) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: 310000, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function erroDe(status) {
  const texto = status === 401 ? 'A chave não vale (está errada, venceu ou foi apagada). Toque em “Trocar a chave”.'
    : status === 403 || status === 404 ? 'O GitHub não deixou gravar. A chave precisa ter “Contents: Read and write” no repositório Streaming-.'
    : `O GitHub respondeu com o erro ${status}. Tente de novo daqui a pouco.`;
  return Object.assign(new Error(texto), { status });
}

async function api(caminho, { metodo = 'GET', corpo, cru = false, token = chave } = {}) {
  let r;
  try {
    r = await fetch(REPO + caminho, {
      method: metodo, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token, Accept: cru ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
      body: corpo ? JSON.stringify(corpo) : undefined
    });
  } catch { throw new Error('Não consegui falar com o GitHub. Confira a internet.'); }
  if (!r.ok) throw erroDe(r.status);
  return cru ? r.text() : r.json();
}

// gravar um arquivinho solto é a prova de que a chave pode escrever no repositório
const conferir = token => api('/git/blobs', { metodo: 'POST', token, corpo: { content: 'ok', encoding: 'utf-8' } });

function temChave() {
  try { return !!localStorage.getItem(GUARDADA); } catch { return false; }
}

async function primeiroAcesso(token, senha) {
  await conferir(token);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const dados = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derivar(senha, sal), new TextEncoder().encode(token));
  localStorage.setItem(GUARDADA, JSON.stringify({ sal: b64(sal), iv: b64(iv), dados: b64(dados) }));
  chave = token;
}

async function entrar(senha) {
  let token;
  try {
    const g = JSON.parse(localStorage.getItem(GUARDADA));
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(g.iv) }, await derivar(senha, deB64(g.sal)), deB64(g.dados));
    token = new TextDecoder().decode(claro);
  } catch { throw new Error('Senha errada.'); }
  await conferir(token);
  chave = token;
}

const arrumar = x => ({
  titulos: x && Array.isArray(x.titulos) ? x.titulos : [],
  mais: x && x.mais && typeof x.mais === 'object' ? x.mais : {}
});

async function lerExtras(ref = RAMO) {
  try { return arrumar(JSON.parse(await api('/contents/extras.json?ref=' + ref, { cru: true }))); }
  catch (e) { if (e.status === 404) return arrumar(); throw e; }
}

const lerB64 = blob => new Promise((ok, falha) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = () => falha(new Error('Não consegui ler o arquivo.'));
  r.readAsDataURL(blob);
});

async function enviarArquivo(blob, aoAndar) {
  const corpo = new Blob(['{"encoding":"base64","content":"', await lerB64(blob), '"}'], { type: 'application/json' });
  return new Promise((ok, falha) => {
    const x = new XMLHttpRequest();
    x.open('POST', REPO + '/git/blobs');
    x.setRequestHeader('Authorization', 'Bearer ' + chave);
    x.setRequestHeader('Accept', 'application/vnd.github+json');
    x.upload.onprogress = e => { if (e.lengthComputable) aoAndar(e.loaded / e.total); };
    x.onload = () => x.status === 201 ? ok(JSON.parse(x.responseText).sha) : falha(erroDe(x.status));
    x.onerror = () => falha(new Error('A internet caiu no meio do envio. Nada foi publicado.'));
    x.send(corpo);
  });
}

/* Publica tudo de uma vez só. mudar(extras) altera o catálogo e devolve os arquivos a apagar. */
async function publicar({ arquivos = [], mudar, mensagem, aoAndar = () => {} }) {
  const prontos = [];
  for (const [k, a] of arquivos.entries()) {
    const sha = await enviarArquivo(a.blob, p => aoAndar(k, arquivos.length, p));
    prontos.push({ path: a.caminho, mode: '100644', type: 'blob', sha });
  }
  for (let tentativa = 1; ; tentativa++) {
    const ponta = (await api('/git/ref/heads/' + RAMO)).object.sha;
    const base = (await api('/git/commits/' + ponta)).tree.sha;
    const extras = await lerExtras(ponta);
    const apagar = mudar(extras) || [];
    let remover = [];
    if (apagar.length) {
      const existentes = new Set((await api(`/git/trees/${base}?recursive=1`)).tree.map(i => i.path));
      remover = apagar.filter(c => existentes.has(c)).map(c => ({ path: c, mode: '100644', type: 'blob', sha: null }));
    }
    const lista = { path: 'extras.json', mode: '100644', type: 'blob', content: JSON.stringify(extras, null, 1) + '\n' };
    const arvore = await api('/git/trees', { metodo: 'POST', corpo: { base_tree: base, tree: [...prontos, ...remover, lista] } });
    const commit = await api('/git/commits', { metodo: 'POST', corpo: { message: mensagem, tree: arvore.sha, parents: [ponta] } });
    try {
      await api('/git/refs/heads/' + RAMO, { metodo: 'PATCH', corpo: { sha: commit.sha } });
      return extras;
    } catch (e) {
      if (e.status !== 422 || tentativa >= 3) throw e; // alguém gravou ao mesmo tempo: tenta de novo
    }
  }
}

/* ───────── janela de entrada ───────── */
function ligarJanela(aoMudar) {
  const dlg = document.getElementById('admin');
  const form = document.getElementById('a-form');
  const aviso = document.getElementById('a-aviso');
  const botao = document.getElementById('btn-admin');

  function preparar() {
    const novo = !temChave();
    form.reset();
    aviso.textContent = '';
    document.getElementById('a-novo').hidden = !novo;
    document.getElementById('a-rep').hidden = !novo;
    document.getElementById('a-trocar').hidden = novo;
  }
  function pintar() {
    botao.textContent = chave ? 'Sair' : '🔒 Admin';
    document.getElementById('btn-add').hidden = !chave;
  }

  botao.addEventListener('click', () => {
    if (chave) { chave = null; pintar(); aoMudar(); return; }
    preparar();
    dlg.showModal();
  });
  document.getElementById('a-cancelar').addEventListener('click', () => dlg.close());
  document.getElementById('a-trocar').addEventListener('click', () => {
    if (!confirm('Esquecer a chave e a senha deste aparelho?')) return;
    localStorage.removeItem(GUARDADA);
    preparar();
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const enviar = form.querySelector('[type=submit]');
    const senha = form.elements.senha.value;
    enviar.disabled = true;
    try {
      if (!window.crypto || !crypto.subtle) throw new Error('Este navegador não deixa entrar por aqui. Abra o site pelo endereço https.');
      if (temChave()) {
        aviso.textContent = 'Conferindo…';
        await entrar(senha);
      } else {
        const token = form.elements.token.value.trim();
        if (!token) throw new Error('Cole a chave do GitHub.');
        if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 letras ou números.');
        if (senha !== form.elements.senha2.value) throw new Error('As duas senhas estão diferentes.');
        aviso.textContent = 'Conferindo a chave…';
        await primeiroAcesso(token, senha);
      }
      dlg.close();
      form.reset();
      pintar();
      await aoMudar();
    } catch (erro) {
      aviso.textContent = erro.message;
    }
    enviar.disabled = false;
  });
  pintar();
}

return { logado: () => !!chave, lerExtras, publicar, arrumar, ligarJanela };
})();
