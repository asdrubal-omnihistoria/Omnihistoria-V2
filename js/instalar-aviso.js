/* OMNIH | js/instalar-aviso.js
 * Aviso para agregar el ícono de OMNIH a la pantalla del teléfono (webapp instalable).
 *
 * Cómo se comporta:
 *  - Solo en teléfonos (Android e iPhone) y solo si OMNIH aún no está instalada.
 *  - La primera vez se muestra completo DENTRO de la página (no tapa nada) durante 15 s
 *    y después se reduce a un botón «Agregar ícono a mi pantalla».
 *  - Si la persona toca el aviso, ya no se reduce solo.
 *  - Con la × se quita del todo y no vuelve a aparecer. Si instala el ícono, tampoco.
 *
 * Uso:  OMNIH_INSTALAR.mostrar(elementoContenedor);
 * Requiere que la página tenga las líneas del head del manifest (manifest.json e íconos).
 * Misma lógica que instalar.html: botón directo en Android (si el navegador lo permite)
 * y pasos cortos en iPhone.
 */
(function () {
  'use strict';
  if (window.OMNIH_INSTALAR) return;

  var SEGUNDOS = 15;                       // tiempo que se muestra completo la primera vez
  var CLAVE_CERRADO = 'omnih_instalar_cerrado';
  var CLAVE_VISTO = 'omnih_instalar_visto';

  var ua = navigator.userAgent || '';
  var esIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var esAndroid = /Android/.test(ua);
  var interno = /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|BytedanceWebview|Snapchat|Twitter|LinkedInApp|Pinterest/i.test(ua);
  var yaInstalada = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;

  var pedido = null;                       // aviso de instalación del navegador (Android/Chrome)
  var tarjeta = null, mini = null, btnAgregar = null, pasosAndroid = null, temporizador = null;

  function leer(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function guardar(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // El navegador avisa cuándo se puede instalar: se guarda para usarlo con el botón
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    pedido = e;
    if (btnAgregar) { btnAgregar.hidden = false; if (pasosAndroid) pasosAndroid.hidden = true; }
  });
  window.addEventListener('appinstalled', function () { guardar(CLAVE_CERRADO, '1'); quitar(); });

  function detener() { if (temporizador) { clearTimeout(temporizador); temporizador = null; } }
  function quitar() {
    detener();
    [tarjeta, mini].forEach(function (el) { if (el && el.parentNode) el.parentNode.removeChild(el); });
    tarjeta = null; mini = null;
  }
  function expandir() { if (!tarjeta) return; mini.hidden = true; tarjeta.hidden = false; }
  function reducir() { temporizador = null; if (!tarjeta) return; tarjeta.hidden = true; mini.hidden = false; }

  // Abre el aviso de instalación del propio teléfono (solo Android, si el navegador lo permite)
  function lanzar() {
    if (!pedido) return;
    pedido.prompt();
    pedido.userChoice.then(function () {
      pedido = null;
      if (btnAgregar) btnAgregar.hidden = true;
      if (pasosAndroid) pasosAndroid.hidden = false;
    });
  }

  var CSS = [
    '.inst-aviso{max-width:810px;width:calc(100% - 40px);margin:10px auto 0;padding:14px 16px;border-radius:10px;border:1px solid #e2e8f0;border-left:4px solid #c5a059;background:#fffbeb;color:#0f172a;font-family:system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;gap:8px}',
    '.inst-aviso[hidden],.inst-mini[hidden],.inst-aviso [hidden]{display:none}',
    '.inst-cab{display:flex;align-items:center;justify-content:space-between;gap:8px}',
    '.inst-cab strong{font-size:.95rem}',
    '.inst-x{border:0;background:none;font-size:1.5rem;line-height:1;color:#64748b;cursor:pointer;padding:0 .35rem}',
    '.inst-aviso p{font-size:.88rem;line-height:1.55;margin:0}',
    '.inst-plat{font-size:.74rem;font-weight:700;color:#c5a059;text-transform:uppercase;letter-spacing:.5px}',
    '.inst-aviso ol{margin:0;padding-left:20px;font-size:.88rem;line-height:1.6}',
    '.inst-btn{min-height:46px;padding:8px 14px;font-size:.9rem;font-weight:700;border-radius:8px;cursor:pointer;background:#0284c7;color:#fff;border:1px solid #0284c7}',
    '.inst-nota{font-size:.78rem;color:#64748b}',
    '.inst-mini{max-width:810px;width:calc(100% - 40px);margin:8px auto 0;display:flex;align-items:center;gap:4px;font-family:system-ui,-apple-system,sans-serif}',
    '.inst-mini-btn{padding:7px 12px;font-size:.78rem;font-weight:700;border-radius:999px;cursor:pointer;background:#fffbeb;color:#7a5b12;border:1px solid #c5a059}'
  ].join('\n');

  function mostrar(contenedor) {
    if (tarjeta || yaInstalada || leer(CLAVE_CERRADO)) return;
    if (!esIOS && !esAndroid) return;              // solo teléfonos
    if (!contenedor) return;

    if (!document.getElementById('instAvisoCss')) {
      var st = document.createElement('style');
      st.id = 'instAvisoCss';
      st.textContent = CSS;
      document.head.appendChild(st);
    }

    var html = '<div class="inst-cab"><strong>Agregue OMNIH a su pantalla</strong>' +
      '<button type="button" class="inst-x" aria-label="Quitar este aviso">&times;</button></div>' +
      '<p>Con el ícono vuelve a la Omnihistoria con un toque, como a cualquier app.</p>';

    if (interno) {
      html += '<p>Está dentro del navegador de otra aplicación, que no permite agregar íconos. Abra el menú (⋯ o ⋮), elija «Abrir en el navegador» (Safari en iPhone, Chrome en Android) y vuelva a OMNIH.</p>';
    } else {
      if (!esIOS) {
        html += '<div id="instAndroid"><div class="inst-plat">En Android (Chrome)</div>' +
          '<button type="button" class="inst-btn" id="instBtn" hidden>Agregar OMNIH a mi pantalla</button>' +
          '<ol id="instPasosAnd"><li>Abra el menú ⋮ del navegador.</li>' +
          '<li>Elija «Instalar app» o «Añadir a pantalla de inicio».</li>' +
          '<li>Confirme con «Instalar» o «Añadir».</li></ol></div>';
      }
      if (!esAndroid) {
        html += '<div><div class="inst-plat">En iPhone (Safari)</div>' +
          '<ol><li>Toque el botón Compartir, el cuadro con la flecha hacia arriba.</li>' +
          '<li>Elija «Añadir a pantalla de inicio».</li>' +
          '<li>Toque «Añadir».</li></ol></div>';
      }
    }
    html += '<p class="inst-nota">Este aviso se reduce solo a un botón; con la × lo quita del todo.</p>';

    tarjeta = document.createElement('section');
    tarjeta.className = 'inst-aviso';
    tarjeta.setAttribute('role', 'region');
    tarjeta.setAttribute('aria-label', 'Agregar OMNIH a la pantalla');
    tarjeta.innerHTML = html;

    mini = document.createElement('div');
    mini.className = 'inst-mini';
    mini.hidden = true;
    mini.innerHTML = '<button type="button" class="inst-mini-btn">Agregar ícono a mi pantalla</button>' +
      '<button type="button" class="inst-x" aria-label="Quitar este botón">&times;</button>';

    contenedor.insertBefore(mini, contenedor.firstChild);
    contenedor.insertBefore(tarjeta, mini);

    btnAgregar = tarjeta.querySelector('#instBtn');
    pasosAndroid = tarjeta.querySelector('#instPasosAnd');

    function cerrarParaSiempre() { guardar(CLAVE_CERRADO, '1'); quitar(); }
    tarjeta.querySelector('.inst-x').addEventListener('click', cerrarParaSiempre);
    mini.querySelector('.inst-x').addEventListener('click', cerrarParaSiempre);

    // Si la persona toca el aviso, ya no se reduce solo
    ['pointerdown', 'focusin'].forEach(function (ev) { tarjeta.addEventListener(ev, detener); });

    if (btnAgregar) {
      if (pedido) { btnAgregar.hidden = false; if (pasosAndroid) pasosAndroid.hidden = true; }
      btnAgregar.addEventListener('click', lanzar);
    }

    // El botón reducido: en Android abre directamente el aviso del teléfono; si no, muestra los pasos
    mini.querySelector('.inst-mini-btn').addEventListener('click', function () {
      if (pedido) { lanzar(); } else { detener(); expandir(); }
    });

    if (leer(CLAVE_VISTO)) {
      // Ya se mostró completo antes: ahora solo queda el botón
      tarjeta.hidden = true; mini.hidden = false;
    } else {
      guardar(CLAVE_VISTO, '1');
      temporizador = setTimeout(reducir, SEGUNDOS * 1000);
    }
  }

  window.OMNIH_INSTALAR = Object.freeze({ mostrar: mostrar });
})();
