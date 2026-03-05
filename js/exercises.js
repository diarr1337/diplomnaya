import { getAuth } from "./auth.js";
import { escapeHtml, getAppData, getProgress, normalizeAppData, saveAppData } from "./storage.js";
import { deleteVideoProof, getAllVideoProofs, saveVideoProof } from "./video-store.js";

const MAX_VIDEO_SIZE_MB = 100;
const MAX_IMAGE_SIZE_MB = 20;

const studentSummary = document.querySelector("#student-summary");
const cardsContainer = document.querySelector("#cardsContainer");
const progressBox = document.querySelector("#progressBox");
const progressValue = document.querySelector("#progressValue");
const progressText = document.querySelector("#progressText");
const progressCount = document.querySelector("#progressCount");

let state = normalizeAppData(getAppData());
const auth = getAuth();
let proofMap = new Map();
let proofUrls = [];

init();

async function init() {
  if (!state.student) {
    cardsContainer.innerHTML = `<div class="empty-state">Данные студента не найдены. <a href="form.html"><b>Заполнить форму</b></a></div>`;
    return;
  }

  await refreshProofMap();

  const { student, level } = state;
  const roleSuffix = auth?.role === "teacher" ? " • Режим преподавателя: только просмотр" : "";
  studentSummary.textContent = `${student.fullName}, ${student.group} • Преподаватель: ${student.teacher} • ${level?.title ?? "Нагрузка не определена"}${roleSuffix}`;

  if (!state.plan.length) {
    progressBox.hidden = true;
    cardsContainer.innerHTML = `<div class="empty-state">Для указанного количества пропусков упражнения не требуются. Измените параметры на странице ввода.</div>`;
    return;
  }

  progressBox.hidden = false;
  renderCards();
  renderProgress();

  cardsContainer.addEventListener("click", handleCardClicks);
  cardsContainer.addEventListener("change", handleProofUpload);
  window.addEventListener("beforeunload", revokeProofUrls);
}

function handleCardClicks(event) {
  const toggleBtn = event.target.closest("button[data-action='toggle-done']");
  if (toggleBtn) {
    if (auth?.role === "teacher") {
      return;
    }
    const targetId = toggleBtn.dataset.id;
    toggleExerciseDone(targetId);
    return;
  }

  const removeBtn = event.target.closest("button[data-action='remove-proof']");
  if (removeBtn) {
    if (auth?.role === "teacher") {
      return;
    }
    const targetId = removeBtn.dataset.id;
    removeExerciseProof(targetId);
  }
}

async function handleProofUpload(event) {
  const input = event.target.closest("input[data-action='upload-proof']");
  if (!input || auth?.role === "teacher") {
    return;
  }

  const exerciseId = input.dataset.id;
  const file = input.files?.[0];
  if (!exerciseId || !file) {
    return;
  }

  if (!isAllowedProofType(file.type)) {
    alert("Загрузите фото или видео (image/*, video/*).");
    input.value = "";
    return;
  }

  if (file.type.startsWith("video/") && file.size > MAX_VIDEO_SIZE_MB * 1024 * 1024) {
    alert(`Размер видео превышает ${MAX_VIDEO_SIZE_MB} МБ.`);
    input.value = "";
    return;
  }

  if (file.type.startsWith("image/") && file.size > MAX_IMAGE_SIZE_MB * 1024 * 1024) {
    alert(`Размер фото превышает ${MAX_IMAGE_SIZE_MB} МБ.`);
    input.value = "";
    return;
  }

  try {
    await saveVideoProof(exerciseId, file);
    updateExerciseProofMeta(exerciseId, {
      name: file.name,
      size: file.size,
      type: file.type,
      updatedAt: new Date().toISOString(),
    });
    await refreshProofMap();
    renderCards();
  } catch {
    alert("Не удалось сохранить доказательство. Проверьте доступность хранилища браузера.");
  }
}

async function removeExerciseProof(exerciseId) {
  try {
    await deleteVideoProof(exerciseId);
    updateExerciseProofMeta(exerciseId, null);

    state = {
      ...state,
      plan: state.plan.map((item) => (item.id === exerciseId ? { ...item, done: false } : item)),
    };
    saveAppData(state);

    await refreshProofMap();
    renderCards();
    renderProgress();
  } catch {
    alert("Не удалось удалить доказательство.");
  }
}

