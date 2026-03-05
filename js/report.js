import { getAuth } from "./auth.js";
import { escapeHtml, formatDate, getAppData, getProgress, normalizeAppData, saveAppData } from "./storage.js";
import { getAllVideoProofs } from "./video-store.js";

const reportSubtitle = document.querySelector("#reportSubtitle");
const reportMeta = document.querySelector("#reportMeta");
const reportTableWrap = document.querySelector("#reportTableWrap");
const videoProofWrap = document.querySelector("#videoProofWrap");
const teacherForm = document.querySelector("#teacher-confirm-form");
const teacherStatus = document.querySelector("#teacherStatus");
const downloadPdfBtn = document.querySelector("#downloadPdfBtn");

const auth = getAuth();
const isTeacher = auth?.role === "teacher";

let state = normalizeAppData(getAppData());
let proofMap = new Map();
let proofUrls = [];

init();

async function init() {
  if (!state.student) {
    reportMeta.innerHTML = `<div class="empty-state">Нет данных для отчёта. <a href="form.html"><b>Заполнить форму</b></a></div>`;
    if (teacherForm) {
      teacherForm.style.display = "none";
    }
    downloadPdfBtn.disabled = true;
    return;
  }

  await refreshProofMap();
  renderReport();
  renderTeacherStatus();

  if (isTeacher && teacherForm) {
    hydrateTeacherForm();
    teacherForm.addEventListener("submit", handleTeacherConfirm);
  } else if (teacherForm) {
    teacherForm.style.display = "none";
  }

  downloadPdfBtn.addEventListener("click", handlePdfDownload);
  window.addEventListener("beforeunload", revokeProofUrls);
}

