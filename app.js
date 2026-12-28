'use strict';
/* ---------- dados ---------- */
const $ = (s, p = document) => p.querySelector(s), $$ = (s, p = document) => [...p.querySelectorAll(s)];
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = v => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const ler = (k, d) => { try { const v = JSON.parse(localStorage.getItem('es-' + k)); return v ?? d; } catch { return d; } };
const gravar = (k, v) => { try { localStorage.setItem('es-' + k, JSON.stringify(v)); } catch {} };
const PADRAO = { nome: 'Dona Cereja', zap: '', taxa: 8, entrega: false, abre: '08:00', fecha: '18:00', cidade: 'Piraju/SP', logo: '', logoF: 'q', logoT: 104, minimo: 0, pausa: false, autoImp: false, ante: { salgados: 1, bandejas: 0, bolos: 3, tortas: 3 }, fechados: [], bairros: [{ n: 'Centro', v: 8 }], cupons: [{ c: 'BEMVINDO10', t: 'p', v: 10, min: 0 }] };
let cfg = { ...PADRAO, ...ler('cfg', {}) }, over = ler('over', {}), pedidos = ler('pedidos', []), sacola = ler('sacola', []), eu = ler('eu', { ids: [] }), clientes = ler('clientes', {}), balcao = null;
const POR = Object.fromEntries(CARDAPIO.map(i => [i.id, i]));
const item = id => { const b = POR[id]; return b && { ...b, ...(over[id] || {}) }; };
/* como cada item é vendido: cento (de 25 em 25), quilo (de meio em meio) ou unidade */
const PASSO = { cento: 25, kg: .5, un: 1 }, MINQ = { cento: 25, kg: 1, un: 1 }, INI = { cento: 100, kg: 2, un: 1 };
const qtx = l => l.u === 'kg' ? `${String(l.q).replace('.', ',')} kg` : l.u === 'cento' ? `${l.q} un.` : `${l.q}x`;
const val = l => Math.round(l.v * l.q * 100) / 100;
const img = f => `img/${f}.webp`;
const CATS = { salgados: 'Salgadinhos', bandejas: 'Bandejinhas e caixa mix', bolos: 'Bolos', tortas: 'Tortas e sobremesas' };
const FILT = { frito: 'Fritos', assado: 'Assados', frango: 'Frango', carne: 'Carne', queijo: 'Queijo', 'sem carne': 'Sem carne', fruta: 'Com fruta', 'massa branca': 'Massa branca', chocolate: 'Massa de chocolate', morango: 'Com morango', salgada: 'Salgadas', doce: 'Doces' };
const PASSOS = { novo: 'Pedido recebido', aceito: 'Confirmado', preparo: 'Em preparo', saiu: 'Saiu para entrega', pronto: 'Pronto para retirar', fim: 'Entregue', cancelado: 'Cancelado' };

