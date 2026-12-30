/* Catálogo publicado e área do administrador (guardados no Supabase).
   Este arquivo é público, e por isso não tem senha nenhuma: quem confere a senha é o servidor,
   e as regras de lá só deixam o administrador gravar. A chave abaixo é a pública, só de visitante. */
window.Admin = (() => {
'use strict';
const URL_BASE = 'https://uagralhcrvqpjkstubih.supabase.co';
const CHAVE = 'sb_publishable_mGEfM7DiNCzdh6V8HvFZcw_vHHiAPhI';
const EMAIL = 'admin@josefplay.invalid'; // conta única do dono; a tela só pede a senha
const PASTA = URL_BASE + '/storage/v1/object/public/videos/';
const GUARDADA = 'jp_sessao';

/* ───────── sessão: a senha só é pedida na primeira vez ───────── */
function lerSessao() {
  try { const s = JSON.parse(localStorage.getItem(GUARDADA)); return s && s.renovar ? s : null; } catch { return null; }
}
let sessao = lerSessao();
let aoSair = () => {};
const logado = () => !!sessao;

function guardar(r) {
  sessao = { acesso: r.access_token, renovar: r.refresh_token, vence: Date.now() + (r.expires_in || 3600) * 1000 };
  try { localStorage.setItem(GUARDADA, JSON.stringify(sessao)); } catch { /* sem armazenamento: vale até fechar */ }
}
function esquecer() {
  sessao = null;
  try { localStorage.removeItem(GUARDADA); } catch { /* sem armazenamento */ }
}

function erroDe(status, corpo) {
  const cod = corpo && (corpo.error_code || corpo.code || corpo.error) || '';
  const texto = cod === 'invalid_credentials' || cod === 'invalid_grant' ? 'Senha errada.'
    : status === 413 || /too large|maximum allowed size/i.test(corpo && corpo.message || '') ? 'O servidor recusou: o vídeo é grande demais.'
    : status === 429 ? 'Muitas tentativas seguidas. Espere uns minutos e tente de novo.'
    : status === 401 || status === 403 ? 'O servidor não deixou gravar. Toque em “Sair” e entre de novo.'
    : status >= 500 ? 'O servidor do site está fora do ar ou pausado. Tente de novo daqui a pouco.'
    : `O servidor respondeu com o erro ${status}. Tente de novo daqui a pouco.`;
  return Object.assign(new Error(texto), { status });
}

async function pedir(caminho, { metodo = 'GET', corpo, token, extra } = {}) {
  let r;
  try {
    r = await fetch(URL_BASE + caminho, {
      method: metodo, cache: 'no-store',
      headers: {
        apikey: CHAVE,
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(corpo ? { 'Content-Type': 'application/json' } : {}),
        ...extra
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined
    });
  } catch { throw new Error('Não consegui falar com o servidor. Confira a internet.'); }
  const texto = await r.text();
  let dados = null;
  try { dados = texto ? JSON.parse(texto) : null; } catch { /* resposta sem JSON */ }
  if (!r.ok) throw erroDe(r.status, dados);
  return dados;
}

async function entrar(senha) {
  guardar(await pedir('/auth/v1/token?grant_type=password', { metodo: 'POST', corpo: { email: EMAIL, password: senha } }));
}

let renovando = null;
async function token() {
  const doAparelho = lerSessao(); // outra aba pode ter renovado
  if (doAparelho) sessao = doAparelho;
  if (!sessao) throw new Error('Entre de novo com a senha.');
  if (sessao.vence - Date.now() > 120000) return sessao.acesso;
  if (!renovando) renovando = (async () => {
    try {
      guardar(await pedir('/auth/v1/token?grant_type=refresh_token', { metodo: 'POST', corpo: { refresh_token: sessao.renovar } }));
    } catch (e) {
      // só esquece o login se o servidor recusou mesmo; falta de internet não derruba
      if (e.status >= 400 && e.status < 500 && e.status !== 429) {
        esquecer(); aoSair();
        throw new Error('Seu login venceu. Entre de novo com a senha.');
      }
      throw e;
    } finally { renovando = null; }
  })();
  await renovando;
  return sessao.acesso;
}

async function sair() {
  const atual = sessao;
  esquecer();
  if (atual) await pedir('/auth/v1/logout?scope=local', { metodo: 'POST', token: atual.acesso }).catch(() => {});
}

/* ───────── catálogo ───────── */
const arrumar = x => ({
  titulos: x && Array.isArray(x.titulos) ? x.titulos : [],
  mais: x && x.mais && typeof x.mais === 'object' ? x.mais : {}
});

async function lerLinha() {
  const linhas = await pedir('/rest/v1/catalogo?id=eq.1&select=dados,versao');
  if (!linhas || !linhas.length) throw new Error('Não achei a lista de vídeos no servidor.');
  return linhas[0];
}
const lerExtras = async () => arrumar((await lerLinha()).dados);

/* ───────── arquivos ───────── */
const publico = nome => PASTA + nome;
const meu = endereco => typeof endereco === 'string' && endereco.startsWith(PASTA);

const tipoDe = nome => ({ mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/x-m4v', jpg: 'image/jpeg' })[nome.split('.').pop()];

async function enviarArquivo(nome, blob, aoAndar) {
  const acesso = await token();
  return new Promise((ok, falha) => {
    const x = new XMLHttpRequest();
    x.open('POST', `${URL_BASE}/storage/v1/object/videos/${nome}`);
    x.setRequestHeader('apikey', CHAVE);
    x.setRequestHeader('Authorization', 'Bearer ' + acesso);
    x.setRequestHeader('Content-Type', tipoDe(nome) || blob.type);
    x.setRequestHeader('cache-control', 'max-age=31536000'); // o nome nunca se repete
    x.upload.onprogress = e => { if (e.lengthComputable) aoAndar(e.loaded / e.total); };
    x.onload = () => {
      if (x.status === 200) return ok();
      let corpo = null;
      try { corpo = JSON.parse(x.responseText); } catch { /* sem JSON */ }
      if (corpo && /exceeded the maximum|too large/i.test(corpo.message || '')) return falha(erroDe(413, corpo));
      falha(erroDe(Number(corpo && corpo.statusCode) || x.status, corpo));
    };
    x.onerror = () => falha(new Error('A internet caiu no meio do envio. Nada foi publicado.'));
    x.send(blob);
  });
}

async function apagarArquivos(enderecos) {
  const nomes = enderecos.filter(meu).map(e => e.slice(PASTA.length));
  if (!nomes.length) return;
  await pedir('/storage/v1/object/videos', { metodo: 'DELETE', token: await token(), corpo: { prefixes: nomes } });
}

/* Envia os arquivos e grava a lista. mudar(extras) altera a lista e devolve os arquivos a apagar. */
async function publicar({ arquivos = [], mudar, aoAndar = () => {} }) {
  const enviados = [];
  try {
    for (const [k, a] of arquivos.entries()) {
      await enviarArquivo(a.nome, a.blob, p => aoAndar(k, arquivos.length, p));
      enviados.push(publico(a.nome));
    }
    for (let tentativa = 1; ; tentativa++) {
      const linha = await lerLinha();
      const extras = arrumar(linha.dados);
      const apagar = mudar(extras) || [];
      const gravadas = await pedir(`/rest/v1/catalogo?id=eq.1&versao=eq.${linha.versao}`, {
        metodo: 'PATCH', token: await token(), extra: { Prefer: 'return=representation' },
        corpo: { dados: extras, versao: linha.versao + 1 }
      });
      if (gravadas && gravadas.length) {
        await apagarArquivos(apagar).catch(() => {}); // se falhar, só sobra um arquivo sem uso
        return extras;
      }
      // nada mudou: alguém gravou ao mesmo tempo (tenta de novo) ou o login não vale
      if (tentativa >= 3) throw new Error('Não consegui gravar. Toque em “Sair”, entre de novo e repita.');
    }
  } catch (erro) {
    await apagarArquivos(enviados).catch(() => {}); // não deixa vídeo perdido ocupando espaço
    throw erro;
  }
}

/* ───────── botão escondido e janela da senha ───────── */
function ligarJanela(aoMudar) {
  const dlg = document.getElementById('admin');
  const form = document.getElementById('a-form');
  const aviso = document.getElementById('a-aviso');
  const botao = document.getElementById('btn-admin');

  function pintar() {
    botao.hidden = !logado(); // visitante não vê nada no canto
    document.getElementById('btn-add').hidden = !logado();
  }
  function abrir() {
    form.reset();
    aviso.textContent = '';
    if (!dlg.open) dlg.showModal();
  }
  // o dono entra pelo endereço do site seguido de #/admin
  function talvezAbrir() {
    if (!/^#\/?admin\/?$/i.test(location.hash)) return;
    history.replaceState(null, '', location.pathname + location.search + '#/');
    if (!logado()) abrir();
  }

  aoSair = () => { pintar(); aoMudar(); };
  botao.addEventListener('click', async () => {
    if (!confirm('Sair neste aparelho? Para voltar, abra o endereço com #/admin e digite a senha.')) return;
    await sair();
    aoSair();
  });
  document.getElementById('a-cancelar').addEventListener('click', () => dlg.close());
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const enviar = form.querySelector('[type=submit]');
    const senha = form.elements.senha.value;
    if (!senha) { aviso.textContent = 'Digite a senha.'; return; }
    enviar.disabled = true;
    aviso.textContent = 'Conferindo…';
    try {
      await entrar(senha);
      dlg.close();
      form.reset();
      pintar();
      await aoMudar();
    } catch (erro) {
      aviso.textContent = erro.message;
    }
    enviar.disabled = false;
  });
  window.addEventListener('hashchange', talvezAbrir);
  // entrar ou sair em outra aba vale para esta também
  window.addEventListener('storage', e => {
    if (e.key !== GUARDADA) return;
    sessao = lerSessao();
    aoSair();
  });
  try { localStorage.removeItem('jp_admin'); } catch { /* sobra do login antigo */ }
  pintar();
  talvezAbrir();
}

return { logado, lerExtras, publicar, publico, meu, arrumar, ligarJanela };
})();
