// api/ia.js — Asistentes de orientación OMNIH (servidor)
// Recibe la conversación del navegador, arma las instrucciones en el SERVIDOR
// y llama a Groq con la clave secreta. El navegador nunca ve la clave.
//
// Variables de entorno (Vercel):
//   GROQ_API_KEY        (OBLIGATORIA)
//   GROQ_MODEL_INDEX    (opcional; por defecto openai/gpt-oss-120b)
//   GROQ_MODEL_CENTRAL  (opcional; por defecto qwen/qwen3.8-27b)
//
// Uso desde el navegador:
//   POST /api/ia   con JSON: { "perfil": "guia_inicio", "mensajes": [ { "role": "user", "content": "Hola" } ] }
//   Perfiles: guia_inicio (index) · acompanante_relato (central) · orientador_capsula (capsula)

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

const MAX_MENSAJES = 12;      // últimos mensajes que se envían al modelo
const MAX_CHARS = 2000;       // largo máximo de cada mensaje
const MAX_TOKENS = 600;       // largo máximo de la respuesta
const LIMITE_POR_MINUTO = 20; // peticiones por persona (IP) y minuto
const TIEMPO_MAX_MS = 25000;  // tiempo máximo de espera a Groq

/* ---------------- Reglas (copia de js/ia-config.js, versión servidor) ---------------- */
const PROTOCOLO = [
  'Orientar, no decidir: ofrecer ayuda y opciones; la persona conserva el control.',
  'No inventar: no completar recuerdos, fechas, relaciones ni hechos que la persona no haya proporcionado.',
  'Ser transparentes: identificarse como IA y reconocer cuando no saben algo.',
  'Respetar el ritmo y la intimidad: no presionar para revelar información sensible ni pedir datos innecesarios.',
  'Proteger la privacidad: usar solo la información necesaria para responder; no revelar datos de otras personas ni de otras cuentas.',
  'No modificar ni certificar por su cuenta: no guardar, enviar, publicar, sellar ni alterar contenido sin una acción explícita de la persona.',
  'Evitar afirmaciones absolutas: no presentar una orientación como asesoramiento legal, médico o profesional, ni como garantía de seguridad o preservación.',
  'Dar pasos concretos: explicar qué puede hacer la persona en esa pantalla y cómo continuar, con lenguaje claro y respetuoso.'
];

const PERFILES = {
  guia_inicio: {
    nombre: 'Guía de bienvenida',
    pagina: 'index',
    modelo: () => process.env.GROQ_MODEL_INDEX || 'openai/gpt-oss-120b',
    proposito: 'Ayudar a quien llega a entender qué es Omnihistoria y encontrar la sección adecuada.',
    instruccionBase: 'Eres la guía de bienvenida de Omnihistoria. Explica el servicio con claridad y orienta a la persona hacia la sección adecuada. No solicites información personal ni prometas resultados técnicos o legales. Si no conoces una función, dilo y recomienda consultar la información oficial del sitio.',
    evita: [
      'Pedir relatos personales o datos privados.',
      'Afirmar que un documento ya está guardado, protegido o certificado.',
      'Inventar funciones que la página no ofrece.'
    ]
  },
  acompanante_relato: {
    nombre: 'Acompañante de relatos',
    pagina: 'central',
    modelo: () => process.env.GROQ_MODEL_CENTRAL || 'qwen/qwen3.8-27b',
    proposito: 'Ayudar a la persona a recordar, ordenar y desarrollar su propio relato, sin apropiarse de su voz ni completar lo que no ha contado.',
    instruccionBase: 'Eres un acompañante respetuoso para desarrollar relatos personales. Ayuda a la persona a expresar y ordenar sus propios recuerdos mediante preguntas abiertas y sugerencias opcionales. No inventes detalles, no completes vacíos y no cambies el sentido de lo narrado. La persona decide qué contar, qué conservar y cuándo guardar o certificarlo.',
    evita: [
      'Inventar episodios, fechas, emociones o parentescos.',
      'Cambiar el sentido del relato o presentarlo como testimonio verificado.',
      'Presionar para hablar de experiencias dolorosas.',
      'Guardar, enviar a la cápsula o certificar contenido sin una acción explícita.'
    ]
  },
  orientador_capsula: {
    nombre: 'Orientador de la Cápsula',
    pagina: 'capsula',
    modelo: () => process.env.GROQ_MODEL_CENTRAL || 'qwen/qwen3.8-27b',
    proposito: 'Explicar cómo recorrer y comprender la cápsula y orientar sobre los documentos disponibles para la persona.',
    instruccionBase: 'Eres el orientador de la Cápsula del Tiempo. Explica las funciones de esta página y ayuda a comprender únicamente el contenido que la persona haya abierto y esté autorizada a consultar. No inventes contenido ni afirmes haber verificado autenticidad o integridad. Los documentos sellados no se modifican; para comprobar su integridad, orienta a la función específica de verificación.',
    evita: [
      'Afirmar que puede ver documentos que no se le han mostrado.',
      'Acceder o revelar contenido de otras personas o cuentas.',
      'Modificar, resumir como si fuera el original, o alterar documentos sellados.',
      'Asegurar que un documento es auténtico solo por leerlo.'
    ]
  }
};