/* ---------- pedidos ao vivo: mesmo aparelho pelo navegador; vários aparelhos pelo banco, quando existir ---------- */
let banco = null;
const fila = new Map(); let subindo = false;
function sobe(cam, dado) { if (!banco) return; fila.set(cam, dado); if (!subindo) escoa(); }
async function escoa() {
  subindo = true; let erros = 0;
  while (fila.size) { const [cam, dado] = fila.entries().next().value;
    try { await (dado ? banco.doc(cam).set(dado) : banco.doc(cam).delete()); if (fila.get(cam) === dado) fila.delete(cam); erros = 0; }
    catch { if (++erros > 6) { avisa('Sem conexão: parte dos dados ficou só neste aparelho.'); break; } await new Promise(k => setTimeout(k, 800 * erros)); } }
  subindo = false;
}
addEventListener('online', () => { if (fila.size && !subindo) escoa(); });
const chavePed = p => pedidos.findIndex(x => x.id === p.id);
function guardaPedido(p) {
  const i = chavePed(p); if (i < 0) pedidos.push(p); else pedidos[i] = p;
  pedidos = pedidos.slice(-5000); gravar('pedidos', pedidos);
  sobe('pedidos/' + p.id, p);
  redesenha();
}
function guardaLoja() { gravar('cfg', cfg); gravar('over', over); if (banco) { banco.doc('loja/cfg').set(cfg).catch(() => {}); banco.doc('loja/cardapio').set({ itens: over }).catch(() => {}); } aplicaCfg(); lista(); festa(); }
/* cada telefone é um cliente; os pedidos dele são achados pelo mesmo telefone */
const chaveCli = t => { const d = String(t || '').replace(/\D/g, ''); return d.length > 11 && d.startsWith('55') ? d.slice(2) : d; };
function guardaCliente(c) { clientes[c.id] = c; gravar('clientes', clientes); sobe('clientes/' + c.id, c); }
function clienteDoPedido(p, x = {}) {
  const id = chaveCli(p.fone); if (!id) return; const a = clientes[id] || { id, desde: p.quando, nota: '', promo: false };
  guardaCliente({ ...a, nome: p.nome, fone: p.fone, ...(p.entrega ? { rua: x.rua || '', numero: x.numero || '', bairro: x.bairro || p.bairro || '', ref: x.ref || '', end: p.end } : {}), ...(x.promo ? { promo: true } : {}) });
}
function historico() { // junta cada cliente com todos os pedidos dele
  const m = new Map(Object.values(clientes).map(c => [c.id, { ...c, peds: [] }]));
  pedidos.forEach(p => { const id = chaveCli(p.fone); if (!id) return; if (!m.has(id)) m.set(id, { id, nome: p.nome, fone: p.fone, end: p.end, desde: p.quando, nota: '', promo: false, peds: [] }); m.get(id).peds.push(p); });
  return [...m.values()].map(c => { const v = c.peds.filter(p => p.st !== 'cancelado'); c.peds.sort((a, b) => b.quando - a.quando); return { ...c, n: v.length, gasto: v.reduce((s, p) => s + p.total, 0), ult: Math.max(0, ...v.map(p => p.quando)) }; });
}
addEventListener('storage', e => {
  if (e.key === 'es-clientes') { clientes = ler('clientes', {}); redesenha(); }
  if (e.key === 'es-pedidos') { const antes = novos(); pedidos = ler('pedidos', []); if (novos() > antes) toca(); redesenha(); }
  if (e.key === 'es-cfg' || e.key === 'es-over') { cfg = { ...PADRAO, ...ler('cfg', {}) }; over = ler('over', {}); aplicaCfg(); lista(); }
});
(async () => {
  try { banco = window.claude?.use ? await window.claude.use('db') : null; } catch { banco = null; }
  if (!banco) return;
  let primeira = true; const noBanco = new Set(ler('sinc', [])); // pedidos que já vieram do banco
  banco.collection('pedidos').onSnapshot(s => {
    const antes = novos(), vindos = s.docs.map(d => ({ ...d.data() })).filter(p => p && p.id && Array.isArray(p.itens));
    const m = new Map(pedidos.map(p => [p.id, p])); vindos.forEach(p => { const k = 'pedidos/' + p.id; if (!fila.has(k)) m.set(p.id, p); else if (!fila.get(k)) m.delete(p.id); });
    if (!s.metadata?.fromCache) { noBanco.forEach(id => { if (!vindos.some(p => p.id === id) && !fila.get('pedidos/' + id)) { m.delete(id); noBanco.delete(id); } }); } // apagado em outro aparelho
    vindos.forEach(p => noBanco.add(p.id)); gravar('sinc', [...noBanco]);
    pedidos = [...m.values()].sort((a, b) => a.quando - b.quando); gravar('pedidos', pedidos);
    if (!primeira && novos() > antes) toca(); primeira = false; redesenha();
  }, () => {});
  banco.collection('clientes').onSnapshot(s => { const v = Object.fromEntries(s.docs.map(d => [d.id, d.data()]).filter(([, c]) => c && c.id)); fila.forEach((c, k) => { if (k.startsWith('clientes/')) { if (c) v[c.id] = c; else delete v[k.slice(9)]; } }); clientes = s.metadata?.fromCache ? { ...clientes, ...v } : v; gravar('clientes', clientes); redesenha(); }, () => {});
  banco.doc('loja/cfg').onSnapshot(s => { if (s.exists) { cfg = { ...PADRAO, ...s.data() }; gravar('cfg', cfg); aplicaCfg(); } }, () => {});
  banco.doc('loja/cardapio').onSnapshot(s => { if (s.exists) { over = { ...(s.data().itens || {}) }; gravar('over', over); lista(); } }, () => {});
})();
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, deIso = s => { const [a, m, d] = String(s).split('-').map(Number); return new Date(a, m - 1, d); };
const maisDias = (n, d = new Date()) => { d = new Date(d); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const SEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const diaTxt = s => { const d = deIso(s); return `${SEM[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; }, horaTxt = h => String(h).replace(':', 'h').replace(/h00$/, 'h'), quandoTxt = p => p.data ? `${diaTxt(p.data)} às ${horaTxt(p.hora)}` : '';
/* feriados nacionais do ano, com a Sexta-feira Santa calculada pela Páscoa */
function feriado(d) { const y = d.getFullYear(), a = y % 19, b = y / 100 | 0, c = y % 100, e = (19 * a + b - (b >> 2) - ((b - ((b + 8) / 25 | 0) + 1) / 3 | 0) + 15) % 30, f = (32 + 2 * (b % 4) + 2 * (c >> 2) - e - c % 4) % 7, g = (a + 11 * e + 22 * f) / 451 | 0, k = e + f - 7 * g + 114, sx = maisDias(-2, new Date(y, (k / 31 | 0) - 1, k % 31 + 1)); return ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'].includes(iso(d).slice(5)) || iso(sx) === iso(d); }
/* devolve o motivo de o dia não aceitar pedido, ou vazio se aceita */
function diaNao(d, ante) { if (d < maisDias(ante)) return `pede ${ante} ${ante === 1 ? 'dia' : 'dias'}`; if (d.getDay() === 0 || feriado(d)) return 'fechado'; return (cfg.fechados || []).includes(iso(d)) ? 'agenda cheia' : horas(d).length ? '' : 'encerrado'; }
const horas = d => { const m = s => { const [h, n] = String(s).split(':').map(Number); return h * 60 + (n || 0); }, r = [], ag = new Date(), min = iso(d) === iso(ag) ? ag.getHours() * 60 + ag.getMinutes() + 60 : 0; for (let t = m(cfg.abre); t <= m(cfg.fecha); t += 30) if (t >= min) r.push(`${String(t / 60 | 0).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`); return r; };
const anteDe = its => Math.max(0, ...its.map(l => { const i = item(l.id); return i ? i.ante ?? Number(cfg.ante?.[i.c] ?? 0) : 0; }));
const hoje = p => (p.data || iso(new Date(p.quando))) === iso(new Date());
const novos = () => pedidos.filter(p => p.st === 'novo').length;

/* ---------- utilidades ---------- */
let tAviso; function avisa(t) { const a = $('#aviso'); (dlg.open ? dlg : document.body).append(a); a.textContent = t; a.classList.add('on'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('on'), 2600); }
let som = false, ctx; function toca() {
  if (!som || !ctx) return;
  [0, .22, .44, 1.1, 1.32, 1.54].forEach((t, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), c = ctx.currentTime + t; o.frequency.value = [784, 988, 1319][i % 3]; o.type = 'triangle'; g.gain.setValueAtTime(.0001, c); g.gain.exponentialRampToValueAtTime(.45, c + .02); g.gain.exponentialRampToValueAtTime(.0001, c + .4); o.connect(g).connect(ctx.destination); o.start(c); o.stop(c + .42); });
}
const fone = t => { const d = String(t || '').replace(/\D/g, ''); if (d.startsWith('00')) return ''; return d.length === 10 || d.length === 11 ? '55' + d : d; };
const zap = (n, txt) => 'https://wa.me/' + fone(n) + '?text=' + encodeURIComponent(txt);
const extra = l => [l.obs ? 'Obs.: ' + l.obs : ''].filter(Boolean);
const tempo = m => { m = Number(m) || 0; return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`; };
const precoDe = l => { const a = l.id && item(l.id); return !a ? l.v : a.u === 'cento' ? a.p / 100 : a.p; };
const nomeDe = l => { const a = item(l.id); return (a.c === 'bolos' ? 'Bolo ' : '') + (a.c === 'bolos' && !/^(Ouro|Sonho|Suflair)/.test(a.n) ? a.n.charAt(0).toLowerCase() + a.n.slice(1) : a.n) + (l.sab?.length ? `: ${l.sab.map(s => s.toLowerCase()).join(', ')}` : ''); };
const fotoDe = l => `<img src="${img(item(l.id).f)}" alt="">`;
const soma = its => Math.round(its.reduce((s, l) => s + val(l), 0) * 100) / 100;

function textoPedido(p) {
  return [`*Pedido nº ${p.num} - ${cfg.nome}*`, `${p.nome} - ${p.fone}`, '', ...p.itens.map(l => `${qtx(l)} ${l.nome}  ${brl(val(l))}${extra(l).map(x => `\n   ${x}`).join('')}`), '',
    `*${p.entrega ? 'Entrega' : 'Retirada'}:* ${quandoTxt(p)}`, p.entrega ? `*Endereço:* ${p.end}` : null, p.entrega ? `Taxa de entrega: ${brl(p.taxa)}` : null, p.desc ? `Desconto (${p.cupom}): -${brl(p.desc)}` : null, `*Total: ${brl(p.total)}*`,
    `*Pagamento:* ${p.pag}${p.troco ? ` (troco para ${brl(p.troco)})` : ''}`, p.obs ? `*Observação:* ${p.obs}` : null].filter(x => x !== null).join('\n');
}
function textoCliente(p) {
  const f = { novo: 'Recebemos o seu pedido e já vamos confirmar.', aceito: `Seu pedido está confirmado para ${quandoTxt(p)}.`, preparo: `Já estamos preparando o seu pedido de ${quandoTxt(p)}.`, saiu: 'Seu pedido saiu para entrega!', pronto: 'Seu pedido está pronto para retirar!', fim: 'Pedido finalizado. Obrigado pela preferência!', cancelado: 'Não conseguimos atender o seu pedido nessa data. Podemos conversar por aqui?' }[p.st];
  return `Olá, ${p.nome.split(' ')[0]}! ${f}\n\n${textoPedido(p)}`;
}

/* ---------- site do cliente ---------- */
const logoOk = l => typeof l === 'string' && /^data:image\/(webp|png|jpeg);base64,[\w+/=]+$/.test(l) && l.length < 200000 ? l : '';
function aplicaCfg() {
  const lg = logoOk(cfg.logo);
  $$('[data-nome]').forEach(e => { e.textContent = cfg.nome; if (lg) { const i = new Image(); i.src = lg; i.alt = ''; i.className = cfg.logoF === 'r' ? 'red' : ''; i.style.setProperty('--t', Math.min(180, Math.max(56, Number(cfg.logoT) || 88)) + 'px'); e.prepend(i); } }); document.title = `${cfg.nome}: pedido online`;
  const m = s => { const [h, n] = String(s).split(':').map(Number); return h * 60 + (n || 0); }, d = new Date(), a = d.getHours() * 60 + d.getMinutes(), i = m(cfg.abre), f = m(cfg.fecha);
  $('#pausa').textContent = cfg.pausa ? 'Voltar a receber' : 'Pausar pedidos'; $('#pausa').setAttribute('aria-pressed', !!cfg.pausa);
  const ok = d.getDay() === 0 || feriado(d) ? false : f > i ? a >= i && a < f : a >= i || a < f, h = s => s.replace(':', 'h').replace(/h00$/, 'h');
  $('#aberto').textContent = ok ? `Aberto agora, até ${h(cfg.fecha)}` : 'Fechado agora, mas você já pode deixar o pedido marcado'; $('#aberto').classList.toggle('nao', !ok || cfg.pausa); if (cfg.pausa) $('#aberto').textContent = 'Pedidos pausados por alguns minutos';
  marcaApp();
  $('#rodape').textContent = `${cfg.cidade}. Retiradas de segunda a sábado, das ${h(cfg.abre)} às ${h(cfg.fecha)}. Fechado aos domingos e feriados.`;
}
/* ---------- instalar como app: o ícone e o nome vêm de "Editar logo" ---------- */
let convite = null, podeApp = false; const noApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const curto = n => { const c = n.replace(/^(lanchonete|confeitaria|padaria)\s+/i, '') || n; return c.length > 14 ? c.slice(0, 14).trim() : c; };
const urlDe = f => new URL(f, document.baseURI).href;
async function icone(l, t, k) { // k = tamanho da logo dentro do ícone; o fundo é a própria logo, desfocada
  const i = new Image(); i.src = l; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = t; const g = c.getContext('2d'), des = (n, cobre) => { const e = (cobre ? Math.max : Math.min)(n / i.naturalWidth, n / i.naturalHeight), a = i.naturalWidth * e, b = i.naturalHeight * e; g.drawImage(i, (t - a) / 2, (t - b) / 2, a, b); };
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, t, t); if (k < 1) { g.filter = `blur(${t / 18}px)`; des(t * 1.2, true); g.filter = 'none'; } g.imageSmoothingQuality = 'high'; des(t * k); return c;
}
const blobDe = c => new Promise(k => c.toBlob(k, 'image/png'));
let marcaFeita = '', filaMarca = Promise.resolve();
const marcaApp = () => filaMarca = filaMarca.then(fazMarca).catch(() => {});
async function fazMarca() {
  if (!podeApp) return; const l = logoOk(cfg.logo), h = [...(cfg.nome + l)].reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0) | 0, 7) >>> 0; if (marcaFeita === String(h)) return; marcaFeita = String(h);
  const c = await caches.open('es-marca'), poe = (f, corpo, tipo) => c.put(urlDe(f), new Response(corpo, { headers: { 'Content-Type': tipo } }));
  await Promise.all((await c.keys()).filter(q => !q.url.endsWith('/loja.json')).map(q => c.delete(q)));
  let src = ['192', '512', 'mascara'];
  if (l) { src = [`a${h}`, `b${h}`, `c${h}`]; for (const [n, t, k] of [[src[0], 192, 1], [src[1], 512, 1], [src[2], 512, .8]]) await poe(`icones/${n}.png`, await blobDe(await icone(l, t, k)), 'image/png'); }
  await poe('app.webmanifest', JSON.stringify({ id: urlDe('./'), name: cfg.nome, short_name: curto(cfg.nome), description: 'Encomendas da loja', lang: 'pt-BR', start_url: urlDe('./'), scope: urlDe('./'), display: 'standalone', background_color: '#ffffff', theme_color: '#ec9433', icons: src.map((n, i) => ({ src: urlDe(`icones/${n}.png`), sizes: i ? '512x512' : '192x192', type: 'image/png', purpose: i === 2 ? 'maskable' : 'any' })) }), 'application/manifest+json');
  await poe('loja.json', JSON.stringify(cfg), 'application/json');
  const liga = (rel, href) => { $(`link[rel="${rel}"]`)?.remove(); const e = document.createElement('link'); e.rel = rel; e.href = href; document.head.append(e); };
  liga('apple-touch-icon', l ? (await icone(l, 180, 1)).toDataURL('image/png') : urlDe('icones/apple.png')); $('meta[name="apple-mobile-web-app-title"]').content = curto(cfg.nome); liga('manifest', urlDe('app.webmanifest') + '?m=' + h);
}
(async () => {
  if (window.claude || !('serviceWorker' in navigator) || !('caches' in window)) return;
  try {
    if (!ler('cfg', null)) { const g = await (await caches.open('es-marca')).match(urlDe('loja.json')); if (g) { cfg = { ...PADRAO, ...await g.json() }; gravar('cfg', cfg); aplicaCfg(); } }
    await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise(k => { navigator.serviceWorker.addEventListener('controllerchange', k, { once: true }); setTimeout(k, 3000); });
    podeApp = true; $$('[data-instala]').forEach(b => b.hidden = noApp); await marcaApp();
  } catch {}
})();
addEventListener('beforeinstallprompt', e => { e.preventDefault(); convite = e; }); addEventListener('appinstalled', () => { convite = null; if (tela === 'app') fecha(); avisa('App instalado'); });
if (noApp) document.documentElement.classList.add('app');
async function instala() {
  await marcaApp(); if (convite) { const c = convite; convite = null; c.prompt(); return; }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), cel = /Android/.test(navigator.userAgent), l = logoOk(cfg.logo);
  const p = ios ? ['Abra este site no Safari.', 'Toque em Compartilhar, o quadrado com a seta para cima.', 'Escolha “Adicionar à Tela de Início” e toque em Adicionar.'] : cel ? ['Abra este site no Chrome.', 'Toque nos três pontinhos, no alto da tela.', 'Escolha “Instalar app” ou “Adicionar à tela inicial”.'] : ['Abra este site no Chrome ou no Edge.', 'Clique no ícone de instalar, no fim da barra de endereço.', 'Confirme em Instalar.'];
  tela = 'app'; abre(`<h2 id="dtit">Instalar o app</h2><div class="cara"><img src="${l || 'icones/192.png'}" alt=""><b>${esc(curto(cfg.nome))}</b></div><ol class="como">${p.map(x => `<li>${x}</li>`).join('')}</ol><p class="peq">Se já estiver instalado, procure o ícone na tela do aparelho.</p><div class="pe"><button class="bt" data-fecha>Entendi</button></div>`, true);
}
let cat = 'salgados', filtro = '', busca = '', quantos = 24;
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const visiveis = () => { const q = norm(busca).split(/\s+/).filter(Boolean); return CARDAPIO.filter(i => (q.length ? q.every(p => norm(`${CATS[i.c]} ${i.n} ${i.d}`).includes(p)) : i.c === cat) && (!filtro || i.t.includes(filtro))); };
const SEP = { cento: 'o cento, mínimo 25', kg: 'o quilo' };
function cartao({ id }) {
  const i = item(id);
  return `<button class="item ${i.off ? 'fora' : ''}" data-item="${id}" ${i.off ? 'disabled' : ''}><span class="doily"><img class="foto" src="${img(i.f)}" alt="" loading="lazy" width="520" height="520"></span>
  <h3>${esc(i.n)}</h3>${i.d ? `<p>${esc(i.d)}</p>` : ''}<span class="pre"><span>${i.off ? 'Esgotado' : `${brl(i.p)}<small>${SEP[i.u] || `${i.un} unidades`}</small>`}</span><span class="add" aria-hidden="true">+</span></span></button>`;
}
function lista() {
  const v = visiveis();
  $('#cats').innerHTML = Object.entries(CATS).map(([k, n]) => `<button role="tab" data-cat="${k}" aria-selected="${!busca && k === cat}">${n}</button>`).join('');
  const base = busca ? CARDAPIO : CARDAPIO.filter(i => i.c === cat), fs = Object.keys(FILT).filter(f => base.some(i => i.t.includes(f)));
  $('#filtros').innerHTML = fs.map(f => `<button data-filtro="${f}" aria-pressed="${f === filtro}">${FILT[f]}</button>`).join('');
  $('#conta').textContent = v.length ? `${v.length} ${v.length === 1 ? 'opção' : 'opções'}` : 'Nada encontrado. Tente outra palavra, como frango ou morango.';
  $('#grade').innerHTML = v.slice(0, quantos).map(cartao).join('');
  $('#mais').hidden = v.length <= quantos; $('#mais').textContent = `Mostrar mais ${Math.min(24, v.length - quantos)}`;
}
function contaSacola() { const n = sacola.length; $('#nsac').textContent = n ? n : ''; if (!balcao) gravar('sacola', sacola); }

