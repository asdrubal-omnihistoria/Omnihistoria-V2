// js/blog.js — tarjeta, lector y limpieza de formato del Bloc de OMNIH.
// Lo usan index.html (para mostrar) y administrador.html (para escribir y previsualizar).
// Campos de cada artículo en Firestore (colección "articulos"):
//   categoria, fecha (AAAA-MM-DD), titulo, extracto (nota resumen), cuerpo (texto con formato), imagen (foto reducida)

const ETIQUETAS_OK = { P:1, BR:1, B:1, STRONG:1, I:1, EM:1, U:1, H2:1, H3:1, UL:1, OL:1, LI:1, SPAN:1, BLOCKQUOTE:1 };
const DESCARTAR = new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','HEAD','TITLE','META','LINK','TEMPLATE','NOSCRIPT','SVG','MATH','FORM','INPUT','BUTTON','TEXTAREA','SELECT']);
const TAM = ['x-small','small','medium','large','x-large','xx-large','xxx-large'];
const COLOR_OK = /^(#[0-9a-f]{3,8}|[a-z]+|rgba?\(\s*\d{1,3}\s*(,\s*\d{1,3}\s*){2}(,\s*[\d.]+\s*)?\))$/i;

function tamanoOk(v) {
  if (TAM.includes(v)) return true;
  const m = /^(\d+(?:\.\d+)?)(px|rem|em|%)$/.exec(v);
  if (!m) return false;
  const n = parseFloat(m[1]);
  if (m[2] === 'px') return n >= 8 && n <= 96;
  if (m[2] === '%') return n >= 50 && n <= 400;
  return n >= 0.5 && n <= 6;
}

function estiloSeguro(el) {
  const s = el.style || {};
  const out = [];
  let color = ((s.color) || el.getAttribute('color') || '').trim();
  if (color && COLOR_OK.test(color)) out.push('color:' + color);
  let tam = ((s.fontSize) || '').trim();
  if (!tam && el.nodeName === 'FONT') {
    const n = parseInt(el.getAttribute('size'), 10);
    if (n >= 1 && n <= 7) tam = TAM[n - 1];
  }
  if (tam && tamanoOk(tam)) out.push('font-size:' + tam);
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
    const st = estiloSeguro(n);
    if (st) e.setAttribute('style', st);
    copiar(n, e, doc);
    destino.appendChild(e);
  });
}

// Deja solo formato inofensivo: títulos, negrita, cursiva, subrayado, listas, color, tamaño y alineación.
export function limpiarHTML(html) {
  const d = new DOMParser().parseFromString('<body>' + String(html || ''), 'text/html');
  const cont = d.createElement('div');
  copiar(d.body, cont, d);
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
    .bl-titulo { font-size:1.25rem; font-weight:800; line-height:1.25; color:var(--text-dark,#0f172a); margin:0 0 .3rem; }
    .bl-fecha { font-size:.74rem; color:var(--text-muted,#64748b); margin-bottom:.9rem; }
    .bl-foto { display:block; width:100%; height:auto; border:1px solid var(--border-color,#e2e8f0); border-radius:12px; padding:4px; background:#fff; box-shadow:0 4px 12px rgba(0,0,0,.08); margin:0 0 .9rem; }
    .bl-nota { border-left:3px solid var(--accent-gold,#c5a059); padding:.2rem 0 .2rem .7rem; margin:0 0 1rem; font-style:italic; font-size:.88rem; line-height:1.5; color:var(--text-muted,#64748b); }
    .bl-cuerpo { font-size:.92rem; line-height:1.65; color:var(--text-dark,#0f172a); overflow-wrap:anywhere; }
    .bl-cuerpo p { margin:0 0 .8rem; }
    .bl-cuerpo h2 { font-size:1.12rem; font-weight:800; margin:1.1rem 0 .4rem; }
    .bl-cuerpo h3 { font-size:.98rem; font-weight:800; margin:1rem 0 .35rem; }
    .bl-cuerpo ul, .bl-cuerpo ol { margin:0 0 .8rem 1.3rem; }
    .bl-cuerpo blockquote { border-left:3px solid var(--border-color,#e2e8f0); margin:0 0 .8rem; padding:.1rem 0 .1rem .8rem; color:var(--text-muted,#64748b); }
    .bl-mini { display:block; width:100%; height:130px; object-fit:cover; border-radius:8px; margin:6px 0; border:1px solid var(--border-color,#e2e8f0); }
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
  cont.appendChild(c);
}
