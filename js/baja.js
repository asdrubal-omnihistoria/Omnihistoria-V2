// js/baja.js
// Baja de cuenta OMNIH: el usuario pide eliminar su cuenta de acceso en cualquier momento.
// Lo ya publicado y los documentos sellados NO se borran (ver Política de Privacidad y Condiciones de uso).
// Uso en una página:
//   import { abrirBaja } from "./js/baja.js";
//   abrirBaja();                      // central (deja marca en la ficha antes de borrar la cuenta)
//   abrirBaja({ marcar: false });     // carga (solo borra la cuenta de acceso)

import { auth } from "./firebase-init.js";
import { getApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  deleteUser
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  setDoc
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

const ID_MODAL = "omnih-baja-modal";

function inyectarEstilos() {
  if (document.getElementById("omnih-baja-css")) return;
  const st = document.createElement("style");
  st.id = "omnih-baja-css";
  st.textContent = `
    #${ID_MODAL}{position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.6);display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,sans-serif;}
    #${ID_MODAL} .bj-card{background:#fff;color:#0f172a;width:100%;max-width:420px;border-radius:14px;padding:20px;box-shadow:0 20px 40px -10px rgba(0,0,0,.35);max-height:92vh;overflow:auto;}
    #${ID_MODAL} h2{font-size:1.05rem;margin:0 0 10px;}
    #${ID_MODAL} p{font-size:.85rem;line-height:1.5;color:#475569;margin:0 0 10px;}
    #${ID_MODAL} label{display:block;font-size:.82rem;font-weight:600;margin:12px 0 6px;}
    #${ID_MODAL} input[type=password],#${ID_MODAL} input[type=text]{width:100%;padding:11px 12px;border:1px solid #e2e8f0;border-radius:8px;font-size:16px;}
    #${ID_MODAL} .bj-msg{display:none;margin-top:10px;padding:10px 12px;border-radius:8px;font-size:.82rem;font-weight:600;background:#fff5f5;border:1px solid #feb2b2;color:#e53e3e;}
    #${ID_MODAL} .bj-msg.on{display:block;}
    #${ID_MODAL} .bj-row{display:flex;gap:10px;margin-top:16px;}
    #${ID_MODAL} button{flex:1;padding:12px;border-radius:8px;font-size:.88rem;font-weight:700;cursor:pointer;border:1px solid #cbd5e1;background:#fff;color:#0f172a;}
    #${ID_MODAL} button.bj-peligro{background:#e53e3e;border-color:#e53e3e;color:#fff;}
    #${ID_MODAL} button:disabled{opacity:.55;cursor:not-allowed;}
  `;
  document.head.appendChild(st);
}

function textoError(err) {
  const c = err && err.code ? err.code : "";
  if (c === "auth/wrong-password" || c === "auth/invalid-credential" || c === "auth/invalid-login-credentials") {
    return "La contraseña no es correcta.";
  }
  if (c === "auth/too-many-requests") return "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
  if (c === "auth/network-request-failed") return "Sin conexión. Revisa tu internet e inténtalo de nuevo.";
  if (c === "auth/requires-recent-login") return "Por seguridad, vuelve a ingresar y repite la solicitud.";
  return "No se pudo completar la baja. Inténtalo de nuevo o escribe a contacomnih@proton.me.";
}

export function abrirBaja(opciones) {
  const marcar = !(opciones && opciones.marcar === false);
  const usuario = auth.currentUser;
  if (!usuario || !usuario.email) {
    window.location.replace("login.html");
    return;
  }

  inyectarEstilos();
  const previo = document.getElementById(ID_MODAL);
  if (previo) previo.remove();

  const modal = document.createElement("div");
  modal.id = ID_MODAL;
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.innerHTML = `
    <div class="bj-card">
      <h2>Darme de baja</h2>
      <p>Se eliminará tu cuenta de acceso a OMNIH y ya no podrás ingresar con este correo. Esta acción no se puede deshacer.</p>
      <p>Lo que ya fue publicado o sellado permanece, según lo indicado en la Política de Privacidad y las Condiciones de uso.</p>
      <label for="bj-pwd">Confirma con tu contraseña</label>
      <input type="password" id="bj-pwd" autocomplete="current-password" placeholder="Tu contraseña">
      <label for="bj-txt">Escribe BAJA para confirmar</label>
      <input type="text" id="bj-txt" autocomplete="off" autocapitalize="characters" placeholder="BAJA">
      <div class="bj-msg" id="bj-msg" role="alert"></div>
      <div class="bj-row">
        <button type="button" id="bj-cancelar">Cancelar</button>
        <button type="button" id="bj-ok" class="bj-peligro">Eliminar mi cuenta</button>
      </div>
    </div>`;
  document.body.appendChild(modal);

  const pwd = modal.querySelector("#bj-pwd");
  const txt = modal.querySelector("#bj-txt");
  const msg = modal.querySelector("#bj-msg");
  const btnOk = modal.querySelector("#bj-ok");
  const btnNo = modal.querySelector("#bj-cancelar");

  function error(t) { msg.textContent = t; msg.classList.add("on"); }
  function cerrar() { modal.remove(); document.removeEventListener("keydown", alEscape); }
  function alEscape(e) { if (e.key === "Escape" && !btnOk.disabled) cerrar(); }
  document.addEventListener("keydown", alEscape);

  btnNo.addEventListener("click", cerrar);
  modal.addEventListener("click", (e) => { if (e.target === modal && !btnOk.disabled) cerrar(); });

  btnOk.addEventListener("click", async () => {
    msg.classList.remove("on");
    if (!pwd.value) { error("Escribe tu contraseña."); return; }
    if (txt.value.trim().toUpperCase() !== "BAJA") { error("Escribe la palabra BAJA para confirmar."); return; }

    btnOk.disabled = true;
    btnNo.disabled = true;
    btnOk.textContent = "Procesando...";

    try {
      // 1) Reautenticación (Firebase la exige para borrar una cuenta)
      const cred = EmailAuthProvider.credential(usuario.email, pwd.value);
      await reauthenticateWithCredential(usuario, cred);

      // 2) Marca de baja en la ficha (solo central). Si falla, no impide la baja.
      if (marcar) {
        try {
          const db = getFirestore(getApp());
          await setDoc(
            doc(db, "perfiles", usuario.uid, "ficha", "base"),
            { bajaSolicitada: new Date().toISOString() },
            { merge: true }
          );
        } catch (e) { /* la baja continúa */ }
      }

      // 3) Eliminar la cuenta de acceso
      await deleteUser(usuario);

      // 4) Limpiar rastros locales de sesión y volver a la portada
      try { sessionStorage.clear(); } catch (e) {}
      window.location.replace("index.html");
    } catch (err) {
      console.error("Error en la baja:", err);
      error(textoError(err));
      btnOk.disabled = false;
      btnNo.disabled = false;
      btnOk.textContent = "Eliminar mi cuenta";
    }
  });

  pwd.focus();
}