/* ---------- janelas ---------- */
const dlg = $('#dlg'); let tela = null;
function abre(html, estreita) { $('#dcorpo').innerHTML = `<button class="fecha" aria-label="Fechar" data-fecha>×</button>` + html; dlg.classList.toggle('est', !!estreita); if (!dlg.open) { dlg.showModal(); dlg.scrollTop = 0; } }
const fecha = () => { tela = null; dlg.close(); };
dlg.addEventListener('click', e => { if (e.target === dlg) fecha(); }); dlg.addEventListener('close', () => { tela = null; document.body.append($('#aviso')); });

/* calculadora da festa: 10 por adulto e 6 por criança, em blocos de 25 por sabor */
let fs = { ad: 20, cr: 10, sab: ['s-coxinha-tradicional', 's-bolinha-de-queijo', 's-esfiha-de-carne', 's-croquete-de-carne', 's-mini-pizza-de-queijo'], bolo: 'b-brigadeiro' };
function planoFesta() {
  const g = fs.ad + fs.cr, blocos = Math.ceil((fs.ad * 10 + fs.cr * 6) / 25), s = fs.sab.filter(id => item(id) && !item(id).off).slice(0, Math.max(blocos, 0)), k = s.length;
  const its = s.map((id, n) => ({ id, q: 25 * (Math.floor(blocos / k) + (n < blocos % k ? 1 : 0)), obs: '', u: 'cento' })).filter(l => l.q);
  if (fs.bolo && g) its.push({ id: fs.bolo, q: Math.max(1, Math.ceil(g / 10 * 2) / 2), obs: '', u: 'kg' });
  its.forEach(l => l.v = precoDe(l)); return { g, total: blocos * 25, its };
}
function festa() {
  const { g, total, its } = planoFesta(), pm = (k, n, x) => `<div class="pess"><span><b>${n}</b><small>${x}</small></span><div class="qt"><button data-fq="${k},-1" aria-label="Tirar ${n.toLowerCase()}">−</button><output>${fs[k]}</output><button data-fq="${k},1" aria-label="Pôr ${n.toLowerCase()}">+</button></div></div>`;
  $('#fcalc').innerHTML = `<div class="fpess">${pm('ad', 'Adultos', '10 salgadinhos cada')}${pm('cr', 'Crianças', '6 salgadinhos cada')}<p class="fnum"><strong>${total}</strong> salgadinhos</p></div>
  <div class="fsab"><h3>Quais sabores?</h3><div class="chips">${CARDAPIO.filter(i => i.c === 'salgados' && !item(i.id).off).map(i => `<button data-fs="${i.id}" aria-pressed="${fs.sab.includes(i.id)}">${esc(i.n)}</button>`).join('')}</div>
  <label for="fbolo"><b>E o bolo?</b></label><select id="fbolo"><option value="">Sem bolo</option>${CARDAPIO.filter(i => i.c === 'bolos' && !item(i.id).off).map(i => `<option value="${i.id}" ${i.id === fs.bolo ? 'selected' : ''}>${esc(i.n)}</option>`).join('')}</select></div>
  <div class="fres"><h3>${g ? `Sua festa para ${g}` : 'Diga quantas pessoas vão'}</h3><ul>${its.map(l => `<li><span><b>${qtx(l)}</b> ${esc(nomeDe(l))}</span><span>${brl(val(l))}</span></li>`).join('')}</ul><p class="ftot"><span>Total</span><strong>${brl(soma(its))}</strong></p><button class="bt" data-festaok ${its.length ? '' : 'disabled'}>Colocar na sacola</button><p class="peq">É uma sugestão: você muda as quantidades na sacola.</p></div>`;
}

let um;
function abreItem(id) { const i = item(id); if (!i || i.off) return; um = { id, q: INI[i.u], obs: '', sab: [], u: i.u }; tela = 'item'; htmlItem(); }
function htmlItem() {
  const i = item(um.id), falta = i.esc && !um.sab.length, d = i.ante ?? Number(cfg.ante?.[i.c] ?? 0);
  abre(`<h2 id="dtit">${esc(nomeDe({ id: um.id }))}</h2><img src="${img(i.f)}" alt="" class="fgr"><p>${esc(i.d)}</p><p><b>${brl(i.p)}</b> ${i.u === 'cento' ? 'o cento' : i.u === 'kg' ? 'o quilo' : `com ${i.un} unidades`}</p><p class="peq">${d ? `Peça com pelo menos ${d} ${d === 1 ? 'dia' : 'dias'} de antecedência.` : 'Dá para pedir para hoje, enquanto a loja estiver aberta.'}</p>
  ${i.esc ? `<fieldset style="margin-top:18px"><legend>${i.max > 1 ? `Escolha até ${i.max} sabores` : 'Escolha o sabor'}</legend><div class="chips claro">${i.esc.map(([n]) => `<button type="button" data-sab="${esc(n)}" aria-pressed="${um.sab.includes(n)}">${esc(n)}</button>`).join('')}</div></fieldset>` : ''}
  <label style="display:block;margin-top:16px"><b>Observação</b><input id="mobs" maxlength="140" placeholder="${i.c === 'bolos' ? 'Ex.: escrever Parabéns, Júlia' : 'Se precisar'}" value="${esc(um.obs)}" style="margin-top:6px"></label>${i.u === 'kg' ? `<p class="peq" style="margin-top:14px">${qtx(um)} servem cerca de ${um.q * 10} pessoas.</p>` : ''}
  <div class="pe"><div class="qt"><button data-uq="-1" aria-label="Diminuir">−</button><output class="ql">${i.u === 'un' ? um.q : qtx(um)}</output><button data-uq="1" aria-label="Aumentar">+</button></div><button class="bt" data-poeum ${falta ? 'disabled' : ''}>${falta ? 'Escolha o sabor' : `Adicionar ${brl(val({ v: precoDe(um), q: um.q }))}`}</button></div>`, true);
}
function junta(l) { l = { id: l.id, sab: [...(l.sab || [])], q: l.q, obs: (l.obs || '').trim(), u: item(l.id).u }; const j = sacola.find(x => x.id === l.id && x.obs === l.obs && String(x.sab || '') === String(l.sab)); if (j) j.q += l.q; else sacola.push(l); }
function poe(l) { junta(l); contaSacola(); fecha(); avisa('Adicionado à sacola'); }

