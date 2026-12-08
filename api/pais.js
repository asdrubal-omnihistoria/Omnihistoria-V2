// api/pais.js — devuelve el país del visitante según Vercel (ej. "VE").
export default function handler(req, res) {
  try {
    const codigo = req.headers['x-vercel-ip-country'] || null;
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ codigo });
  } catch (e) {
    res.status(200).json({ codigo: null });
  }
}
