import { getAuth } from "./auth.js";
import { getAppData, normalizeAppData, saveAppData } from "./storage.js";
import { clearAllVideoProofs } from "./video-store.js";

const SCORE_BANDS = [
  { min: 90, max: 100, title: "Легкая нагрузка", minEx: 1, maxEx: 2 },
  { min: 75, max: 89, title: "Средняя нагрузка", minEx: 2, maxEx: 3 },
  { min: 60, max: 74, title: "Повышенная нагрузка", minEx: 3, maxEx: 4 },
  { min: 40, max: 59, title: "Сложная нагрузка", minEx: 4, maxEx: 5 },
  { min: 0, max: 39, title: "Максимальная нагрузка", minEx: 5, maxEx: 6 },
];

const form = document.querySelector("#student-form");
const scoreInput = document.querySelector("#score");
const scoreHintInput = document.querySelector("#scoreHint");

init();

function init() {
  const auth = getAuth();
  if (!auth || auth.role !== "teacher") {
    window.location.href = "index.html";
    return;
  }

  hydrateForm();
  updateScoreHint(Number(scoreInput.value));

  scoreInput.addEventListener("input", () => {
    updateScoreHint(Number(scoreInput.value));
  });

  form.addEventListener("submit", handleSubmit);
}

function hydrateForm() {
  const data = normalizeAppData(getAppData());
  const student = data.student;
  if (!student) {
    return;
  }

  form.fullName.value = student.fullName ?? "";
  form.group.value = student.group ?? "";
  form.teacher.value = student.teacher ?? "";
  form.missedClasses.value = student.missedClasses ?? 1;
  form.score.value = student.score ?? 80;
}

async function handleSubmit(event) {
  event.preventDefault();
  if (!form.reportValidity()) {
    return;
  }

  const score = clampInt(form.score.value, 0, 100);
  const missedClasses = Math.max(0, parseInt(form.missedClasses.value, 10) || 0);

  const band = getBand(score);
  updateScoreHint(score);

  let exercisePool = [];
  try {
    exercisePool = await loadExercises();
  } catch {
    alert("Не удалось загрузить JSON-базу упражнений. Убедитесь, что сайт запущен через локальный сервер.");
    return;
  }

  const plan = buildPlan(exercisePool, missedClasses, band);

  try {
    await clearAllVideoProofs();
  } catch {
    // Продолжаем без ошибки: браузер мог ограничить IndexedDB.
  }

  const appData = normalizeAppData(getAppData());
  appData.student = {
    fullName: form.fullName.value.trim(),
    group: form.group.value.trim(),
    teacher: form.teacher.value.trim(),
    missedClasses,
    score,
    createdAt: new Date().toISOString(),
  };
  appData.level = {
    title: band.title,
    minEx: band.minEx,
    maxEx: band.maxEx,
  };
  appData.plan = plan;
  appData.confirmation = null;

  saveAppData(appData);
  window.location.href = "exercises.html";
}

async function loadExercises() {
  const response = await fetch("./data/exercises.json", { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Exercise DB request failed");
  }

  const payload = await response.json();
  return Array.isArray(payload) ? payload : [];
}

function buildPlan(exercises, missedClasses, band) {
  if (!missedClasses || exercises.length === 0) {
    return [];
  }

  const count = calcExerciseCount(missedClasses, band);
  const shuffled = shuffle([...exercises]);
  const selected = shuffled.slice(0, Math.min(count, shuffled.length));

  return selected.map((exercise) => {
    const extraSets = Math.ceil(missedClasses / 2);
    const extraReps = (exercise.repStep ?? 2) * missedClasses;

    return {
      ...exercise,
      sets: exercise.baseSets + extraSets,
      reps: exercise.baseReps + extraReps,
      done: false,
      videoProof: null,
    };
  });
}

function calcExerciseCount(missedClasses, band) {
  const spread = band.maxEx - band.minEx;
  const growth = Math.min(spread, Math.floor((missedClasses - 1) / 2));
  return band.minEx + Math.max(growth, 0);
}

function getBand(score) {
  return SCORE_BANDS.find((item) => score >= item.min && score <= item.max) ?? SCORE_BANDS[SCORE_BANDS.length - 1];
}

function updateScoreHint(score) {
  const band = getBand(clampInt(score, 0, 100));
  scoreHintInput.value = `${band.title} (${band.minEx}-${band.maxEx} упражнения)`;
}

function shuffle(array) {
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function clampInt(value, min, max) {
  const parsed = parseInt(value, 10);
  if (Number.isNaN(parsed)) {
    return min;
  }
  return Math.min(max, Math.max(min, parsed));
}
