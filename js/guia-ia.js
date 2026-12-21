/* OMNIH | js/guia-ia.js
 * Ventana de ayuda con IA, reutilizable en cualquier página.
 *
 * Uso (la página llama cuando está lista):
 *   OMNIH_GUIA.iniciar({
 *     perfil: 'guia_inicio',          // perfil definido en /api/ia
 *     saludo: 'Texto fijo de bienvenida',   // se muestra solo, SIN consultar a la IA
 *     invitador: 'Nombre',            // opcional (solo perfil guia_invitacion)
 *     etiqueta: 'Ayuda IA',           // opcional: texto del botón
 *     fallo: 'Texto si la IA no responde', // opcional
 *     segundos: 7,                    // opcional: tiempo de exposición del aviso (0 = no se oculta solo)
 *     capa: 900                       // opcional: z-index (en páginas con ventanas propias, un número menor)
 *   });
 *
 * El aviso se muestra UNA vez por sesión y por perfil, se oculta solo tras 'segundos'
 * y deja el botón. Si la persona toca la ventana o escribe, ya no se oculta sola.
 *
 * La IA solo se consulta cuando la persona escribe una pregunta.
 * No contiene claves: todo pasa por /api/ia (servidor).
 */
(function () {
  'use strict';
  if (window.OMNIH_GUIA) return;

  var CSS = [
    'body{padding-bottom:4.5rem}',
    '#guiaOmnih{position:fixed;left:0;right:0;bottom:0;z-index:900;display:flex;justify-content:center;pointer-events:none;padding:0 10px calc(10px + env(safe-area-inset-bottom,0px))}',
    '#guiaOmnih .g-caja{width:100%;max-width:460px;display:flex;flex-direction:column;align-items:flex-end;pointer-events:auto}',
    '#guiaOmnih .g-panel{display:none;width:100%;flex-direction:column;max-height:min(62vh,520px);background:#fff;border:1.5px solid #c5a059;border-radius:18px;box-shadow:0 12px 30px -8px rgba(15,23,42,.28);overflow:hidden;font-family:system-ui,-apple-system,sans-serif}',
    '#guiaOmnih.abierta .g-panel{display:flex}',
    '#guiaOmnih .g-panel{transition:opacity .4s ease}',
    '#guiaOmnih .g-panel.sale{opacity:0}',
    '#guiaOmnih .g-cab{display:flex;align-items:center;justify-content:space-between;padding:.55rem .8rem;border-bottom:1px solid #e2e8f0}',
    '#guiaOmnih .g-titulo{font-size:.82rem;font-weight:800;color:#0f172a;line-height:1.2}',
    '#guiaOmnih .g-titulo small{display:block;font-size:.68rem;font-weight:600;color:#64748b}',
    '#guiaOmnih .g-cerrar{border:0;background:none;font-size:1.5rem;line-height:1;color:#64748b;cursor:pointer;padding:.1rem .5rem}',
    '#guiaOmnih .g-msgs{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:.5rem;padding:.7rem .8rem}',
    '#guiaOmnih .g-msg{max-width:88%;padding:.5rem .7rem;border-radius:12px;font-size:.86rem;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;color:#0f172a}',
    '#guiaOmnih .g-msg.ia{align-self:flex-start;background:#f1f5f9;border-bottom-left-radius:4px}',
    '#guiaOmnih .g-msg.yo{align-self:flex-end;background:#faf3e0;border:1px solid #ecd9a8;border-bottom-right-radius:4px}',
    '#guiaOmnih .g-msg.nota{color:#64748b;font-style:italic}',
    '#guiaOmnih .g-form{display:flex;gap:6px;padding:.6rem .7rem;border-top:1px solid #e2e8f0}',
    '#guiaOmnih .g-form input{flex:1;min-width:0;font-size:16px;padding:.5rem .7rem;border:1.5px solid #e2e8f0;border-radius:10px;outline:none;color:#0f172a;background:#fff}',
    '#guiaOmnih .g-form input:focus{border-color:#c5a059}',
    '#guiaOmnih .g-form button{border:1.5px solid #c5a059;background:#fff;color:#c5a059;font-weight:700;font-size:.8rem;border-radius:10px;padding:.5rem .85rem;cursor:pointer}',
    '#guiaOmnih .g-form button:disabled{opacity:.5;cursor:default}',
    '#guiaOmnih .g-boton{border:1.5px solid #c5a059;background:#fff;color:#c5a059;font-weight:800;font-size:.8rem;border-radius:999px;padding:.55rem .95rem;cursor:pointer;box-shadow:0 6px 16px -6px rgba(15,23,42,.3);font-family:system-ui,-apple-system,sans-serif}',
    '#guiaOmnih.abierta .g-boton{display:none}',
    '#guiaOmnih button:focus-visible{outline:2px solid #0284c7;outline-offset:2px}'
  ].join('\n');

  var caja, msgs, form, texto, enviar, btnAbrir, btnCerrar;
  var cfg = null, historial = [], ocupado = false, temporizador = null;

  function leer(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function guardar(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }

  // El modelo escribe en texto plano; por si acaso, se quitan símbolos de formato.
  function limpiar(t) {
    return String(t).replace(/\*\*/g, '').replace(/^#+\s*/gm, '').replace(/^\s*[-*]\s+/gm, '• ').trim();
  }

  function construir() {
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);

    caja = document.createElement('div');
    caja.id = 'guiaOmnih';
    caja.innerHTML =
      '<div class="g-caja">' +
        '<section class="g-panel" id="guiaPanel" aria-label="Ayuda con IA de OMNIH">' +
          '<div class="g-cab">' +
            '<div class="g-titulo">Guía de OMNIH<small>Asistente de IA</small></div>' +
            '<button type="button" class="g-cerrar" aria-label="Cerrar la ayuda">&times;</button>' +
          '</div>' +
          '<div class="g-msgs" aria-live="polite"></div>' +
          '<form class="g-form" autocomplete="off">' +
            '<input type="text" maxlength="500" placeholder="Escriba su pregunta" aria-label="Escriba su pregunta">' +
            '<button type="submit">Enviar</button>' +
          '</form>' +
        '</section>' +
        '<button type="button" class="g-boton" aria-expanded="false" aria-controls="guiaPanel"></button>' +
      '</div>';
    document.body.appendChild(caja);

    msgs = caja.querySelector('.g-msgs');
    form = caja.querySelector('.g-form');
    texto = caja.querySelector('.g-form input');
    enviar = caja.querySelector('.g-form button');
    btnAbrir = caja.querySelector('.g-boton');
    btnCerrar = caja.querySelector('.g-cerrar');

    btnAbrir.addEventListener('click', abrir);
    btnCerrar.addEventListener('click', cerrar);
    form.addEventListener('submit', preguntar);
    ['pointerdown', 'focusin', 'input'].forEach(function (ev) {
      caja.querySelector('.g-panel').addEventListener(ev, detenerOcultar);
    });

    // Deja espacio al final de la página para que la ventana no tape el contenido
    function ajustar() { document.body.style.paddingBottom = (caja.offsetHeight + 12) + 'px'; }
    if (window.ResizeObserver) new ResizeObserver(ajustar).observe(caja);
    ajustar();
  }

  function agregar(clase, t) {
    var d = document.createElement('div');
    d.className = 'g-msg ' + clase;
    d.textContent = t;
    msgs.appendChild(d);
    msgs.scrollTop = msgs.scrollHeight;
    return d;
  }

  function detenerOcultar() { if (temporizador) { clearTimeout(temporizador); temporizador = null; } }

  function abrir() { detenerOcultar(); caja.classList.add('abierta'); btnAbrir.setAttribute('aria-expanded', 'true'); }

  // Oculta el aviso con un desvanecimiento y deja solo el botón
  function ocultarSuave() {
    temporizador = null;
    if (historial.length > 1 || ocupado) return;
    var panel = caja.querySelector('.g-panel');
    panel.classList.add('sale');
    setTimeout(function () {
      caja.classList.remove('abierta');
      btnAbrir.setAttribute('aria-expanded', 'false');
      panel.classList.remove('sale');
    }, 420);
  }
  function cerrar() {
    detenerOcultar();
    caja.classList.remove('abierta');
    btnAbrir.setAttribute('aria-expanded', 'false');
    guardar('omnih_guia_vista_' + cfg.perfil, '1');
  }

  function pedir() {
    var cuerpo = { perfil: cfg.perfil, mensajes: historial };
    if (cfg.invitador) cuerpo.invitador = cfg.invitador;
    return fetch('/api/ia', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || !d.respuesta) throw new Error(d.error || 'sin respuesta');
        return limpiar(d.respuesta);
      });
    });
  }

  function preguntar(e) {
    e.preventDefault();
    var t = texto.value.trim();
    if (!t || ocupado) return;
    ocupado = true;
    enviar.disabled = true;
    texto.value = '';
    agregar('yo', t);
    historial.push({ role: 'user', content: t });
    var espera = agregar('ia nota', 'Un momento…');
    pedir()
      .then(function (r) {
        espera.className = 'g-msg ia';
        espera.textContent = r;
        historial.push({ role: 'assistant', content: r });
      })
      .catch(function (err) {
        historial.pop();
        espera.className = 'g-msg ia nota';
        espera.textContent = (err && err.message && err.message.indexOf('Demasiadas') === 0)
          ? err.message
          : (cfg.fallo || 'La ayuda con IA no está disponible en este momento. Puede seguir recorriendo la página.');
      })
      .then(function () { ocupado = false; enviar.disabled = false; });
  }

  function iniciar(c) {
    if (!c || !c.perfil || cfg) return;
    cfg = c;
    construir();
    btnAbrir.textContent = c.etiqueta || 'Ayuda IA';
    if (c.capa) caja.style.zIndex = String(c.capa);
    if (c.saludo) {
      agregar('ia', c.saludo);
      historial.push({ role: 'assistant', content: c.saludo });
    }
    // Se muestra solo la primera vez de la sesión; después queda el botón.
    if (!leer('omnih_guia_vista_' + c.perfil)) {
      guardar('omnih_guia_vista_' + c.perfil, '1');
      abrir();
      var seg = (typeof c.segundos === 'number') ? c.segundos : 7;
      if (seg > 0) temporizador = setTimeout(ocultarSuave, seg * 1000);
    }
  }

  window.OMNIH_GUIA = Object.freeze({ iniciar: iniciar });
})();