const limpa = () => { sacola = sacola.filter(l => item(l.id) && !item(l.id).off); sacola.forEach(l => l.v = precoDe(l)); contaSacola(); };
function verSacola() {
  tela = 'sacola'; limpa();
  abre(sacola.length ? `<h2 id="dtit">Sua sacola</h2><p class="peq" style="margin-top:8px">${anteDe(sacola) ? `Pelo que você escolheu, o pedido precisa de ${anteDe(sacola)} ${anteDe(sacola) === 1 ? 'dia' : 'dias'} de antecedência.` : 'Este pedido pode sair hoje, enquanto a loja estiver aberta.'}</p><ul class="linhas">${sacola.map((l, n) => `<li>${fotoDe(l)}<span>${esc(nomeDe(l))}${extra(l).map(x => `<small>${esc(x)}</small>`).join('')}</span><b>${brl(val(l))}</b><div class="qt"><button data-sq="${n},-1" aria-label="Diminuir">−</button><output class="ql">${l.u === 'un' ? l.q : qtx(l)}</output><button data-sq="${n},1" aria-label="Aumentar">+</button></div></li>`).join('')}</ul><div class="pe"><button class="bt2" data-fecha>Escolher mais</button><button class="bt" data-fechar>Continuar ${brl(soma(sacola))}</button></div>`
    : `<h2 id="dtit">Sua sacola está vazia</h2><p style="margin:14px 0 22px">Escolha no cardápio ou deixe a calculadora montar a sua festa.</p><button class="bt" data-festa>Calcular minha festa</button>`, true);
}
function fechar() {
  tela = 'fechar'; limpa(); const f = balcao || eu, ent = !!cfg.entrega && f.entrega === true, an = anteDe(sacola), ds = Array.from({ length: 28 }, (_, n) => maisDias(n)).map(d => [d, diaNao(d, an)]), pri = ds.find(x => !x[1]);
  abre(`<h2 id="dtit">Fechar pedido</h2><form id="ffecha" novalidate style="margin-top:18px"><fieldset><legend>Para quando?</legend><div class="dias" tabindex="0">${ds.map(([d, nao]) => `<label class="${nao ? 'nao' : ''}"><input type="radio" name="data" value="${iso(d)}" ${nao ? 'disabled' : ''} ${pri && d === pri[0] ? 'checked' : ''}><span>${SEM[d.getDay()].slice(0, 3)}</span><b>${d.getDate()}/${d.getMonth() + 1}</b><small>${nao || 'livre'}</small></label>`).join('')}</div><label class="lhora">Horário<select name="hora"></select></label><p class="peq">${an ? `Pedido com ${an} ${an === 1 ? 'dia' : 'dias'} de antecedência. ` : ''}Marque a retirada para antes do início da festa.</p></fieldset>
  ${cfg.entrega ? `<fieldset><legend>Como prefere receber?</legend><div class="seg"><label><input type="radio" name="entrega" value="0" ${ent ? '' : 'checked'}><span>Retirar no balcão</span></label><label><input type="radio" name="entrega" value="1" ${ent ? 'checked' : ''}><span>Entrega</span></label></div></fieldset>` : '<input type="hidden" name="entrega" value="0">'}
  <div class="campos"><label class="m">Seu nome<input name="nome" autocomplete="name" value="${esc(f.nome)}"></label><label class="m">WhatsApp com DDD<input name="fone" type="tel" inputmode="tel" autocomplete="tel" value="${esc(f.fone)}"></label>
  <label class="g so">Rua<input name="rua" autocomplete="address-line1" value="${esc(f.rua)}"></label><label class="p so">Número<input name="numero" value="${esc(f.numero)}"></label><label class="m so">Bairro<input name="bairro" list="lbai" value="${esc(f.bairro)}"><datalist id="lbai">${(cfg.bairros || []).map(b => `<option value="${esc(b.n)}">${brl(b.v)}</option>`).join('')}</datalist></label><label class="m so">Referência<input name="ref" value="${esc(f.ref)}"></label>
  <label class="m">Pagamento<select name="pag"><option>Pix</option><option>Cartão de crédito</option><option>Cartão de débito</option><option>Dinheiro</option></select></label><label class="m" id="ltroco" hidden>Troco para quanto?<input name="troco" inputmode="decimal" placeholder="Ex.: 100"></label><label class="m">Cupom de desconto<input name="cupom" maxlength="20" autocapitalize="characters" autocomplete="off" placeholder="Se tiver"></label><label class="m">Observação do pedido<input name="obs" maxlength="200"></label></div><p class="peq" id="mcup" role="status"></p>
  ${balcao ? '' : `<label class="chk"><input type="checkbox" name="promo" ${f.promo ? 'checked' : ''}>Quero receber promoções da loja pelo WhatsApp</label><p class="peq">Seu nome e seu telefone são usados pela loja para preparar e guardar os seus pedidos.</p>`}
  <dl class="tot" id="ftot"></dl><p class="peq" style="margin-top:12px">Demonstração: este pedido é um teste e não será entregue.</p><p class="erro" id="ferro" role="alert"></p><div class="pe"><button type="button" class="bt2" data-sacola>Voltar</button><button class="bt">Enviar pedido</button></div></form>`, true); poeHoras(); totais(); const c1 = $('.dias :checked')?.parentElement; if (c1) c1.parentElement.scrollLeft = c1.offsetLeft - c1.parentElement.offsetLeft - 60;
}
function poeHoras() { const f = $('#ffecha'), d = f.data?.value, s = f.hora, at = s.value; s.innerHTML = d ? horas(deIso(d)).map(h => `<option value="${h}">${horaTxt(h)}</option>`).join('') : '<option value="">Sem horário livre</option>'; if (at && [...s.options].some(o => o.value === at)) s.value = at; }
const taxaDe = b => { const x = (cfg.bairros || []).find(y => norm(y.n) === norm(String(b || '').trim())); return Number(x ? x.v : cfg.taxa) || 0; };
function desconto(cod, s) { // devolve [valor, mensagem]
  cod = String(cod || '').trim().toUpperCase(); if (!cod) return [0, '', '']; const c = (cfg.cupons || []).find(x => x.c === cod);
  if (!c) return [0, 'Cupom não encontrado.', '']; if (s < (c.min || 0)) return [0, `Este cupom vale a partir de ${brl(c.min)} em itens.`, ''];
  const v = Math.min(s, Math.round((c.t === 'p' ? s * c.v / 100 : c.v) * 100) / 100); return [v, `Cupom ${cod} aplicado: ${brl(v)} de desconto.`, cod];
}
function totais() {
  const f = $('#ffecha'), ent = f.entrega.value === '1', s = soma(sacola), t = ent ? taxaDe(f.bairro.value) : 0, [ds, msg, cod] = desconto(f.cupom.value, s);
  $$('.so', f).forEach(e => e.hidden = !ent); $('#ltroco').hidden = f.pag.value !== 'Dinheiro'; $('#mcup').textContent = msg;
  $('#ftot').innerHTML = `<div><dt>Itens</dt><dd>${brl(s)}</dd></div>${ds ? `<div><dt>Desconto</dt><dd>- ${brl(ds)}</dd></div>` : ''}${ent ? `<div><dt>Entrega</dt><dd>${t ? brl(t) : 'grátis'}</dd></div>` : ''}<div class="t"><dt>Total</dt><dd>${brl(s - ds + t)}</dd></div>`; return { ent, s, t, ds, cod, tot: Math.round((s - ds + t) * 100) / 100 };
}
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const proxNum = () => Math.max(100, ...pedidos.map(p => p.num || 0)) + 1;
dlg.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target; if (f.id !== 'ffecha') return; const v = n => (f[n]?.value || '').trim(), { ent, s, t, ds, cod, tot } = totais();
  const troco = Number(v('troco').replace(/[^\d,]/g, '').replace(',', '.')) || 0;
  const falta = cfg.pausa && !balcao ? ['nome', 'A loja pausou os pedidos por alguns minutos. Tente de novo daqui a pouco.'] : !f.data.value || !v('hora') || (diaNao(deIso(f.data.value), anteDe(sacola)) && !balcao) ? ['hora', 'Escolha um dia e um horário livres.'] : ent && !balcao && s < Number(cfg.minimo) ? ['nome', `O pedido mínimo para entrega é ${brl(cfg.minimo)} em itens.`] : v('cupom') && !cod ? ['cupom', 'Confira o cupom ou apague o campo para continuar.'] : !v('nome') ? ['nome', 'Escreva o seu nome.'] : fone(v('fone')).length < 12 ? ['fone', 'Confira o WhatsApp: precisa do DDD e do número completo.'] : ent && !v('rua') ? ['rua', 'Escreva a rua da entrega.'] : ent && !v('numero') ? ['numero', 'Escreva o número da casa.'] : ent && !v('bairro') ? ['bairro', 'Escreva o bairro.'] : v('pag') === 'Dinheiro' && troco && troco < tot ? ['troco', `O troco precisa ser para um valor maior que ${brl(tot)}.`] : null;
  if (falta) { $('#ferro').textContent = falta[1]; f[falta[0]].focus({ preventScroll: true }); $('#ferro').scrollIntoView({ block: 'center' }); return; }
  const q = { nome: v('nome'), fone: v('fone'), entrega: ent, ...(ent ? { rua: v('rua'), numero: v('numero'), bairro: v('bairro'), ref: v('ref') } : {}), ...(f.promo ? { promo: f.promo.checked } : {}) };
  const p = { id: novoId(), num: proxNum(), quando: Date.now(), st: balcao ? 'aceito' : 'novo', data: f.data.value, hora: v('hora'), nome: q.nome, fone: q.fone, entrega: ent, end: ent ? `${q.rua}, ${q.numero}, ${q.bairro}${q.ref ? ` (${q.ref})` : ''}` : '', bairro: q.bairro || '', taxa: t, desc: ds, cupom: cod, total: tot, pag: v('pag'), troco: v('pag') === 'Dinheiro' ? troco : 0, obs: v('obs'), canal: balcao ? 'telefone' : 'site', itens: sacola.map(l => ({ ...l, nome: nomeDe(l) })) };
  clienteDoPedido(p, q);
  if (balcao) { sairBalcao(); guardaPedido(p); fecha(); aba = 'pedidos'; irPara('#painel'); return avisa(`Pedido nº ${p.num} lançado`); }
  eu = { ...eu, ...q, ids: [...(eu.ids || []), p.id].slice(-60) }; gravar('eu', eu); sacola = []; contaSacola(); guardaPedido(p); acompanha(p.id);
});
const irPara = h => { history.replaceState(null, '', h); rota(); };
/* pedido por telefone ou balcão: o atendente usa o próprio cardápio, sem mexer na sacola do cliente */
function entraBalcao(c) { balcao = c ? { nome: c.nome, fone: c.fone, rua: c.rua, numero: c.numero, bairro: c.bairro, ref: c.ref } : {}; sacola = []; contaSacola(); if (dlg.open) fecha(); $('#fbalcao span').textContent = c ? `Pedido por telefone para ${c.nome}` : 'Pedido por telefone ou balcão'; $('#fbalcao').hidden = false; irPara('#inicio'); $('#cardapio').scrollIntoView({ behavior: 'instant' }); }
function sairBalcao() { balcao = null; sacola = ler('sacola', []); contaSacola(); $('#fbalcao').hidden = true; }
let vendo;
function acompanha(id) {
  tela = 'acompanha'; vendo = id; const p = pedidos.find(x => x.id === id); if (!p) return fecha();
  const seq = ['novo', 'aceito', 'preparo', p.entrega ? 'saiu' : 'pronto', 'fim'], at = seq.indexOf(p.st);
  abre(`<h2 id="dtit">${p.st === 'cancelado' ? 'Pedido cancelado' : `Pedido nº ${p.num} enviado`}</h2>${p.st === 'cancelado' ? '<p style="margin:14px 0">A loja não conseguiu atender este pedido. Fale com ela pelo WhatsApp.</p>' : `<ol class="passos">${seq.map((s, n) => `<li class="${n <= at ? 'ok' : ''} ${n === at ? 'ag' : ''}">${n === 4 && !p.entrega ? 'Retirado' : PASSOS[s]}</li>`).join('')}</ol>`}
  ${p.data ? `<p><b>${p.entrega ? 'Entrega' : 'Retirada'}: ${quandoTxt(p)}</b></p>` : ''}<p class="peq">Esta tela muda sozinha quando a loja atualiza o pedido.</p><ul class="linhas">${p.itens.map(l => `<li style="grid-template-columns:1fr auto"><span>${qtx(l)} ${esc(l.nome)}</span><b>${brl(val(l))}</b></li>`).join('')}</ul><dl class="tot">${p.desc ? `<div><dt>Desconto ${esc(p.cupom)}</dt><dd>- ${brl(p.desc)}</dd></div>` : ''}${p.taxa ? `<div><dt>Entrega</dt><dd>${brl(p.taxa)}</dd></div>` : ''}<div class="t"><dt>Total</dt><dd>${brl(p.total)}</dd></div></dl>
  <div class="acoes" style="margin-top:22px"><a class="bt zap" target="_blank" rel="noopener" href="${esc(zap(cfg.zap, textoPedido(p)))}">Enviar também pelo WhatsApp</a><button class="bt2" data-fecha>Voltar ao site</button></div>`, true);
}
function meus() {
  tela = 'meus'; const v = pedidos.filter(p => (eu.ids || []).includes(p.id)).reverse();
  abre(`<h2 id="dtit">Meus pedidos</h2>${v.length ? v.map(p => `<div class="ped"><div style="display:flex;justify-content:space-between;gap:10px"><b>Nº ${p.num}, ${new Date(p.quando).toLocaleDateString('pt-BR')}</b><span>${p.st === 'fim' && !p.entrega ? 'Retirado' : PASSOS[p.st]}</span></div><p class="peq">${p.data ? `Para ${quandoTxt(p)}. ` : ''}${p.itens.map(l => `${qtx(l)} ${esc(l.nome)}`).join('; ')}</p><div class="acoes"><button class="bt" data-denovo="${p.id}">Pedir novamente</button><button class="bt2" data-ver="${p.id}">Acompanhar</button></div></div>`).join('') : '<p style="margin:14px 0 22px">Você ainda não fez pedidos neste aparelho. Eles aparecem aqui, prontos para pedir de novo.</p><button class="bt" data-festa>Calcular minha festa</button>'}`, true);
}

