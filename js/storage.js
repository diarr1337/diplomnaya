const STORAGE_KEY = "sport_makeup_data_v1";

export function getAppData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveAppData(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function createEmptyData() {
  return {
    student: null,
    plan: [],
    level: null,
    confirmation: null,
  };
}

export function normalizeAppData(data) {
  const fallback = createEmptyData();
  if (!data) {
    return fallback;
  }

  return {
    student: data.student ?? null,
    plan: Array.isArray(data.plan)
      ? data.plan.map((item) => ({
          ...item,
          videoProof: item.videoProof ?? null,
        }))
      : [],
    level: data.level ?? null,
    confirmation: data.confirmation ?? null,
  };
}

export function getProgress(plan) {
  if (!Array.isArray(plan) || plan.length === 0) {
    return { completed: 0, total: 0, percent: 0 };
  }

  const completed = plan.filter((item) => item.done).length;
  const total = plan.length;
  const percent = Math.round((completed / total) * 100);

  return { completed, total, percent };
}

export function formatDate(value) {
  if (!value) {
    return "-";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