function renderCards() {
  const canEdit = auth?.role !== "teacher";

  const cardsHtml = state.plan
    .map((exercise) => {
      const mistakes = Array.isArray(exercise.technique?.mistakes)
        ? exercise.technique.mistakes.join("; ")
        : exercise.technique?.mistakes ?? "-";
      const statusClass = exercise.done ? "status-done" : "status-pending";
      const statusLabel = exercise.done ? "Выполнено" : "Не выполнено";
      const actionLabel = exercise.done ? "Снять отметку" : "Отметить упражнение как выполненное";
      const proof = proofMap.get(exercise.id);
      const proofStatus = proof
        ? `Загружено: ${escapeHtml(proof.name)} (${formatMb(proof.size)} МБ)`
        : "Фото/видео не загружено";

      return `
        <article class="exercise-card">
          <img class="exercise-media" src="${escapeHtml(exercise.gif)}" alt="Техника: ${escapeHtml(exercise.name)}" loading="lazy" decoding="async" fetchpriority="low" />
          <div class="card-content">
            <div class="exercise-header">
              <h3 class="exercise-title">${escapeHtml(exercise.name)}</h3>
              <span class="badge ${statusClass}">${statusLabel}</span>
            </div>

            <div class="exercise-load">
              <span class="pill">Подходы: ${exercise.sets}</span>
              <span class="pill">Повторения: ${exercise.reps} ${escapeHtml(exercise.unit)}</span>
            </div>

            <p class="detail"><b>Положение тела:</b> ${escapeHtml(exercise.technique?.body ?? "-")}</p>
            <p class="detail"><b>Положение рук и ног:</b> ${escapeHtml(exercise.technique?.limbs ?? "-")}</p>
            <p class="detail"><b>Дыхание:</b> ${escapeHtml(exercise.technique?.breathing ?? "-")}</p>
            <p class="detail"><b>Частые ошибки:</b> ${escapeHtml(mistakes)}</p>
            <p class="detail"><b>Безопасность:</b> ${escapeHtml(exercise.safety ?? "-")}</p>

            <div class="video-proof-box hide-on-print">
              <label class="video-proof-label">Фото или видео-доказательство сдачи</label>
              ${
                canEdit
                  ? `<input type="file" accept="image/*,video/*" data-action="upload-proof" data-id="${escapeHtml(exercise.id)}" />`
                  : `<p class="detail"><b>Режим:</b> преподаватель (загрузка студентом)</p>`
              }
              <p class="detail"><b>Статус:</b> ${proofStatus}</p>
              ${renderProofPreview(proof)}
              ${proof && canEdit ? `<button class="btn btn-neutral" type="button" data-action="remove-proof" data-id="${escapeHtml(exercise.id)}">Удалить доказательство</button>` : ""}
            </div>

            <div class="card-actions hide-on-print">
              ${
                canEdit
                  ? `<button class="btn btn-primary" type="button" data-action="toggle-done" data-id="${escapeHtml(exercise.id)}">${actionLabel}</button>`
                  : `<span class="badge badge-warning">Изменение статуса доступно студенту</span>`
              }
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  cardsContainer.innerHTML = cardsHtml;
}

function renderProgress() {
  const progress = getProgress(state.plan);
  progressValue.style.width = `${progress.percent}%`;
  progressText.textContent = `${progress.percent}% выполнено`;
  progressCount.textContent = `${progress.completed}/${progress.total}`;
}

function toggleExerciseDone(exerciseId) {
  const target = state.plan.find((item) => item.id === exerciseId);
  if (!target) {
    return;
  }

  const hasProof = proofMap.has(exerciseId);
  if (!target.done && !hasProof) {
    alert("Нельзя отметить выполнение без фото или видео-доказательства.");
    return;
  }

  state = {
    ...state,
    plan: state.plan.map((item) => (item.id === exerciseId ? { ...item, done: !item.done } : item)),
  };

  saveAppData(state);
  renderCards();
  renderProgress();
}

function updateExerciseProofMeta(exerciseId, proofMeta) {
  state = {
    ...state,
    plan: state.plan.map((item) => (item.id === exerciseId ? { ...item, videoProof: proofMeta } : item)),
  };
  saveAppData(state);
}

async function refreshProofMap() {
  revokeProofUrls();
  proofMap = new Map();

  try {
    const records = await getAllVideoProofs();
    records.forEach((item) => {
      if (!item?.exerciseId || !item.blob) {
        return;
      }

      const url = URL.createObjectURL(item.blob);
      proofUrls.push(url);
      proofMap.set(item.exerciseId, {
        name: item.name,
        size: item.size,
        type: item.type,
        updatedAt: item.updatedAt,
        url,
      });
    });
  } catch {
    proofMap = new Map();
  }
}

function renderProofPreview(proof) {
  if (!proof) {
    return "";
  }

  if (proof.type.startsWith("image/")) {
    return `<img class="proof-image" src="${proof.url}" alt="Фото-доказательство" loading="lazy" />`;
  }

  if (proof.type.startsWith("video/")) {
    return `<video class="proof-video" src="${proof.url}" controls preload="metadata"></video>`;
  }

  return `<p class="detail">Формат файла: ${escapeHtml(proof.type || "неизвестно")}</p>`;
}

function revokeProofUrls() {
  proofUrls.forEach((url) => URL.revokeObjectURL(url));
  proofUrls = [];
}

function formatMb(size) {
  return (size / (1024 * 1024)).toFixed(1);
}

function isAllowedProofType(type) {
  return type.startsWith("video/") || type.startsWith("image/");
}