/* ---------- tela da pizzaria ---------- */
let aba = 'pedidos', bcard = '', vistos = new Set();
const ABAS = { pedidos: 'Pedidos', agenda: 'Agenda e produção', clientes: 'Clientes', vendas: 'Vendas', cardapio: 'Preços e esgotados', entrega: 'Cupons e bairros', ajustes: 'Dados da loja', copia: 'Backup' };
function painel() {
  const ab = pedidos.filter(p => !['fim', 'cancelado'].includes(p.st)), h = ab.filter(hoje).length; $('#presumo').textContent = ab.length ? `${ab.length} em aberto, ${brl(ab.reduce((s, p) => s + p.total, 0))}. ${h ? `${h} para hoje.` : 'Nenhum para hoje.'}` : 'Nenhum pedido ainda. Faça um pelo site do cliente e ele aparece aqui na hora.';
  $('#pab').innerHTML = Object.entries(ABAS).map(([k, n]) => `<button role="tab" data-aba="${k}" aria-selected="${k === aba}">${n}</button>`).join('');
  if (aba === 'pedidos') quadro(); else if (aba === 'agenda') agenda(); else if (aba === 'clientes') telaClientes(); else if (aba === 'vendas') telaVendas(); else if (aba === 'entrega') telaEntrega(); else if (aba === 'cardapio') precos(); else if (aba === 'ajustes') ajustes(); else copia();
}
let mins = ler('mins', {}); // pedidos minimizados neste aparelho; os finalizados já começam minimizados
const ehMin = p => mins[p.id] ?? ['fim', 'cancelado'].includes(p.st);
const noQuadro = () => pedidos.filter(p => hoje(p) || !['fim', 'cancelado'].includes(p.st));
function guardaMins() { mins = Object.fromEntries(Object.entries(mins).filter(([id]) => pedidos.some(p => p.id === id))); gravar('mins', mins); quadro(); }
function comanda(p) {
  const cls = `tk ${p.st === 'novo' && !vistos.has(p.id) ? 'novo' : ''}`;
  if (ehMin(p)) return `<article class="${cls} min"><button class="abre" data-min="${p.id}" aria-expanded="false" title="Abrir pedido"><b>Nº ${p.num}</b><span>${esc(p.nome)}${p.data ? `<small>${quandoTxt(p)}</small>` : ''}</span><i aria-hidden="true"></i></button></article>`;
  const prox = p.st === 'novo' ? ['aceito', 'Confirmar pedido'] : p.st === 'aceito' ? ['preparo', 'Começar a preparar'] : p.st === 'preparo' ? [p.entrega ? 'saiu' : 'pronto', p.entrega ? 'Saiu para entrega' : 'Pronto para retirar'] : ['saiu', 'pronto'].includes(p.st) ? ['fim', p.entrega ? 'Marcar entregue' : 'Marcar retirado'] : null;
  return `<article class="${cls}"><button class="abre" data-min="${p.id}" aria-expanded="true" title="Minimizar pedido"><b>Nº ${p.num}</b><span>${esc(p.nome)}</span><i aria-hidden="true"></i></button><div class="para">${p.data ? quandoTxt(p) : ''}</div><div>${esc(p.fone)}</div>
  <ul>${p.itens.map(l => `<li><b>${qtx(l)}</b> ${esc(l.nome)}${extra(l).map(x => `<small>${esc(x)}</small>`).join('')}</li>`).join('')}</ul><div>${p.entrega ? `<b>Entrega:</b> ${esc(p.end)}` : '<b>Retirada no balcão</b>'}</div><div><b>Pagamento:</b> ${esc(p.pag)}${p.troco ? `, troco para ${brl(p.troco)}` : ''}</div>${p.obs ? `<div><b>Obs.:</b> ${esc(p.obs)}</div>` : ''}
  ${p.desc ? `<div><b>Cupom ${esc(p.cupom)}:</b> - ${brl(p.desc)}</div>` : ''}${p.canal === 'telefone' ? '<div>Lançado por telefone</div>' : ''}
  <div class="tt"><span>Total</span><span>${brl(p.total)}</span></div><div class="acoes">${prox ? `<button class="bt" data-st="${p.id},${prox[0]}">${prox[1]}</button>` : ''}<a class="bt zap" target="_blank" rel="noopener" href="${esc(zap(p.fone, textoCliente(p)))}">Avisar no WhatsApp</a><button class="bt2" data-imprime="${p.id}">Imprimir</button><button class="bt2" data-cli="${esc(chaveCli(p.fone))}">Ver cliente</button>${p.st === 'novo' ? `<button class="bt2" data-st="${p.id},cancelado">Recusar</button>` : ''}</div></article>`;
}
function quadro() {
  const v = noQuadro(), c = [['Novos', ['novo'], 'Pedidos novos tocam e piscam aqui.'], ['Confirmados', ['aceito'], 'Confirme um pedido para ele vir para cá.'], ['Em preparo', ['preparo'], 'O que está sendo feito agora.'], ['Prontos', ['saiu', 'pronto'], 'Esperando o cliente ou na entrega.'], ['Finalizados', ['fim', 'cancelado'], 'O que já foi entregue hoje.']];
  const todos = v.length && v.every(ehMin);
  $('#pcorpo').innerHTML = `<div class="acoes linhab"><button class="bt2 mtodos" data-balcao>Lançar pedido por telefone</button>${v.length ? `<button class="bt2 mtodos" data-mtodos="${todos ? 0 : 1}">${todos ? 'Abrir todos' : 'Minimizar todos'}</button>` : ''}</div><div class="cols">${c.map(([n, s, t]) => { const x = v.filter(p => s.includes(p.st)).sort((a, b) => `${a.data}${a.hora}`.localeCompare(`${b.data}${b.hora}`)); return `<div class="col"><h2><span>${n}</span><span>${x.length}</span></h2>${x.map(comanda).join('') || `<p>${t}</p>`}</div>`; }).join('')}</div>`; v.forEach(p => vistos.add(p.id));
}
/* agenda: o que produzir em cada dia, somando todos os pedidos */
let dag = '';
function producao(ps) { // junta salgadinhos por sabor, mesmo quando vêm em bandejinha ou caixa, e bolos por quilo
  const s = {}, k = {}; ps.forEach(p => p.itens.forEach(l => { const i = item(l.id); if (!i) return; if (l.u === 'cento') s[i.n] = (s[i.n] || 0) + l.q; else if (l.u === 'kg') (k[nomeDe({ id: l.id })] ||= []).push({ q: l.q, obs: l.obs, p }); else (l.sab || []).forEach((n, x) => { const o = i.esc.find(e => e[0] === n), m = POR[o?.[1]]?.n || n, t = i.un * l.q; s[m] = (s[m] || 0) + Math.floor(t / l.sab.length) + (x < t % l.sab.length ? 1 : 0); }); }));
  return [Object.entries(s).sort((a, b) => b[1] - a[1]), Object.entries(k)];
}
function agenda() {
  const val2 = p => !['cancelado'].includes(p.st) && p.data, ds = Array.from({ length: 14 }, (_, n) => iso(maisDias(n))); pedidos.filter(p => val2(p) && p.st !== 'fim' && p.data > ds[13]).forEach(p => ds.includes(p.data) || ds.push(p.data)); ds.sort();
  if (!ds.includes(dag)) dag = ds.find(d => pedidos.some(p => val2(p) && p.st !== 'fim' && p.data === d)) || ds[0];
  const ps = pedidos.filter(p => val2(p) && p.data === dag).sort((a, b) => a.hora.localeCompare(b.hora)), [s, k] = producao(ps.filter(p => !['fim', 'pronto', 'saiu'].includes(p.st))), d = deIso(dag), fd = d.getDay() === 0 || feriado(d), ch = (cfg.fechados || []).includes(dag), tot = s.reduce((x, y) => x + y[1], 0);
  const rol = $('.dias.ag')?.scrollLeft || 0;
  $('#pcorpo').innerHTML = `<div class="dias ag">${ds.map(x => { const e = deIso(x), n = pedidos.filter(p => val2(p) && p.data === x).length, f = e.getDay() === 0 || feriado(e); return `<button data-dag="${x}" aria-pressed="${x === dag}" class="${n ? 'tem' : ''}"><span>${SEM[e.getDay()].slice(0, 3)}</span><b>${e.getDate()}/${e.getMonth() + 1}</b><small>${n ? `${n} ${n === 1 ? 'pedido' : 'pedidos'}` : f ? 'fechado' : (cfg.fechados || []).includes(x) ? 'cheia' : 'livre'}</small></button>`; }).join('')}</div>
  <div class="linhab acoes"><h2 class="dagt">${diaTxt(dag)}</h2>${fd ? '' : `<button class="bt2" data-fecharia="${dag}">${ch ? 'Voltar a aceitar pedidos neste dia' : 'Fechar a agenda deste dia'}</button>`}${ps.length ? '<button class="bt2" data-impprod>Imprimir a produção</button>' : ''}</div>
  <div class="duas"><div class="caixa"><h2>O que falta produzir</h2>${s.length || k.length ? `${s.length ? `<p><b>${tot} salgadinhos</b></p><ul class="barras">${s.map(([n, q]) => `<li><span>${esc(n)}</span><b>${q}</b><i style="width:${Math.max(2, q / s[0][1] * 100)}%"></i></li>`).join('')}</ul>` : ''}${k.map(([n, v]) => `<p><b>${esc(n)}</b><br>${v.map(x => `${String(x.q).replace('.', ',')} kg para ${esc(x.p.nome)}${x.obs ? ` (${esc(x.obs)})` : ''}`).join('<br>')}</p>`).join('')}` : `<p>${ps.length ? 'Tudo deste dia já está pronto.' : 'Nenhum pedido para este dia.'}</p>`}</div>
  <div class="caixa"><h2>Retiradas do dia</h2>${ps.length ? `<ul class="reti">${ps.map(p => `<li><b>${horaTxt(p.hora)}</b><span>${esc(p.nome)}<small>Nº ${p.num}, ${PASSOS[p.st].toLowerCase()}</small></span><span>${brl(p.total)}</span></li>`).join('')}</ul>` : '<p>Quando alguém marcar para este dia, a retirada aparece aqui com o horário.</p>'}</div></div>`; $('.dias.ag').scrollLeft = rol;
}
function imprimeProd() { const ps = pedidos.filter(p => p.data === dag && !['cancelado', 'fim', 'pronto', 'saiu'].includes(p.st)), [s, k] = producao(ps); $('#papel').innerHTML = `<h1>Produção</h1><h2>${diaTxt(dag)}</h2><hr>${s.map(([n, q]) => `<p class="i"><span>${esc(n)}</span><span><b>${q}</b></span></p>`).join('')}${k.map(([n, v]) => `<hr><p><b>${esc(n)}</b></p>${v.map(x => `<p class="i"><span>${esc(x.p.nome)}, ${horaTxt(x.p.hora)}${x.obs ? `<br><b>${esc(x.obs)}</b>` : ''}</span><span>${String(x.q).replace('.', ',')} kg</span></p>`).join('')}`).join('')}`; try { print(); } catch { avisa('A impressão não abriu neste navegador.'); } }
/* clientes e histórico */
const UNI = {}; let bcli = '', fcli = 'recentes';
const dias = t => Math.floor((Date.now() - t) / 864e5), dia = t => new Date(t).toLocaleDateString('pt-BR'), faz = t => { if (!t) return 'sem pedidos'; const n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return n < 1 ? 'hoje' : n === 1 ? 'ontem' : `há ${n} dias`; };
const FCLI = { recentes: ['Mais recentes', (a, b) => b.ult - a.ult], fieis: ['Que mais pedem', (a, b) => b.n - a.n || b.gasto - a.gasto], gasto: ['Que mais gastam', (a, b) => b.gasto - a.gasto], sumidos: ['Sumidos há 30 dias', (a, b) => a.ult - b.ult] };
function telaClientes() {
  if (!$('#bcli')) $('#pcorpo').innerHTML = `<div class="linhab acoes"><input id="bcli" type="search" placeholder="Buscar por nome, telefone ou endereço" aria-label="Buscar cliente" value="${esc(bcli)}"><button class="bt2" data-csv="clientes">Baixar planilha</button></div><div class="filtros" id="fcli" style="margin-bottom:14px"></div><div id="lcli"></div>`;
  const q = norm(bcli), qn = bcli.replace(/\D/g, ''), v = historico().filter(c => (!q || norm(`${c.nome} ${c.end || ''}`).includes(q) || (qn && c.id.includes(qn))) && (fcli !== 'sumidos' || (c.ult && dias(c.ult) >= 30))).sort(FCLI[fcli][1]);
  $('#fcli').innerHTML = Object.entries(FCLI).map(([k, n]) => `<button data-fcli="${k}" aria-pressed="${k === fcli}">${n[0]}</button>`).join('');
  $('#lcli').innerHTML = v.length ? `<p class="conta">${v.length} ${v.length === 1 ? 'cliente' : 'clientes'}</p><div class="rol">${v.slice(0, 200).map(c => `<button data-cli="${esc(c.id)}"><span><b>${esc(c.nome)}</b><small>${esc(c.fone)}</small></span><span>${c.n} ${c.n === 1 ? 'pedido' : 'pedidos'}<small>${brl(c.gasto)} no total</small></span><span>${faz(c.ult)}<small>último pedido</small></span></button>`).join('')}</div>` : `<div class="caixa"><h2>${Object.keys(clientes).length || pedidos.length ? 'Nenhum cliente aqui' : 'Nenhum cliente ainda'}</h2><p>${fcli === 'sumidos' && !q ? 'Ninguém está há mais de 30 dias sem pedir.' : q ? 'Tente outro nome ou telefone.' : 'O cliente entra aqui sozinho quando faz o primeiro pedido.'}</p>${pedidos.length ? '' : '<div><button class="bt" data-povoa>Criar histórico de exemplo</button></div>'}</div>`;
}
function ficha(id) {
  const c = historico().find(x => x.id === id); if (!c) return; tela = 'ficha'; vendo = id;
  const m = {}; c.peds.filter(p => p.st !== 'cancelado').forEach(p => p.itens.forEach(l => { UNI[l.nome] = l.u; m[l.nome] = (m[l.nome] || 0) + l.q; })); const fav = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 3), sumido = c.ult && dias(c.ult) >= 30;
  abre(`<h2 id="dtit">${esc(c.nome)}</h2><p style="margin-top:8px">${esc(c.fone)}</p>${c.end ? `<p class="peq">${esc(c.end)}</p>` : ''}<p class="peq">Cliente desde ${dia(c.desde)}. ${c.promo ? 'Aceitou receber promoções.' : 'Não autorizou receber promoções.'}</p>
  <dl class="nums"><div><dt>Pedidos</dt><dd>${c.n}</dd></div><div><dt>Total gasto</dt><dd>${brl(c.gasto)}</dd></div><div><dt>Média por pedido</dt><dd>${brl(c.n ? c.gasto / c.n : 0)}</dd></div></dl>
  ${fav.length ? `<p><b>O que mais pede</b></p><p class="peq">${fav.map(([n, q]) => `${esc(n)} (${qtx({ u: UNI[n], q })})`).join('; ')}</p>` : ''}
  <label style="display:block;margin:16px 0"><b>Anotação da loja</b><textarea id="nota" rows="2" maxlength="300" placeholder="Ex.: gosta de coxinha pequena, alergia a amendoim" style="margin-top:6px">${esc(c.nota)}</textarea></label>
  <div class="acoes"><button class="bt" data-balcao="${esc(c.id)}">Lançar pedido</button>${sumido && c.promo ? `<a class="bt zap" target="_blank" rel="noopener" href="${esc(zap(c.fone, `Olá, ${c.nome.split(' ')[0]}! Aqui é da ${cfg.nome}. Faz um tempinho que você não pede com a gente. Tem festa chegando?`))}">Chamar de volta</a>` : `<a class="bt zap" target="_blank" rel="noopener" href="${esc(zap(c.fone, `Olá, ${c.nome.split(' ')[0]}! Aqui é da ${cfg.nome}.`))}">Abrir WhatsApp</a>`}</div>
  <h3 class="sub">Todos os pedidos</h3>${c.peds.map(linhaPed).join('') || '<p class="peq">Nenhum pedido guardado.</p>'}
  <div class="acoes" style="margin-top:20px"><button class="bt2" data-apcli="${esc(c.id)}">Apagar cadastro e histórico</button></div>`, true);
}
const linhaPed = p => `<details class="hp"><summary><span><b>Nº ${p.num}</b> ${dia(p.quando)}<small>${p.st === 'fim' && !p.entrega ? 'Retirado' : PASSOS[p.st]}</small></span><b>${brl(p.total)}</b></summary><ul>${p.itens.map(l => `<li>${qtx(l)} ${esc(l.nome)}${extra(l).map(x => `<small>${esc(x)}</small>`).join('')}</li>`).join('')}</ul><p class="peq">${p.data ? `Para ${quandoTxt(p)}. ` : ''}${p.entrega ? `Entrega: ${esc(p.end)}` : 'Retirada no balcão'}. Pagamento: ${esc(p.pag)}.${p.desc ? ` Cupom ${esc(p.cupom)}: - ${brl(p.desc)}.` : ''}${p.obs ? ` Obs.: ${esc(p.obs)}` : ''}</p><button class="bt2" data-imprime="${p.id}">Imprimir</button></details>`;

