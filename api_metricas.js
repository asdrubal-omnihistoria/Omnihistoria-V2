// api/metricas.js — tamaño del repositorio (MB) y cantidad de despliegues, leídos de la API de GitHub.
// En Vercel (Settings > Environment Variables) define:
//   GITHUB_REPO  = usuario/repositorio   (obligatoria)
//   GITHUB_TOKEN = token de solo lectura (opcional; necesario si el repositorio es privado)
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=3600');
  const repo = process.env.GITHUB_REPO;
  if (!repo) return res.status(200).json({ mb: null, despliegues: null });

  const headers = { 'Accept': 'application/vnd.github+json', 'User-Agent': 'omnih-metricas' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;

  let mb = null, despliegues = null;
  try {
    const r = await fetch('https://api.github.com/repos/' + repo, { headers });
    if (r.ok) { const j = await r.json(); mb = Math.round((j.size / 1024) * 10) / 10; }
  } catch (e) {}
  try {
    const r = await fetch('https://api.github.com/repos/' + repo + '/deployments?per_page=1', { headers });
    if (r.ok) {
      const link = r.headers.get('link') || '';
      const m = link.match(/[?&]page=(\d+)>;\s*rel="last"/);
      if (m) despliegues = parseInt(m[1], 10);
      else { const arr = await r.json(); despliegues = Array.isArray(arr) ? arr.length : null; }
    }
  } catch (e) {}
  res.status(200).json({ mb, despliegues });
};
