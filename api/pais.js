// api/pais.js — devuelve el país del visitante según Vercel (código de 2 letras, ej. "VE").
// Solo funciona cuando el sitio está publicado en Vercel.
module.exports = (req, res) => {
  const codigo = req.headers['x-vercel-ip-country'] || null;
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ codigo });
};