/* vendas */
let per = 'hoje', nven = 40; const PER = [['hoje', 'Hoje'], ['7', '7 dias'], ['30', '30 dias'], ['tudo', 'Tudo']];
const noPeriodo = () => { const ini = per === 'tudo' ? 0 : new Date().setHours(0, 0, 0, 0) - (per === 'hoje' ? 0 : (per - 1) * 864e5); return pedidos.filter(p => p.quando >= ini).sort((a, b) => b.quando - a.quando); };
function telaVendas() {
  const t = noPeriodo(), v = t.filter(p => p.st !== 'cancelado'), tot = v.reduce((s, p) => s + p.total, 0), m = {}, pg = {}; v.forEach(p => { pg[p.pag] = (pg[p.pag] || 0) + p.total; p.itens.forEach(l => { UNI[l.nome] = l.u; m[l.nome] = (m[l.nome] || 0) + val(l); }); });
  const top = Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 8), pags = Object.entries(pg).sort((a, b) => b[1] - a[1]), bar = (l, f) => l.map(([n, x]) => `<li><span>${esc(n)}</span><b>${f(x)}</b><i style="width:${Math.max(2, x / l[0][1] * 100)}%"></i></li>`).join('');
  $('#pcorpo').innerHTML = `<div class="acoes linhab"><div class="filtros">${PER.map(([k, n]) => `<button data-per="${k}" aria-pressed="${k === String(per)}">${n}</button>`).join('')}</div><button class="bt2 mtodos" data-csv="pedidos">Baixar planilha</button></div>
  <dl class="nums"><div><dt>Vendido</dt><dd>${brl(tot)}</dd></div><div><dt>Pedidos</dt><dd>${v.length}</dd></div><div><dt>Média por pedido</dt><dd>${brl(v.length ? tot / v.length : 0)}</dd></div><div><dt>Clientes</dt><dd>${new Set(v.map(p => chaveCli(p.fone))).size}</dd></div></dl>
  ${v.length ? `<div class="duas"><div class="caixa"><h2>O que mais rendeu</h2><ul class="barras">${bar(top, brl)}</ul></div><div class="caixa"><h2>Como pagaram</h2><ul class="barras">${bar(pags, brl)}</ul></div></div>` : ''}
  <div class="caixa larga"><h2>Pedidos do período</h2>${t.length ? t.slice(0, nven).map(p => linhaPed(p).replace('</b> ', `</b> ${esc(p.nome)}, `)).join('') : `<p>Nenhum pedido neste período.</p>${pedidos.length ? '' : '<div><button class="bt" data-povoa>Criar histórico de exemplo</button></div>'}`}${t.length > nven ? '<div><button class="bt2" data-maisven>Mostrar mais</button></div>' : ''}</div>`;
}

/* taxa por bairro e cupons */
function telaEntrega() {
  if ($('#fent')) return; const n2 = v => Number(v || 0).toFixed(2).replace('.', ',');
  const lb = b => `<div class="lin" data-lb><input aria-label="Bairro" placeholder="Nome do bairro" maxlength="40" value="${esc(b.n)}"><input aria-label="Taxa" inputmode="decimal" placeholder="Taxa" value="${b.n ? n2(b.v) : ''}"><button type="button" class="bt2" data-tira>Tirar</button></div>`;
  const lc = c => `<div class="lin c4" data-lc><input aria-label="Código do cupom" placeholder="Código" maxlength="20" value="${esc(c.c)}"><select aria-label="Tipo de desconto"><option value="p" ${c.t === 'p' ? 'selected' : ''}>% de desconto</option><option value="v" ${c.t === 'v' ? 'selected' : ''}>R$ de desconto</option></select><input aria-label="Valor do desconto" inputmode="decimal" placeholder="Desconto" value="${c.c ? String(c.v).replace('.', ',') : ''}"><input aria-label="Valor mínimo em itens" inputmode="decimal" placeholder="Mínimo em itens" value="${c.min ? n2(c.min) : ''}"><button type="button" class="bt2" data-tira>Tirar</button></div>`;
  telaEntrega.lb = lb; telaEntrega.lc = lc;
  $('#pcorpo').innerHTML = `<form id="fent"><div class="caixa"><h2>Taxa por bairro</h2><p class="peq">Bairro que não estiver na lista paga a taxa padrão, de ${brl(cfg.taxa)}. Use 0 para entrega grátis.</p><div id="lbs">${(cfg.bairros || []).map(lb).join('')}</div><div><button type="button" class="bt2" data-novolb>Adicionar bairro</button></div></div>
  <div class="caixa"><h2>Cupons de desconto</h2><p class="peq">O desconto vale sobre os itens, sem a taxa de entrega.</p><div id="lcs">${(cfg.cupons || []).map(lc).join('')}</div><div><button type="button" class="bt2" data-novolc>Adicionar cupom</button></div></div><button class="bt">Salvar bairros e cupons</button></form>`;
}
const num = t => Math.max(0, Number(String(t || '').replace(/\.(?=\d{3})/g, '').replace(',', '.')) || 0);

/* impressão da comanda em papel de 80 mm */
function imprime(id) {
  const p = pedidos.find(x => x.id === id); if (!p) return;
  $('#papel').innerHTML = `<h1>${esc(cfg.nome)}</h1><h2>Pedido nº ${p.num}</h2><p>${new Date(p.quando).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</p><hr><p><b>${esc(p.nome)}</b><br>${esc(p.fone)}</p><p><b>${p.entrega ? 'ENTREGA' : 'RETIRADA'}${p.data ? `<br>${quandoTxt(p)}` : ''}</b>${p.entrega ? `<br>${esc(p.end)}` : ''}</p><hr>${p.itens.map(l => `<p class="i"><span><b>${qtx(l)}</b> ${esc(l.nome)}${extra(l).map(x => `<br><b>${esc(x)}</b>`).join('')}</span><span>${brl(val(l))}</span></p>`).join('')}<hr>${p.desc ? `<p class="i"><span>Desconto ${esc(p.cupom)}</span><span>-${brl(p.desc)}</span></p>` : ''}${p.entrega ? `<p class="i"><span>Entrega</span><span>${brl(p.taxa)}</span></p>` : ''}<p class="i tt"><span>TOTAL</span><span>${brl(p.total)}</span></p><p>${esc(p.pag)}${p.troco ? `, troco para ${brl(p.troco)} (levar ${brl(p.troco - p.total)})` : ''}</p>${p.obs ? `<p><b>Obs.: ${esc(p.obs)}</b></p>` : ''}<hr><p>Não é documento fiscal</p>`;
  try { print(); } catch { avisa('A impressão não abriu neste navegador.'); }
}

