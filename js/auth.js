const AUTH_KEY = "sport_makeup_auth_v1";

const USERS = {
  admin: { password: "admin", role: "teacher", displayRole: "Учитель" },
  student: { password: "student", role: "student", displayRole: "Студент" },
};

export function tryLogin(username, password) {
  const normalizedLogin = String(username || "").trim().toLowerCase();
  const user = USERS[normalizedLogin];
  if (!user || user.password !== password) {
    return null;
  }

  const auth = {
    username: normalizedLogin,
    role: user.role,
    displayRole: user.displayRole,
    loggedAt: new Date().toISOString(),
  };
  localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
  return auth;
}

export function getAuth() {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function logout() {
  localStorage.removeItem(AUTH_KEY);
}

export function requireAuth() {
  const auth = getAuth();
  if (auth) {
    return auth;
  }

  const currentPath = window.location.pathname.split("/").pop() || "index.html";
  const next = encodeURIComponent(currentPath);
  window.location.href = `login.html?next=${next}`;
  return null;
}
