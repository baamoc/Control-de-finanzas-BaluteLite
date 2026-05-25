// Modulo de autenticacion para registro e inicio de sesion.
// Mantiene la logica simple y redirige al dashboard si el usuario ya inicio sesion.

import { auth, isFirebaseConfigured } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const loginForm = document.querySelector("#login-form");
const emailField = document.querySelector("#email");
const passwordField = document.querySelector("#password");
const registerButton = document.querySelector("#register-button");
const authMessage = document.querySelector("#auth-message");

function showAuthMessage(message, type = "success") {
  if (!authMessage) {
    return;
  }

  authMessage.textContent = message;
  authMessage.className = `feedback-message ${type}`;
}

function getFormValues() {
  return {
    email: emailField ? emailField.value.trim() : "",
    password: passwordField ? passwordField.value : "",
  };
}

function validateCredentials(email, password) {
  if (!email) {
    return "El correo electronico es obligatorio.";
  }

  if (!password) {
    return "La contrasena es obligatoria.";
  }

  if (password.length < 6) {
    return "La contrasena debe tener al menos 6 caracteres.";
  }

  return "";
}

function getFirebaseErrorMessage(errorCode) {
  const errorMessages = {
    "auth/email-already-in-use": "Ese correo ya esta registrado.",
    "auth/invalid-credential": "El correo o la contrasena no son correctos.",
    "auth/invalid-email": "El correo electronico no es valido.",
    "auth/missing-password": "Debes ingresar una contrasena.",
    "auth/network-request-failed":
      "No se pudo conectar con Firebase. Revisa tu conexion.",
    "auth/too-many-requests":
      "Demasiados intentos. Espera un momento e intentalo de nuevo.",
    "auth/user-not-found": "No existe una cuenta con ese correo.",
    "auth/weak-password":
      "La contrasena es demasiado debil. Usa al menos 6 caracteres.",
    "auth/wrong-password": "La contrasena ingresada no es correcta.",
  };

  return (
    errorMessages[errorCode] ||
    "Ocurrio un error al procesar la autenticacion."
  );
}

function showRedirectReason() {
  const params = new URLSearchParams(window.location.search);
  const reason = params.get("reason");

  if (reason === "auth") {
    showAuthMessage("Debes iniciar sesion para acceder a esa pagina.", "error");
  }

  if (reason === "config") {
    showAuthMessage(
      "Primero debes completar la configuracion de Firebase en js/firebase-config.js.",
      "error"
    );
  }
}

async function registerUser() {
  if (!isFirebaseConfigured() || !auth) {
    showAuthMessage(
      "Completa la configuracion de Firebase en js/firebase-config.js antes de registrar usuarios.",
      "error"
    );
    return;
  }

  const { email, password } = getFormValues();
  const validationMessage = validateCredentials(email, password);

  if (validationMessage) {
    showAuthMessage(validationMessage, "error");
    return;
  }

  try {
    await createUserWithEmailAndPassword(auth, email, password);
    showAuthMessage(
      "Cuenta creada correctamente. Redirigiendo al dashboard...",
      "success"
    );
    window.location.replace("dashboard.html");
  } catch (error) {
    showAuthMessage(getFirebaseErrorMessage(error.code), "error");
  }
}

async function loginUser(event) {
  event.preventDefault();

  if (!isFirebaseConfigured() || !auth) {
    showAuthMessage(
      "Completa la configuracion de Firebase en js/firebase-config.js antes de iniciar sesion.",
      "error"
    );
    return;
  }

  const { email, password } = getFormValues();
  const validationMessage = validateCredentials(email, password);

  if (validationMessage) {
    showAuthMessage(validationMessage, "error");
    return;
  }

  try {
    await signInWithEmailAndPassword(auth, email, password);
    showAuthMessage(
      "Inicio de sesion correcto. Redirigiendo al dashboard...",
      "success"
    );
    window.location.replace("dashboard.html");
  } catch (error) {
    showAuthMessage(getFirebaseErrorMessage(error.code), "error");
  }
}

if (registerButton) {
  registerButton.addEventListener("click", registerUser);
}

if (loginForm) {
  loginForm.addEventListener("submit", loginUser);
}

showRedirectReason();

if (isFirebaseConfigured() && auth) {
  onAuthStateChanged(auth, (user) => {
    if (user) {
      window.location.replace("dashboard.html");
    }
  });
}