function renderReport() {
  const { student, level, plan } = state;
  const progress = getProgress(plan);

  reportSubtitle.textContent = `${student.fullName}, группа ${student.group}. Выполнено: ${progress.percent}% (${progress.completed}/${progress.total}).`;

  reportMeta.innerHTML = `
    <div class="metrics">
      <div class="metric"><strong>${escapeHtml(student.teacher)}</strong><span>Преподаватель</span></div>
      <div class="metric"><strong>${student.score}</strong><span>Баллы студента</span></div>
      <div class="metric"><strong>${student.missedClasses}</strong><span>Пропущено занятий</span></div>
      <div class="metric"><strong>${escapeHtml(level?.title ?? "-")}</strong><span>Уровень нагрузки</span></div>
    </div>
    <div style="margin-top: 12px;">
      ${buildConfirmationBadge()}
    </div>
  `;

  if (!plan.length) {
    reportTableWrap.innerHTML = `<div class="empty-state">Список упражнений пуст. Для генерации перейдите на страницу ввода.</div>`;
    videoProofWrap.innerHTML = "";
    return;
  }

  const rows = plan
    .map(
      (item, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(item.name)}</td>
        <td>${item.sets}</td>
        <td>${item.reps} ${escapeHtml(item.unit)}</td>
        <td>${item.done ? "Выполнено" : "Не выполнено"}</td>
      </tr>
    `,
    )
    .join("");

  reportTableWrap.innerHTML = `
    <table class="table">
      <thead>
        <tr>
          <th>#</th>
          <th>Упражнение</th>
          <th>Подходы</th>
          <th>Повторения</th>
          <th>Статус</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;

  renderVideoProofs(plan);
}

function renderVideoProofs(plan) {
  const cards = plan
    .map((exercise) => {
      const proof = proofMap.get(exercise.id);
      return `
        <article class="proof-card">
          <h3>${escapeHtml(exercise.name)}</h3>
          <p class="detail"><b>Статус:</b> ${proof ? "Видео загружено" : "Видео отсутствует"}</p>
          ${proof ? `<p class="detail"><b>Файл:</b> ${escapeHtml(proof.name)} (${formatMb(proof.size)} МБ)</p>` : ""}
          ${proof ? `<video class="proof-video" src="${proof.url}" controls preload="metadata"></video>` : ""}
        </article>
      `;
    })
    .join("");

  videoProofWrap.innerHTML = `
    <h2 class="section-title" style="margin-top: 18px;">Видео-доказательства выполнения</h2>
    <p class="section-subtitle">Студент загружает видео по каждому упражнению, преподаватель проверяет при подтверждении.</p>
    <div class="proof-grid">${cards}</div>
  `;
}

function hydrateTeacherForm() {
  const today = new Date().toISOString().slice(0, 10);
  const confirmTeacher = document.querySelector("#confirmTeacher");
  const confirmDate = document.querySelector("#confirmDate");
  const confirmComment = document.querySelector("#confirmComment");
  const confirmCheck = document.querySelector("#confirmCheck");

  confirmTeacher.value = state.confirmation?.teacher ?? state.student.teacher ?? "";
  confirmDate.value = state.confirmation?.date ?? today;
  confirmComment.value = state.confirmation?.comment ?? "";
  confirmCheck.value = state.confirmation?.status ?? "";
}

function handleTeacherConfirm(event) {
  event.preventDefault();
  if (!isTeacher || !teacherForm.reportValidity()) {
    return;
  }

  const teacher = document.querySelector("#confirmTeacher").value.trim();
  const date = document.querySelector("#confirmDate").value;
  const comment = document.querySelector("#confirmComment").value.trim();
  const status = document.querySelector("#confirmCheck").value;

  state.confirmation = {
    teacher,
    date,
    comment,
    status,
    savedAt: new Date().toISOString(),
  };

  saveAppData(state);
  renderReport();
  renderTeacherStatus();
}

function renderTeacherStatus() {
  if (!teacherStatus) {
    return;
  }

  if (!state.confirmation) {
    teacherStatus.innerHTML = `<span class="badge badge-warning">Ожидает подтверждения преподавателя</span>`;
    return;
  }

  const isConfirmed = state.confirmation.status === "confirmed";
  teacherStatus.innerHTML = `
    <span class="badge ${isConfirmed ? "badge-success" : "badge-warning"}">
      ${isConfirmed ? "Подтверждено преподавателем" : "Требуется доработка"}
    </span>
    <p class="detail" style="margin-top: 10px;"><b>Преподаватель:</b> ${escapeHtml(state.confirmation.teacher)} | <b>Дата:</b> ${formatDate(state.confirmation.date)}</p>
    <p class="detail"><b>Комментарий:</b> ${escapeHtml(state.confirmation.comment || "Без комментария")}</p>
  `;
}

function buildConfirmationBadge() {
  if (!state.confirmation) {
    return '<span class="badge badge-warning">Статус: не подтверждено</span>';
  }

  if (state.confirmation.status === "confirmed") {
    return '<span class="badge badge-success">Статус: подтверждено преподавателем</span>';
  }

  return '<span class="badge badge-warning">Статус: требуется доработка</span>';
}

function handlePdfDownload() {
  const canUseJsPdf = Boolean(window.jspdf?.jsPDF);
  if (!canUseJsPdf || containsCyrillic(state)) {
    window.print();
    return;
  }

  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    const progress = getProgress(state.plan);
    const uploadedVideos = proofMap.size;

    doc.setFontSize(16);
    doc.text("SportMakeup Report", 14, 18);
    doc.setFontSize(11);
    doc.text(`Student: ${state.student.fullName}`, 14, 28);
    doc.text(`Group: ${state.student.group}`, 14, 35);
    doc.text(`Teacher: ${state.student.teacher}`, 14, 42);
    doc.text(`Progress: ${progress.percent}% (${progress.completed}/${progress.total})`, 14, 49);
    doc.text(`Video proofs: ${uploadedVideos}`, 14, 56);

    let y = 68;
    state.plan.forEach((item, idx) => {
      const hasVideo = proofMap.has(item.id) ? "video" : "no video";
      doc.text(
        `${idx + 1}. ${item.name} | ${item.sets} sets | ${item.reps} ${item.unit} | ${item.done ? "done" : "pending"} | ${hasVideo}`,
        14,
        y,
      );
      y += 7;
      if (y > 280) {
        doc.addPage();
        y = 20;
      }
    });

    doc.save(`sport-makeup-report-${state.student.group}.pdf`);
  } catch {
    window.print();
  }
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

function revokeProofUrls() {
  proofUrls.forEach((url) => URL.revokeObjectURL(url));
  proofUrls = [];
}

function formatMb(size) {
  return (size / (1024 * 1024)).toFixed(1);
}

function containsCyrillic(value) {
  return /[\u0400-\u04FF]/u.test(JSON.stringify(value));
}