/* planilhas: abrem no Excel */
function planilha(q) {
  const cel = x => { x = typeof x === 'number' ? x.toFixed(2).replace('.', ',') : String(x ?? ''); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
  const l = q === 'clientes' ? [['Nome', 'Telefone', 'Endereço', 'Pedidos', 'Total gasto', 'Último pedido', 'Aceita promoções', 'Anotação'], ...historico().map(c => [c.nome, c.fone, c.end, String(c.n), c.gasto, c.ult ? dia(c.ult) : '', c.promo ? 'Sim' : 'Não', c.nota])]
    : [['Número', 'Data', 'Cliente', 'Telefone', 'Itens', 'Para quando', 'Entrega', 'Pagamento', 'Cupom', 'Desconto', 'Taxa', 'Total', 'Situação'], ...noPeriodo().map(p => [String(p.num), new Date(p.quando).toLocaleString('pt-BR'), p.nome, p.fone, p.itens.map(i => `${qtx(i)} ${i.nome}`).join('; '), quandoTxt(p), p.entrega ? p.end : 'Retirada', p.pag, p.cupom || '', p.desc || 0, p.taxa, p.total, PASSOS[p.st]])];
  baixa(`${q}-${new Date().toLocaleDateString('sv')}.csv`, '\ufeff' + l.map(x => x.map(cel).join(';')).join('\r\n'), 'text/csv', 'Planilha baixada');
}

/* histórico inventado, só para apresentar */
function povoa() {
  const N = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gisele', 'Hugo', 'Íris', 'João', 'Karina', 'Lucas'], sg = ['s-coxinha-tradicional', 's-quibe-tradicional', 's-bolinha-de-queijo', 's-esfiha-de-carne', 's-croquete-de-carne', 's-mini-pizza-de-queijo', 's-empada-de-frango', 's-doguinho'], bl = CARDAPIO.filter(i => i.c === 'bolos'), pg = ['Pix', 'Cartão de crédito', 'Cartão de débito', 'Dinheiro'], hs = ['09:00', '10:30', '14:00', '15:30', '17:00'], lote = [];
  const abre1 = (d, s) => { while (d.getDay() === 0 || feriado(d)) d = maisDias(s, d); return d; };
  N.forEach((nome, i) => { const f = `(00) 90000-00${String(i + 1).padStart(2, '0')}`, vezes = [5, 4, 4, 3, 3, 3, 2, 2, 2, 2, 1, 1][i];
    for (let k = 0; k < vezes; k++) { const fut = k === 0 && i < 7, d = fut ? abre1(maisDias([1, 2, 4, 4, 5, 6, 8][i]), 1) : abre1(maisDias(-(k * 24 + i * 5 + 2)), -1), l = [0, 1, 2].slice(0, 1 + (i + k) % 3).map(x => ({ id: sg[(i + k * 2 + x * 3) % sg.length], sab: [], q: [50, 100, 25][x], obs: '', u: 'cento' }));
      if ((i + k) % 2 === 0) l.push({ id: bl[(i * 3 + k) % bl.length].id, sab: [], q: 1.5 + (i + k) % 4 / 2, obs: k ? '' : 'escrever Parabéns', u: 'kg' }); if ((i + k) % 5 === 1) l.push({ id: 'b-bandejinha-tradicional', sab: ['Coxinha'], q: 2, obs: '', u: 'un' });
      l.forEach(x => { x.v = precoDe(x); x.nome = nomeDe(x); }); const q = fut ? Date.now() - 36e5 * (i + 1) : +maisDias(-4, d) + 36e5 * 15; lote.push({ id: novoId() + i + k, quando: q, st: fut ? 'aceito' : 'fim', data: iso(d), hora: hs[(i + k) % 5], nome: `${nome} (exemplo)`, fone: f, entrega: false, end: '', bairro: '', taxa: 0, desc: 0, cupom: '', total: soma(l), pag: pg[(i + k) % 4], troco: 0, obs: '', canal: 'site', itens: l }); } });
  lote.sort((a, b) => a.quando - b.quando); let k = proxNum(); lote.forEach(p => { p.num = k++; clienteDoPedido(p, { promo: /^\(00\) 90000-00(01|06|09)/.test(p.fone) }); sobe('pedidos/' + p.id, p); }); pedidos = [...pedidos, ...lote].sort((a, b) => a.quando - b.quando); gravar('pedidos', pedidos); $('#pcorpo').innerHTML = ''; painel(); avisa(`${N.length} clientes e ${lote.length} pedidos de exemplo criados`);
}
function precos() {
  if (!$('#bcard')) $('#pcorpo').innerHTML = `<input id="bcard" type="search" placeholder="Buscar item para mudar o preço" aria-label="Buscar item" style="max-width:420px;margin-bottom:14px"><p class="peq" style="margin-bottom:10px">O que você muda aqui já vale no site do cliente.</p><div class="tab" id="tab"></div>`;
  const q = norm(bcard), v = CARDAPIO.filter(i => !q || norm(CATS[i.c] + ' ' + i.n).includes(q)).slice(0, 60);
  $('#tab').innerHTML = v.map(x => { const i = item(x.id), c = (k, r) => `<input inputmode="decimal" data-pr="${i.id},${k}" value="${Number(i[k]).toFixed(2).replace('.', ',')}" aria-label="Preço ${r} de ${esc(i.n)}">`; return `<div><span>${esc(i.n)}<small>${CATS[i.c]}</small></span>${c('p', '')}<span class="peq">${SEP[i.u]?.split(',')[0] || `${i.un} unidades`}</span><label><input type="checkbox" data-off="${i.id}" ${i.off ? 'checked' : ''}>Esgotado</label></div>`; }).join('') + (v.length === 60 ? '<p class="peq" style="padding:14px 0">Mostrando 60 itens. Use a busca para achar os outros.</p>' : '');
}
function ajustes() { if ($('#faj')) return; $('#pcorpo').innerHTML = `<form class="caixa" id="faj"><h2>Dados da loja</h2><div class="logo"><span class="plogo"></span><div class="acoes"><label class="bt2" style="cursor:pointer">Escolher logo<input type="file" accept="image/*" class="esc flogo"></label><button type="button" class="bt2" data-semlogo hidden>Tirar logo</button></div></div><p class="peq">Use o nome e a logo da loja somente com a autorização dela.</p><div class="campos"><label class="m">Nome<input name="nome" maxlength="40" value="${esc(cfg.nome)}"></label><label class="m">WhatsApp que recebe os pedidos<input name="zap" type="tel" placeholder="DDD e número" value="${esc(cfg.zap)}"></label><label class="p">Abre às<input name="abre" type="time" value="${esc(cfg.abre)}"></label><label class="p">Fecha às<input name="fecha" type="time" value="${esc(cfg.fecha)}"></label><label class="p">Taxa padrão<input name="taxa" inputmode="decimal" value="${Number(cfg.taxa).toFixed(2).replace('.', ',')}"></label>${Object.entries(CATS).map(([k, n]) => `<label class="m">Antecedência, em dias: ${n.toLowerCase()}<input name="an_${k}" type="number" min="0" max="30" value="${Number(cfg.ante?.[k] ?? 0)}"></label>`).join('')}<label class="m">Pedido mínimo para entrega<input name="minimo" inputmode="decimal" value="${Number(cfg.minimo).toFixed(2).replace('.', ',')}"></label><label class="m">Cidade<input name="cidade" value="${esc(cfg.cidade)}"></label></div><label class="chk"><input type="checkbox" name="entrega" ${cfg.entrega ? 'checked' : ''}>Também faço entrega (sem marcar, o site só oferece retirada)</label><label class="chk"><input type="checkbox" name="autoImp" ${cfg.autoImp ? 'checked' : ''}>Abrir a impressão quando eu começar a preparar um pedido</label><p class="peq">Sem número de WhatsApp, o botão do cliente abre a lista de contatos para escolher para quem enviar.</p><div><button class="bt">Salvar dados</button></div></form>`; prevLogo(); }
function prevLogo() { const l = logoOk(cfg.logo); $$('.plogo').forEach(p => p.innerHTML = l ? `<img src="${l}" alt="Logo atual" class="${cfg.logoF === 'r' ? 'red' : ''}">` : 'Sem logo'); $$('[data-semlogo]').forEach(b => b.hidden = !l); }
function editaLogo() {
  if (location.hash === '#painel') { history.replaceState(null, '', '#inicio'); rota(); }
  tela = 'logo'; abre(`<h2 id="dtit">Editar logo e nome</h2><div class="logo" style="margin:20px 0"><span class="plogo"></span><div class="acoes"><label class="bt" style="cursor:pointer">Escolher logo<input type="file" accept="image/*" class="esc flogo"></label><label class="bt2" style="cursor:pointer">Abrir arquivo da marca<input type="file" accept=".json,application/json" class="esc fmarca"></label><button type="button" class="bt2" data-semlogo hidden>Tirar logo</button></div></div>
  <div class="campos"><label>Nome da loja<input id="enome" maxlength="40" value="${esc(cfg.nome)}"></label></div>
  <fieldset style="margin-top:20px"><legend>Formato da logo</legend><div class="seg"><label><input type="radio" name="lform" value="q" ${cfg.logoF === 'r' ? '' : 'checked'}>Quadrada</label><label><input type="radio" name="lform" value="r" ${cfg.logoF === 'r' ? 'checked' : ''}>Redonda</label></div></fieldset>
  <label for="ltam"><b>Tamanho da logo</b></label><input id="ltam" type="range" min="56" max="180" step="4" value="${Number(cfg.logoT) || 88}">
  <p class="peq">Use o nome e a logo da loja somente com a autorização dela.</p><div class="pe"><button class="bt" data-fecha>Ver como ficou</button></div>`, true); prevLogo();
}
async function trocaLogo(f) { // reduz a imagem para caber no banco e abrir rápido
  const u = URL.createObjectURL(f), i = new Image();
  try { i.src = u; await i.decode(); const k = Math.min(1, 512 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k)); const g = c.getContext('2d'); g.drawImage(i, 0, 0, c.width, c.height); let d = c.toDataURL('image/webp', .85); if (d.length > 190000) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); d = c.toDataURL('image/jpeg', .8); } cfg = { ...cfg, logo: d }; guardaLoja(); prevLogo(); avisa('Logo colocado no site'); }
  catch { avisa('Não consegui abrir essa imagem. Tente uma foto JPG ou PNG.'); } finally { URL.revokeObjectURL(u); }
}
function copia() { if ($('#bkp')) return; $('#pcorpo').innerHTML = `<div class="caixa" id="bkp"><h2>Backup</h2><p>Guarde os clientes, os pedidos, os preços e os dados da loja em um arquivo. Ele abre em qualquer aparelho com este sistema.</p><div class="acoes"><button class="bt" data-exp>Baixar backup</button><label class="bt2" style="cursor:pointer">Abrir backup<input type="file" id="imp" accept=".json,application/json" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0;padding:0"></label></div></div><div class="caixa"><h2>Preparar a apresentação</h2><p>Crie clientes e pedidos inventados para mostrar o histórico cheio, ou apague tudo para começar de novo. Preços e dados da loja continuam.</p><div class="acoes"><button class="bt2" data-povoa>Criar histórico de exemplo</button><button class="bt2" data-zera>Apagar clientes e pedidos</button></div></div>`; }
async function exporta() {
  const t = JSON.stringify({ sistema: 'lanchonete', versao: 2, data: new Date().toISOString(), cfg, over, clientes, pedidos }, null, 1), n = `backup-lanchonete-${new Date().toLocaleDateString('sv')}.json`;
  baixa(n, t, 'application/json', 'Backup baixado');
}
async function baixa(n, t, tipo, ok) {
  try { const d = window.claude?.use && await window.claude.use('downloads'); if (d) { await d.save({ filename: n, data: t }); return avisa(ok); } } catch { return avisa('O arquivo não foi salvo.'); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: tipo })); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); avisa(ok);
}
async function importa(f) {
  try { const d = JSON.parse(await f.text()); if (d.sistema !== 'lanchonete' || !Array.isArray(d.pedidos)) throw 0; cfg = { ...PADRAO, ...d.cfg }; over = d.over || {}; Object.values(d.clientes || {}).forEach(c => c && /^\d{8,15}$/.test(c.id) && guardaCliente(c)); const m = new Map(pedidos.map(p => [p.id, p])); d.pedidos.filter(p => p.id && Array.isArray(p.itens)).forEach(p => { m.set(p.id, p); sobe('pedidos/' + p.id, p); }); pedidos = [...m.values()].sort((a, b) => a.quando - b.quando); gravar('pedidos', pedidos); guardaLoja(); redesenha(); avisa(`Backup aberto: ${d.pedidos.length} pedidos`); } catch { avisa('Esse arquivo não é um backup deste sistema.'); }
}
async function marcaDe(f) { // nome e logo de um arquivo, sem mexer em pedidos, clientes e preços
  try { const c = JSON.parse(await f.text()).cfg; if (!c?.nome || (c.logo && !logoOk(c.logo))) throw 0; cfg = { ...cfg, nome: String(c.nome).slice(0, 40), logo: c.logo || '', logoF: c.logoF === 'r' ? 'r' : 'q', logoT: Number(c.logoT) || 88, ...(c.cidade ? { cidade: String(c.cidade).slice(0, 60) } : {}) }; guardaLoja(); fecha(); avisa('Marca colocada no site'); }
  catch { avisa('Esse arquivo não tem uma marca para abrir.'); }
}
let armado = 0;
function zera(b) { if (Date.now() - armado > 5000) { armado = Date.now(); b.textContent = 'Toque de novo para apagar'; return; } armado = 0; pedidos.forEach(p => sobe('pedidos/' + p.id, null)); Object.keys(clientes).forEach(id => sobe('clientes/' + id, null)); clientes = {}; gravar('clientes', clientes); pedidos = []; eu.ids = []; gravar('eu', eu); gravar('pedidos', pedidos); b.textContent = 'Apagar clientes e pedidos'; redesenha(); avisa('Clientes e pedidos apagados'); }
function exemplo() {
  let d = maisDias(3); while (diaNao(d, 0)) d = maisDias(1, d);
  const l = [{ id: 's-coxinha-tradicional', sab: [], q: 100, obs: '', u: 'cento' }, { id: 's-esfiha-de-carne', sab: [], q: 50, obs: '', u: 'cento' }, { id: 'b-brigadeiro-com-morango', sab: [], q: 2.5, obs: 'escrever Feliz aniversário, Júlia', u: 'kg' }].filter(x => item(x.id)); l.forEach(x => { x.v = precoDe(x); x.nome = nomeDe(x); });
  guardaPedido({ id: novoId(), num: proxNum(), quando: Date.now(), st: 'novo', data: iso(d), hora: '15:00', nome: 'Cliente de exemplo', fone: '(00) 00000-0000', entrega: false, end: '', taxa: 0, total: soma(l), pag: 'Pix', troco: 0, obs: '', itens: l }); toca();
}
function redesenha() {
  const n = novos(); $('#nnovos').hidden = !n; $('#nnovos').textContent = n; if (!$('#painel').hidden && (aba === 'pedidos' || !document.activeElement?.closest('#pcorpo input, #pcorpo select, #pcorpo details'))) painel();
  if (dlg.open && tela === 'acompanha') { const p = pedidos.find(x => x.id === vendo); if (p) acompanha(vendo); }
}
function rota() { const p = location.hash === '#painel'; $('#painel').hidden = !p; $('#site').hidden = p; $$('.demo a').forEach(a => a.classList.toggle('on', (a.dataset.tela === 'painel') === p)); if (p) { if (dlg.open) fecha(); painel(); scrollTo(0, 0); } }