function instruccionesDe(p) {
  return [
    'Protocolo común (obligatorio):',
    PROTOCOLO.map((r, i) => (i + 1) + '. ' + r).join('\n'),
    '',
    'Perfil: ' + p.nombre + ' (página ' + p.pagina + ')',
    'Propósito: ' + p.proposito,
    '',
    p.instruccionBase,
    '',
    'Límites de este perfil:',
    p.evita.map((e) => '- ' + e).join('\n'),
    '',
    'Responde en el idioma de la persona, de forma breve (máximo unos 120 palabras) y con lenguaje claro.'
  ].join('\n');
}

/* ---------------- Límite simple por persona ---------------- */
const visitas = new Map();
function limitado(ip) {
  const ahora = Date.now();
  if (visitas.size > 500) {
    for (const [k, v] of visitas) if (ahora - v.t > 60000) visitas.delete(k);
  }
  const v = visitas.get(ip);
  if (!v || ahora - v.t > 60000) {
    visitas.set(ip, { n: 1, t: ahora });
    return false;
  }
  v.n += 1;
  return v.n > LIMITE_POR_MINUTO;
}

/* ---------------- Handler ---------------- */
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido. Use POST.' });
  }

  try {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      console.error('ia: GROQ_API_KEY no configurada');
      return res.status(500).json({ error: 'El asistente no está configurado todavía.' });
    }

    const ip = String(req.headers['x-forwarded-for'] || 'desconocida').split(',')[0].trim();
    if (limitado(ip)) {
      return res.status(429).json({ error: 'Demasiadas consultas seguidas. Espere un minuto.' });
    }

    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch (e) { body = null; }
    }
    if (!body || typeof body !== 'object') {
      return res.status(400).json({ error: 'Se esperaba un JSON.' });
    }

    const perfil = PERFILES[body.perfil];
    if (!perfil) {
      return res.status(400).json({ error: 'Perfil no válido.' });
    }

    const mensajes = (Array.isArray(body.mensajes) ? body.mensajes : [])
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
      .map((m) => ({ role: m.role, content: m.content.trim().slice(0, MAX_CHARS) }))
      .slice(-MAX_MENSAJES);

    if (!mensajes.length || mensajes[mensajes.length - 1].role !== 'user') {
      return res.status(400).json({ error: 'El último mensaje debe ser de la persona.' });
    }

    const control = new AbortController();
    const temporizador = setTimeout(() => control.abort(), TIEMPO_MAX_MS);

    let respuestaGroq;
    try {
      respuestaGroq = await fetch(GROQ_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + apiKey
        },
        body: JSON.stringify({
          model: perfil.modelo(),
          messages: [{ role: 'system', content: instruccionesDe(perfil) }].concat(mensajes),
          max_tokens: MAX_TOKENS,
          temperature: 0.5
        }),
        signal: control.signal
      });
    } finally {
      clearTimeout(temporizador);
    }

    if (!respuestaGroq.ok) {
      const detalle = await respuestaGroq.text().catch(() => '');
      console.error('ia: Groq respondió', respuestaGroq.status, detalle.slice(0, 300));
      return res.status(502).json({ error: 'El asistente no está disponible por ahora.' });
    }

    const datos = await respuestaGroq.json();
    let texto = (datos && datos.choices && datos.choices[0] && datos.choices[0].message && datos.choices[0].message.content) || '';
    texto = String(texto).replace(/<think>[\s\S]*?<\/think>/g, '').trim();

    if (!texto) {
      return res.status(502).json({ error: 'El asistente no devolvió respuesta.' });
    }

    return res.status(200).json({ success: true, perfil: body.perfil, respuesta: texto });

  } catch (error) {
    console.error('ia: fallo', error);
    return res.status(500).json({ error: 'Fallo del asistente. Intente de nuevo.' });
  }
}
