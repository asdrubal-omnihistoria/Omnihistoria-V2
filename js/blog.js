// js/blog.js — tarjeta, lector y limpieza de formato del Bloc de OMNIH.
// Lo usan index.html (para mostrar) y administrador.html (para escribir y previsualizar).
// Campos de cada artículo en Firestore (colección "articulos"):
//   categoria, fecha (AAAA-MM-DD), titulo, extracto (nota resumen), cuerpo (texto con formato), imagen (foto reducida)

const ETIQUETAS_OK = { P:1, BR:1, B:1, STRONG:1, I:1, EM:1, U:1, H2:1, H3:1, UL:1, OL:1, LI:1, SPAN:1, BLOCKQUOTE:1, A:1 };
const DESCARTAR = new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','HEAD','TITLE','META','LINK','TEMPLATE','NOSCRIPT','SVG','MATH','FORM','INPUT','BUTTON','TEXTAREA','SELECT']);
const TAM = ['x-small','small','medium','large','x-large','xx-large','xxx-large'];
const COLOR_OK = /^(#[0-9a-f]{3,8}|[a-z]+|rgba?\(\s*\d{1,3}\s*(,\s*\d{1,3}\s*){2}(,\s*[\d.]+\s*)?\))$/i;

// Los tamaños pegados desde otros programas se acotan: nunca más pequeños que 0.85em ni más grandes que 1.5em del texto
const TAM_EM = { 'x-small': 0.85, 'small': 0.9, 'medium': 1, 'large': 1.15, 'x-large': 1.3, 'xx-large': 1.45, 'xxx-large': 1.5 };
function tamanoAcotado(v) {
  v = String(v || '').trim().toLowerCase();
  if (TAM_EM[v]) return TAM_EM[v] + 'em';
  const m = /^(\d+(?:\.\d+)?)(px|rem|em|%)$/.exec(v);
  if (!m) return '';
  const n = parseFloat(m[1]);
  let em = m[2] === 'px' ? n / 16 : m[2] === '%' ? n / 100 : n;
  em = Math.min(1.5, Math.max(0.85, em));
  return (Math.round(em * 100) / 100) + 'em';
}

// Colores casi blancos se descartan: sobre el fondo claro del lector no se leerían
function colorLegible(c) {
  c = c.trim().toLowerCase();
  if (c === 'white' || c === 'transparent') return false;
  let r, g, b, m;
  if ((m = /^#([0-9a-f]{3})$/.exec(c))) { r = parseInt(m[1][0] + m[1][0], 16); g = parseInt(m[1][1] + m[1][1], 16); b = parseInt(m[1][2] + m[1][2], 16); }
  else if ((m = /^#([0-9a-f]{6})/.exec(c))) { r = parseInt(m[1].slice(0, 2), 16); g = parseInt(m[1].slice(2, 4), 16); b = parseInt(m[1].slice(4, 6), 16); }
  else if ((m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(c))) { r = +m[1]; g = +m[2]; b = +m[3]; }
  else return true;
  return (0.299 * r + 0.587 * g + 0.114 * b) < 215;
}

function estiloSeguro(el) {
  const s = el.style || {};
  const out = [];
  let color = ((s.color) || el.getAttribute('color') || '').trim();
  if (color && COLOR_OK.test(color) && colorLegible(color)) out.push('color:' + color);
  let tam = ((s.fontSize) || '').trim();
  if (!tam && el.nodeName === 'FONT') {
    const n = parseInt(el.getAttribute('size'), 10);
    if (n >= 1 && n <= 7) tam = TAM[n - 1];
  }
  tam = tamanoAcotado(tam);
  if (tam) out.push('font-size:' + tam);
  const al = ((s.textAlign) || '').trim();
  if (['left','center','right','justify'].includes(al)) out.push('text-align:' + al);
  return out.join(';');
}

function copiar(origen, destino, doc) {
  origen.childNodes.forEach(n => {
    if (n.nodeType === 3) { destino.appendChild(doc.createTextNode(n.nodeValue)); return; }
    if (n.nodeType !== 1) return;
    let tag = n.nodeName.toUpperCase();
    if (DESCARTAR.has(tag)) return;
    if (tag === 'DIV') tag = 'P';
    if (tag === 'FONT') tag = 'SPAN';
    if (tag === 'H1') tag = 'H2';
    if (tag === 'H4' || tag === 'H5' || tag === 'H6') tag = 'H3';
    if (!ETIQUETAS_OK[tag]) { copiar(n, destino, doc); return; }
    const e = doc.createElement(tag);
    if (tag === 'A') {
      const href = (n.getAttribute('href') || '').trim();
      if (!/^(https:\/\/|mailto:)/i.test(href)) { copiar(n, destino, doc); return; }
      e.setAttribute('href', href);
      e.setAttribute('target', '_blank');
      e.setAttribute('rel', 'noopener noreferrer');
    }
    const st = estiloSeguro(n);
    if (st) e.setAttribute('style', st);
    copiar(n, e, doc);
    destino.appendChild(e);
  });
}

const VINETA = /^[\s\u00a0]*(?:[·•▪◦‣∙●○*–—-]|\.(?=[\s\u00a0]{2,}))[\s\u00a0]+/;

// Quita el símbolo de viñeta que quedó como texto al pegar (por ejemplo "·" o "."), sin tocar el formato
function quitarVineta(el) {
  const w = el.ownerDocument.createTreeWalker(el, 4);
  let t;
  while ((t = w.nextNode())) {
    if (!t.nodeValue.trim()) continue;
    t.nodeValue = t.nodeValue.replace(VINETA, '');
    return;
  }
}

// Párrafos seguidos que empiezan con un símbolo de viñeta se convierten en una lista de verdad
function ordenarViñetas(cont, doc) {
  const hijos = Array.from(cont.children);
  let ul = null;
  hijos.forEach(h => {
    const esVineta = h.nodeName === 'P' && VINETA.test(h.textContent || '');
    if (esVineta) {
      if (!ul) { ul = doc.createElement('ul'); cont.insertBefore(ul, h); }
      const li = doc.createElement('li');
      while (h.firstChild) li.appendChild(h.firstChild);
      quitarVineta(li);
      ul.appendChild(li);
      h.remove();
    } else {
      ul = null;
      if (h.nodeName === 'UL' || h.nodeName === 'OL') h.querySelectorAll('li').forEach(li => { if (VINETA.test(li.textContent || '')) quitarVineta(li); });
    }
  });
}

// Las direcciones https escritas como texto se vuelven enlaces tocables
function enlazarDirecciones(cont, doc) {
  const w = doc.createTreeWalker(cont, 4);
  const nodos = [];
  let t;
  while ((t = w.nextNode())) { if (!t.parentNode.closest('a') && /https:\/\/\S+/.test(t.nodeValue)) nodos.push(t); }
  nodos.forEach(n => {
    const partes = n.nodeValue.split(/(https:\/\/[^\s<>"]+)/);
    const frag = doc.createDocumentFragment();
    partes.forEach((p, i) => {
      if (i % 2 === 1) {
        const fin = /[.,;:)\]]+$/.exec(p);
        const url = fin ? p.slice(0, fin.index) : p;
        const a = doc.createElement('a');
        a.setAttribute('href', url); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer');
        a.textContent = url;
        frag.appendChild(a);
        if (fin) frag.appendChild(doc.createTextNode(fin[0]));
      } else if (p) frag.appendChild(doc.createTextNode(p));
    });
    n.parentNode.replaceChild(frag, n);
  });
}

// Deja solo formato inofensivo: títulos, negrita, cursiva, subrayado, listas, enlaces seguros, color, tamaño acotado y alineación.
export function limpiarHTML(html) {
  const d = new DOMParser().parseFromString('<body>' + String(html || ''), 'text/html');
  const cont = d.createElement('div');
  copiar(d.body, cont, d);
  ordenarViñetas(cont, d);
  enlazarDirecciones(cont, d);
  return cont.innerHTML;
}

export function fechaLegible(f) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f || '');
  if (!m) return f || '';
  return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
}

function imagenOk(src) {
  return typeof src === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(src);
}

function inyectarEstilo() {
  if (document.getElementById('blogcss')) return;
  const st = document.createElement('style');
  st.id = 'blogcss';
  st.textContent = `
    .modal-reader { padding-top: 56px !important; }
    .bl-hebra { height:4px; border-radius:4px; margin:0 0 1.1rem; background:linear-gradient(90deg,#b03a8a 0%,#704fa0 28%,#3b7cb3 55%,#4aa47a 80%,#eab308 100%); }
    .bl-titulo { font-family:Georgia,'Iowan Old Style','Palatino Linotype',serif; font-size:1.7rem; font-weight:700; line-height:1.18; letter-spacing:-.01em; color:var(--text-dark,#0f172a); margin:0 0 .45rem; overflow-wrap:anywhere; }
    .bl-fecha { font-size:.82rem; color:var(--text-muted,#64748b); margin:0 0 1.1rem; }
    .bl-foto { display:block; width:100%; height:auto; border:1px solid var(--border-color,#e2e8f0); border-radius:12px; padding:5px; background:#fff; box-shadow:0 6px 18px rgba(15,23,42,.10); margin:0 0 1.2rem; }
    .bl-nota { background:rgba(197,160,89,.10); border-left:4px solid var(--accent-gold,#c5a059); border-radius:0 10px 10px 0; padding:.8rem 1rem; margin:0 0 1.4rem; font-family:Georgia,'Iowan Old Style','Palatino Linotype',serif; font-style:italic; font-size:1.02rem; line-height:1.55; color:#5b4a1f; }
    .bl-cuerpo { font-family:Georgia,'Iowan Old Style','Palatino Linotype',serif; font-size:1.06rem; line-height:1.75; color:var(--text-dark,#0f172a); overflow-wrap:anywhere; }
    .bl-cuerpo p { margin:0 0 1rem; }
    .bl-cuerpo .bl-inicial::first-letter { float:left; font-size:3.3em; line-height:.82; font-weight:700; padding:.05em .1em 0 0; color:var(--accent-gold,#c5a059); }
    .bl-cuerpo h2 { font-size:1.3rem; font-weight:700; line-height:1.25; margin:1.6rem 0 .6rem; padding-bottom:.35rem; border-bottom:2px solid var(--accent-gold,#c5a059); }
    .bl-cuerpo h3 { font-size:1.1rem; font-weight:700; line-height:1.3; margin:1.3rem 0 .4rem; }
    .bl-cuerpo ul, .bl-cuerpo ol { margin:0 0 1rem 1.2rem; padding:0; }
    .bl-cuerpo li { margin:0 0 .4rem; padding-left:.2rem; }
    .bl-cuerpo li::marker { color:var(--accent-gold,#c5a059); }
    .bl-cuerpo a { color:var(--accent-blue,#0284c7); text-decoration:underline; text-underline-offset:3px; word-break:break-all; }
    .bl-cuerpo blockquote { border-left:3px solid var(--accent-gold,#c5a059); margin:0 0 1rem; padding:.1rem 0 .1rem .9rem; font-style:italic; color:var(--text-muted,#64748b); }
    .bl-mini { display:block; width:100%; height:150px; object-fit:cover; border-radius:8px; margin:8px 0; border:1px solid var(--border-color,#e2e8f0); }
  `;
  document.head.appendChild(st);
}

export function crearTarjeta(art, alAbrir) {
  inyectarEstilo();
  const card = document.createElement('div');
  card.className = 'blog-card';
  card.tabIndex = 0;
  card.setAttribute('role', 'button');

  const meta = document.createElement('div');
  meta.className = 'blog-meta-row';
  const cat = document.createElement('span');
  cat.className = 'blog-badge-cat';
  cat.textContent = art.categoria || 'Artículo';
  const fe = document.createElement('span');
  fe.textContent = fechaLegible(art.fecha);
  meta.append(cat, fe);
  card.appendChild(meta);

  if (imagenOk(art.imagen)) {
    const im = document.createElement('img');
    im.className = 'bl-mini';
    im.alt = '';
    im.src = art.imagen;
    card.appendChild(im);
  }

  const h = document.createElement('h3');
  h.className = 'blog-card-h3';
  h.textContent = art.titulo || '(sin título)';
  card.appendChild(h);

  if (art.extracto) {
    const p = document.createElement('p');
    p.className = 'blog-card-p';
    p.textContent = art.extracto;
    card.appendChild(p);
  }

  if (typeof alAbrir === 'function') {
    card.addEventListener('click', alAbrir);
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alAbrir(); } });
  }
  return card;
}

// Orden del artículo: título, fecha, foto, nota resumen y contenido.
export function pintarLector(art, cont) {
  inyectarEstilo();
  cont.textContent = '';

  const hebra = document.createElement('div');
  hebra.className = 'bl-hebra';
  hebra.setAttribute('aria-hidden', 'true');
  cont.appendChild(hebra);

  const h = document.createElement('h1');
  h.className = 'bl-titulo';
  h.textContent = art.titulo || '(sin título)';
  const f = document.createElement('div');
  f.className = 'bl-fecha';
  f.textContent = fechaLegible(art.fecha);
  cont.append(h, f);

  if (imagenOk(art.imagen)) {
    const im = document.createElement('img');
    im.className = 'bl-foto';
    im.alt = art.titulo || '';
    im.src = art.imagen;
    cont.appendChild(im);
  }
  if (art.extracto) {
    const n = document.createElement('div');
    n.className = 'bl-nota';
    n.textContent = art.extracto;
    cont.appendChild(n);
  }
  const c = document.createElement('div');
  c.className = 'bl-cuerpo';
  c.innerHTML = limpiarHTML(art.cuerpo);   // ya filtrado: solo formato permitido
  const primero = c.firstElementChild;
  if (primero && primero.nodeName === 'P' && (primero.textContent || '').trim().length >= 100) primero.classList.add('bl-inicial');
  cont.appendChild(c);
}