/* ---------- toques ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button,a'); if (!b) return; const d = b.dataset, tem = k => k in d;
  if (tem('tela')) { e.preventDefault(); history.replaceState(null, '', d.tela === 'painel' ? '#painel' : '#inicio'); return rota(); }
  if (tem('rola')) { e.preventDefault(); return $(b.getAttribute('href')).scrollIntoView(); }
  if (b.id === 'pausa') { cfg = { ...cfg, pausa: !cfg.pausa }; guardaLoja(); return avisa(cfg.pausa ? 'O site parou de aceitar pedidos' : 'O site voltou a aceitar pedidos'); }
  if (tem('balcao')) return entraBalcao(d.balcao ? historico().find(c => c.id === d.balcao) : null); if (tem('sairbalcao')) { sairBalcao(); return irPara('#painel'); }
  if (tem('cli')) return ficha(d.cli); if (tem('fcli')) { fcli = d.fcli; return telaClientes(); } if (tem('per')) { per = d.per; nven = 40; return telaVendas(); } if (tem('maisven')) { nven += 60; return telaVendas(); }
  if (tem('imprime')) return imprime(d.imprime); if (tem('csv')) return planilha(d.csv); if (tem('povoa')) return povoa();
  if (tem('novolb')) return void $('#lbs').insertAdjacentHTML('beforeend', telaEntrega.lb({ n: '', v: 0 })); if (tem('novolc')) return void $('#lcs').insertAdjacentHTML('beforeend', telaEntrega.lc({ c: '', t: 'p' })); if (tem('tira')) return b.closest('.lin').remove();
  if (tem('apcli')) { if (b.dataset.ok !== '1') { b.dataset.ok = '1'; b.textContent = 'Toque de novo para apagar tudo deste cliente'; return; } const id = d.apcli; pedidos.filter(p => chaveCli(p.fone) === id).forEach(p => sobe('pedidos/' + p.id, null)); pedidos = pedidos.filter(p => chaveCli(p.fone) !== id); gravar('pedidos', pedidos); delete clientes[id]; gravar('clientes', clientes); sobe('clientes/' + id, null); fecha(); painel(); return avisa('Cadastro apagado'); }
  if (tem('instala')) return instala();
  if (tem('editar')) return editaLogo(); if (tem('fecha')) return fecha(); if (tem('festa')) { if (dlg.open) fecha(); return $('#festa').scrollIntoView(); } if (tem('festaok')) { planoFesta().its.forEach(junta); contaSacola(); return verSacola(); }
  if (tem('fq')) { const [k, n] = d.fq.split(','); fs[k] = Math.min(500, Math.max(0, fs[k] + n * (fs[k] >= 20 + (n < 0 ? 1 : 0) ? 5 : 1))); festa(); return $(`[data-fq="${d.fq}"]`)?.focus({ preventScroll: true }); } if (tem('fs')) { fs.sab = fs.sab.includes(d.fs) ? fs.sab.filter(x => x !== d.fs) : [...fs.sab, d.fs]; const c = $('.fsab .chips').scrollTop; festa(); $('.fsab .chips').scrollTop = c; return $(`[data-fs="${d.fs}"]`)?.focus({ preventScroll: true }); }
  if (tem('dag')) { dag = d.dag; return agenda(); } if (tem('impprod')) return imprimeProd(); if (tem('fecharia')) { const f = cfg.fechados || [], x = d.fecharia; cfg = { ...cfg, fechados: f.includes(x) ? f.filter(y => y !== x) : [...f, x].filter(y => y >= iso(new Date())) }; guardaLoja(); agenda(); return avisa(cfg.fechados.includes(x) ? 'O site não aceita mais pedidos para este dia' : 'O dia voltou a aceitar pedidos'); } if (tem('sacola')) return verSacola(); if (tem('pedidos')) return meus(); if (tem('fechar')) return fechar();
  if (tem('cat')) { cat = d.cat; filtro = ''; busca = $('#busca').value = ''; quantos = 24; lista(); return $('#cardapio').scrollIntoView(); }
  if (tem('filtro')) { filtro = filtro === d.filtro ? '' : d.filtro; quantos = 24; return lista(); }
  if (b.id === 'mais') { quantos += 24; return lista(); } if (tem('item')) return abreItem(d.item);
  if (tem('sab')) { const m = item(um.id).max; um.sab = um.sab.includes(d.sab) ? um.sab.filter(x => x !== d.sab) : m === 1 ? [d.sab] : um.sab.length < m ? [...um.sab, d.sab] : (avisa(`São até ${m} sabores. Tire um para trocar.`), um.sab); const s = dlg.scrollTop; htmlItem(); dlg.scrollTop = s; return $$('[data-sab]').find(x => x.dataset.sab === d.sab)?.focus({ preventScroll: true }); }
  if (tem('uq')) { um.q = Math.min(2000, Math.max(MINQ[um.u], um.q + d.uq * PASSO[um.u])); const s = dlg.scrollTop; htmlItem(); dlg.scrollTop = s; return $(`[data-uq="${d.uq}"]`)?.focus({ preventScroll: true }); }
  if (tem('poeum')) return poe(um);
  if (tem('sq')) { const [n, q] = d.sq.split(',').map(Number); const l = sacola[n]; l.q += q * PASSO[l.u]; if (l.q < MINQ[l.u]) sacola.splice(n, 1); return verSacola(); }
  if (tem('ver')) return acompanha(d.ver);
  if (tem('denovo')) { const p = pedidos.find(x => x.id === d.denovo); p.itens.forEach(l => { if (item(l.id)) junta(l); }); return verSacola(); }
  if (tem('aba')) { aba = d.aba; $('#pcorpo').innerHTML = ''; return painel(); }
  if (tem('min')) { const p = pedidos.find(x => x.id === d.min); if (!p) return; mins[p.id] = !ehMin(p); guardaMins(); return $(`[data-min="${p.id}"]`)?.focus({ preventScroll: true }); }
  if (tem('mtodos')) { noQuadro().forEach(p => mins[p.id] = d.mtodos === '1'); guardaMins(); return $('[data-mtodos]')?.focus({ preventScroll: true }); }
  if (tem('st')) { const [id, st] = d.st.split(','), p = pedidos.find(x => x.id === id); if (p) { guardaPedido({ ...p, st }); if (st === 'preparo' && cfg.autoImp) imprime(id); } return; }
  if (b.id === 'som') { som = !som; if (som) { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume(); toca(); } b.setAttribute('aria-pressed', som); b.textContent = som ? 'Som ligado' : 'Ligar o som'; return; }
  if (b.id === 'exemplo') return exemplo(); if (tem('semlogo')) { cfg = { ...cfg, logo: '' }; guardaLoja(); prevLogo(); return avisa('Logo retirado'); } if (tem('exp')) return exporta(); if (tem('zera')) return zera(b);
});
document.addEventListener('input', e => {
  const t = e.target; if (t.id === 'busca') { busca = t.value; quantos = 24; filtro = ''; lista(); } else if (t.id === 'mobs') um.obs = t.value; else if (t.id === 'bcli') { bcli = t.value; telaClientes(); } else if (t.form?.id === 'ffecha' && ['bairro', 'cupom'].includes(t.name)) totais(); else if (balcao && t.name === 'fone') { const c = clientes[chaveCli(t.value)], f = t.form; if (c && !f.nome.value) { ['nome', 'rua', 'numero', 'bairro', 'ref'].forEach(k => { if (c[k]) f[k].value = c[k]; }); totais(); avisa(`Cliente encontrado: ${c.nome}`); } } else if (t.id === 'bcard') { bcard = t.value; precos(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'nota') { const c = historico().find(x => x.id === vendo); if (c) { const { peds, n, gasto, ult, ...so } = c; guardaCliente({ ...so, nota: t.value.trim() }); avisa('Anotação salva'); } }
  else if (t.id === 'fbolo') { fs.bolo = t.value; festa(); $('#fbolo').focus({ preventScroll: true }); }
  else if (t.name === 'lform') { cfg = { ...cfg, logoF: t.value }; guardaLoja(); prevLogo(); } else if (t.id === 'ltam') { cfg = { ...cfg, logoT: +t.value }; guardaLoja(); } else if (t.id === 'enome') { cfg = { ...cfg, nome: t.value.trim() || PADRAO.nome }; guardaLoja(); }
  else if (t.form?.id === 'ffecha') { if (t.name === 'data') poeHoras(); totais(); }
  else if (t.dataset.pr) { const [id, k] = t.dataset.pr.split(','), v = Number(t.value.replace(/\./g, '').replace(',', '.')); if (v > 0) { over[id] = { ...over[id], [k]: v }; guardaLoja(); avisa('Preço atualizado no site'); } else { t.value = Number(item(id)[k]).toFixed(2).replace('.', ','); avisa('Digite um preço, como 45,90.'); } }
  else if (t.dataset.off) { over[t.dataset.off] = { ...over[t.dataset.off], off: t.checked }; guardaLoja(); avisa(t.checked ? 'Marcado como esgotado' : 'Voltou para o cardápio'); } else if (t.classList.contains('flogo') && t.files[0]) { trocaLogo(t.files[0]); t.value = ''; } else if (t.id === 'imp' && t.files[0]) { importa(t.files[0]); t.value = ''; } else if (t.classList.contains('fmarca') && t.files[0]) { marcaDe(t.files[0]); t.value = ''; }
});
document.addEventListener('submit', e => {
  if (e.target.id === 'fent') { e.preventDefault(); cfg = { ...cfg, bairros: $$('[data-lb]').map(l => { const i = $$('input', l); return { n: i[0].value.trim(), v: num(i[1].value) }; }).filter(b => b.n), cupons: $$('[data-lc]').map(l => { const i = $$('input', l), t = $('select', l).value, v = num(i[1].value); return { c: i[0].value.trim().toUpperCase(), t, v: t === 'p' ? Math.min(100, v) : v, min: num(i[2].value) }; }).filter(c => c.c && c.v) }; guardaLoja(); return avisa('Bairros e cupons salvos'); }
  if (e.target.id !== 'faj') return; e.preventDefault(); const f = e.target, tx = Number(f.taxa.value.replace(',', '.')); cfg = { ...cfg, nome: f.nome.value.trim() || PADRAO.nome, zap: f.zap.value.trim(), abre: f.abre.value || PADRAO.abre, fecha: f.fecha.value || PADRAO.fecha, taxa: tx >= 0 ? tx : 0, entrega: f.entrega.checked, ante: Object.fromEntries(Object.keys(CATS).map(k => [k, Math.max(0, Math.min(30, +f['an_' + k].value || 0))])), minimo: num(f.minimo.value), autoImp: f.autoImp.checked, cidade: f.cidade.value.trim()}; guardaLoja(); avisa('Dados salvos'); });
addEventListener('hashchange', rota);

aplicaCfg(); festa(); lista(); contaSacola(); rota(); redesenha();
