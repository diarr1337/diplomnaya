import { logout, requireAuth } from "./auth.js";

const auth = requireAuth();
if (auth) {
  enforcePageRole(auth.role);
  document.body.dataset.role = auth.role;
  injectUserControls(auth);
  applyRoleVisibility(auth.role);
}

function enforcePageRole(role) {
  const requiredRole = document.body.dataset.pageRole;
  if (!requiredRole || requiredRole === role) {
    return;
  }

  window.location.href = "index.html";
}

function injectUserControls(user) {
  const nav = document.querySelector(".nav-links");
  if (!nav || nav.querySelector("[data-auth-widget]")) {
    return;
  }

  const roleBadge = document.createElement("span");
  roleBadge.className = "user-chip";
  roleBadge.dataset.authWidget = "role";
  roleBadge.textContent = `${user.displayRole}: ${user.username}`;

  const logoutBtn = document.createElement("button");
  logoutBtn.type = "button";
  logoutBtn.className = "nav-link logout-btn";
  logoutBtn.dataset.authWidget = "logout";
  logoutBtn.textContent = "Выйти";
  logoutBtn.addEventListener("click", () => {
    logout();
    window.location.href = "login.html";
  });

  nav.append(roleBadge, logoutBtn);
}

function applyRoleVisibility(role) {
  document.querySelectorAll("[data-role-only]").forEach((node) => {
    if (node.dataset.roleOnly !== role) {
      node.hidden = true;
    }
  });

  document.querySelectorAll("[data-role-hide]").forEach((node) => {
    if (node.dataset.roleHide === role) {
      node.hidden = true;
    }
  });
}
