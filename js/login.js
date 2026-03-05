import { getAuth, tryLogin } from "./auth.js";

const existingAuth = getAuth();
if (existingAuth) {
  window.location.href = "index.html";
}

const form = document.querySelector("#login-form");
const loginError = document.querySelector("#login-error");

form.addEventListener("submit", handleSubmit);

function handleSubmit(event) {
  event.preventDefault();
  if (!form.reportValidity()) {
    return;
  }

  const username = form.username.value;
  const password = form.password.value;
  const auth = tryLogin(username, password);

  if (!auth) {
    loginError.hidden = false;
    return;
  }

  loginError.hidden = true;
  const next = getNextPage();
  window.location.href = next;
}

function getNextPage() {
  const params = new URLSearchParams(window.location.search);
  const next = params.get("next");
  const allowed = new Set(["index.html", "form.html", "exercises.html", "report.html"]);
  if (next && allowed.has(next)) {
    return next;
  }
  return "index.html";
}
