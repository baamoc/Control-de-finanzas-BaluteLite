// Guards para proteger vistas privadas y habilitar cierre de sesion.
// Redirige a login.html si no existe una sesion valida.

import { auth, isFirebaseConfigured } from "./firebase-config.js";
import {
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const sessionMessage = document.querySelector("#session-message");
const logoutButton = document.querySelector("#logout-button");

function showSessionMessage(message, type = "success") {
  if (!sessionMessage) {
    return;
  }

  sessionMessage.textContent = message;
  sessionMessage.className = `feedback-message ${type}`;
}

function redirectToLogin(reason = "auth") {
  window.location.replace(`login.html?reason=${reason}`);
}

export function requireAuth() {
  if (!isFirebaseConfigured() || !auth) {
    redirectToLogin("config");
    return;
  }

  onAuthStateChanged(auth, (user) => {
    if (!user) {
      redirectToLogin("auth");
      return;
    }

    const userEmail = user.email || "usuario autenticado";
    showSessionMessage(`Sesion activa: ${userEmail}`, "success");
  });
}

export function setupLogout() {
  if (!logoutButton || !auth) {
    return;
  }

  logoutButton.addEventListener("click", async () => {
    try {
      await signOut(auth);
      window.location.replace("login.html");
    } catch (error) {
      showSessionMessage(
        "No se pudo cerrar la sesion. Intentalo nuevamente.",
        "error"
      );
    }
  });
}

requireAuth();
setupLogout();
