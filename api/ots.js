// api/ots.js — completa un sello .ots y comprueba el bloque de Bitcoin. Sin dependencias.
import crypto from 'node:crypto';

const MAGIC = Buffer.from('004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e8929401', 'hex');
const PENDING = '83dfe30d2ef90c8e', BITCOIN = '0588960d73d71901';
const CALENDARS = /^https:\/\/[a-z0-9.-]+\.(opentimestamps\.org|eternitywall\.com|catallaxy\.com)$/;
const EXPLORER = 'https://blockstream.info/api';

function reader(b) {
  let i = 0;
  const take = (n) => { if (i + n > b.length) throw new Error('.ots incompleto'); return b.subarray(i, i += n); };
  const uint = () => { let v = 0, s = 1, x; do { x = take(1)[0]; v += (x & 127) * s; s *= 128; } while (x & 128); return v; };
  return { take, uint, bytes: () => take(uint()) };
}
function writeUint(v) { const o = []; do { let x = v % 128; v = Math.floor(v / 128); o.push(v ? x | 128 : x); } while (v); return Buffer.from(o); }
const writeBytes = (b) => Buffer.concat([writeUint(b.length), b]);

function apply(tag, msg, arg) {
  const hash = (a) => crypto.createHash(a).update(msg).digest();
  if (tag === 0xf0) return Buffer.concat([msg, arg]);
  if (tag === 0xf1) return Buffer.concat([arg, msg]);
  if (tag === 0x08) return hash('sha256');
  if (tag === 0x02) return hash('sha1');
  if (tag === 0x03) return hash('ripemd160');
  throw new Error('operación .ots no soportada: ' + tag);
}
function parse(r, msg, depth = 0) {
  if (depth > 200) throw new Error('.ots demasiado profundo');
  const items = [];
  const one = (tag) => {
    if (tag === 0) return items.push({ msg, att: r.take(8).toString('hex'), data: r.bytes() });
    const arg = tag === 0xf0 || tag === 0xf1 ? r.bytes() : null;
    items.push({ tag, arg, child: parse(r, apply(tag, msg, arg), depth + 1) });
  };
  let tag = r.take(1)[0];
  while (tag === 0xff) { one(r.take(1)[0]); tag = r.take(1)[0]; }
  one(tag);
  return items;
}
function write(items) {
  return Buffer.concat(items.map((it, n) => Buffer.concat([
    Buffer.from(n < items.length - 1 ? [0xff] : []),
    it.att ? Buffer.concat([Buffer.from([0]), Buffer.from(it.att, 'hex'), writeBytes(it.data)])
      : Buffer.concat([Buffer.from([it.tag]), it.arg ? writeBytes(it.arg) : Buffer.alloc(0), write(it.child)])
  ])));
}
function walk(items, fn) { for (const it of [...items]) it.att ? fn(it, items) : walk(it.child, fn); }
const get = (url) => fetch(url, { headers: { Accept: 'application/vnd.opentimestamps.v1' }, signal: AbortSignal.timeout(6000) });

export async function completar(ots, hashHex) {
  if (!ots.subarray(0, MAGIC.length).equals(MAGIC) || ots[MAGIC.length] !== 0x08) throw new Error('No es un .ots válido.');
  const digest = ots.subarray(MAGIC.length + 1, MAGIC.length + 33);
  if (digest.toString('hex') !== hashHex) throw new Error('El .ots no corresponde a este documento.');
  const tree = parse(reader(ots.subarray(MAGIC.length + 33)), digest);

  const pend = [], btc = [];
  walk(tree, (it, list) => { if (it.att === PENDING) pend.push({ it, list }); });
  for (const { it, list } of pend.slice(0, 5)) {
    const url = reader(it.data).bytes().toString('utf8');
    if (!CALENDARS.test(url)) continue;
    try {
      const res = await get(url + '/timestamp/' + it.msg.toString('hex'));
      if (!res.ok) continue;
      const more = parse(reader(Buffer.from(await res.arrayBuffer())), it.msg);
      list.splice(list.indexOf(it), 1, ...more);
    } catch (e) { /* sigue pendiente */ }
  }
  walk(tree, (it) => { if (it.att === BITCOIN) btc.push({ height: reader(it.data).uint(), msg: it.msg }); });
  btc.sort((a, b) => a.height - b.height);

  const out = { estado: 'PENDIENTE', ots: Buffer.concat([MAGIC, Buffer.from([0x08]), digest, write(tree)]).toString('base64') };
  for (const a of btc) {
    try {
      const h = await (await get(`${EXPLORER}/block-height/${a.height}`)).text();
      const block = await (await get(`${EXPLORER}/block/${h.trim()}`)).json();
      if (block.merkle_root === Buffer.from(a.msg).reverse().toString('hex')) {
        return { ...out, estado: 'CONFIRMADO', bloque: a.height, fecha: new Date(block.timestamp * 1000).toISOString() };
      }
    } catch (e) { /* no se pudo comprobar */ }
  }
  return out;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  try {
    const { ots, hash } = req.body || {};
    if (!ots || !hash || String(ots).length > 100000) return res.status(400).json({ error: 'Faltan datos.' });
    return res.status(200).json(await completar(Buffer.from(ots, 'base64'), String(hash).replace(/^0x/, '').toLowerCase()));
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
}
