/* -------------------------------------------------------------------------
   Motor del simulacro. Es agnóstico del examen: todo lo que necesita llega
   en el JSON embebido por la página (#exam-payload), así que sirve igual
   para AWS, Azure o cualquier certificación que se añada en el futuro.
   ------------------------------------------------------------------------- */

interface Option {
  key: string;
  text: string;
}

interface Question {
  id: string;
  type: 'single' | 'multiple';
  difficulty: string;
  domain: string;
  topics: string[];
  stem: string;
  options: Option[];
  correct: string[];
  explanation: string;
  distractors: Record<string, string>;
  references: { label: string; url: string }[];
}

interface Payload {
  slug: string;
  exam: {
    title: string;
    code: string;
    passingPercent: number;
    durationMinutes: number;
    officialQuestionCount: number;
  };
  questions: Question[];
  secondsPerQuestion: number;
}

type Mode = 'tiempo' | 'libre';

interface Attempt {
  slug: string;
  mode: Mode;
  ids: string[];
  optionOrder: Record<string, string[]>;
  answers: Record<string, string[]>;
  flagged: string[];
  revealed: string[];
  current: number;
  startedAt: number;
  limitMs: number;
  finished: boolean;
  finishedAt?: number;
  elapsedMs?: number;
  /** El intento ya se guardó en el historial (evita duplicados al recargar). */
  recorded?: boolean;
}

const metaEl = document.getElementById('exam-meta');
if (!metaEl?.textContent) throw new Error('Faltan los metadatos del examen.');
const meta: Omit<Payload, 'questions'> = JSON.parse(metaEl.textContent);

/** Se completa con el banco descargado antes del primer render. */
let payload: Payload;
let byId = new Map<string, Question>();

const ATTEMPT_KEY = `certificame:attempt:${meta.slug}`;
const HISTORY_KEY = `certificame:history:${meta.slug}`;
const EXAM_URL = `/examenes/${meta.slug}`;

async function loadQuestions(): Promise<boolean> {
  try {
    const response = await fetch(`/examenes/${meta.slug}/preguntas.json`);
    if (!response.ok) throw new Error(String(response.status));
    const data = (await response.json()) as { questions: Question[] };
    payload = { ...meta, questions: data.questions };
    byId = new Map(data.questions.map((question) => [question.id, question]));
    return true;
  } catch {
    el.counter.textContent = 'No se pudieron cargar las preguntas';
    el.navigator.hidden = true;
    el.question.innerHTML = `
      <div class="card">
        <h2 style="font-size:1.1rem">No se pudieron cargar las preguntas</h2>
        <p class="muted">Comprueba tu conexión y vuelve a intentarlo.</p>
        <div class="quiz-actions">
          <button class="btn btn--primary btn--sm" onclick="location.reload()">Reintentar</button>
          <a class="btn btn--ghost btn--sm" href="${EXAM_URL}">Volver al examen</a>
        </div>
      </div>`;
    return false;
  }
}

const el = {
  bar: document.getElementById('quiz-bar') as HTMLElement,
  modeChip: document.getElementById('mode-chip') as HTMLElement,
  counter: document.getElementById('counter') as HTMLElement,
  timer: document.getElementById('timer') as HTMLElement,
  progress: document.getElementById('progress') as HTMLElement,
  question: document.getElementById('question-host') as HTMLElement,
  navigator: document.getElementById('navigator-host') as HTMLElement,
  results: document.getElementById('results-host') as HTMLElement,
  shell: document.getElementById('quiz-shell') as HTMLElement,
};

/* ------------------------------------------------------------------ utils */

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sameSet(a: string[], b: string[]): boolean {
  return a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] as string,
  );
}

/* ------------------------------------------------------------- estado */

let attempt: Attempt;
let ticker: number | undefined;
/** Salida intencionada: desactiva el aviso de "vas a perder el progreso". */
let allowLeave = false;

function save() {
  sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify(attempt));
}

function createAttempt(mode: Mode, ids: string[]): Attempt {
  const optionOrder: Record<string, string[]> = {};
  for (const id of ids) {
    const question = byId.get(id);
    if (question) optionOrder[id] = shuffle(question.options.map((option) => option.key));
  }
  return {
    slug: payload.slug,
    mode,
    ids,
    optionOrder,
    answers: {},
    flagged: [],
    revealed: [],
    current: 0,
    startedAt: Date.now(),
    limitMs: ids.length * payload.secondsPerQuestion * 1000,
    finished: false,
  };
}

function pickQuestions(count: number, domain: string | null): string[] {
  let pool = payload.questions;
  if (domain) pool = pool.filter((question) => question.domain === domain);
  if (pool.length === 0) pool = payload.questions;
  return shuffle(pool.map((question) => question.id)).slice(0, Math.min(count, pool.length));
}

async function boot() {
  if (!(await loadQuestions())) return;

  const params = new URLSearchParams(location.search);
  const stored = sessionStorage.getItem(ATTEMPT_KEY);

  if (params.has('modo') || params.has('repaso')) {
    const mode: Mode = params.get('modo') === 'libre' ? 'libre' : 'tiempo';
    const repaso = params.get('repaso');
    const ids = repaso
      ? repaso.split(',').filter((id) => byId.has(id))
      : pickQuestions(Number(params.get('n')) || payload.questions.length, params.get('dominio'));
    if (ids.length === 0) {
      location.replace(EXAM_URL);
      return;
    }
    attempt = createAttempt(mode, ids);
    save();
    history.replaceState(null, '', location.pathname);
  } else if (stored) {
    try {
      const parsed = JSON.parse(stored) as Attempt;
      attempt = parsed.slug === payload.slug && parsed.ids.every((id) => byId.has(id))
        ? parsed
        : createAttempt('tiempo', pickQuestions(payload.questions.length, null));
    } catch {
      location.replace(EXAM_URL);
      return;
    }
  } else {
    location.replace(EXAM_URL);
    return;
  }

  if (attempt.finished) {
    renderResults();
  } else {
    renderAll();
    startTicker();
  }
}

/* ------------------------------------------------------------- cronómetro */

function remainingMs(): number {
  return attempt.startedAt + attempt.limitMs - Date.now();
}

function startTicker() {
  stopTicker();
  if (attempt.mode !== 'tiempo') {
    el.timer.hidden = true;
    return;
  }
  el.timer.hidden = false;
  const tick = () => {
    const remaining = remainingMs();
    el.timer.textContent = formatClock(remaining);
    el.timer.classList.toggle('is-warning', remaining <= 300_000 && remaining > 60_000);
    el.timer.classList.toggle('is-critical', remaining <= 60_000);
    if (remaining <= 0) finish(true);
  };
  tick();
  ticker = window.setInterval(tick, 1000);
}

function stopTicker() {
  if (ticker) window.clearInterval(ticker);
  ticker = undefined;
}

/* ------------------------------------------------------------- navegación */

function goTo(index: number) {
  attempt.current = Math.max(0, Math.min(attempt.ids.length - 1, index));
  save();
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toggleAnswer(questionId: string, key: string) {
  const question = byId.get(questionId)!;
  const current = attempt.answers[questionId] ?? [];
  if (question.correct.length === 1) {
    attempt.answers[questionId] = [key];
  } else {
    attempt.answers[questionId] = current.includes(key)
      ? current.filter((item) => item !== key)
      : [...current, key];
  }
  if (attempt.answers[questionId].length === 0) delete attempt.answers[questionId];
  save();

  // El repintado destruye el DOM: si se respondió con el teclado, hay que
  // devolver el foco a la misma opción para no perder el hilo de navegación.
  const keepFocus = (document.activeElement as HTMLElement | null)?.closest('.options') != null;
  renderAll();
  if (keepFocus) {
    el.question.querySelector<HTMLInputElement>(`.option[data-key="${CSS.escape(key)}"] input`)?.focus();
  }
}

/* ------------------------------------------------------------- render */

function renderAll() {
  renderBar();
  renderQuestion();
  renderNavigator();
}

function renderBar() {
  const answered = Object.keys(attempt.answers).length;
  el.modeChip.textContent = attempt.mode === 'tiempo' ? 'Modo examen' : 'Modo libre';
  el.counter.textContent = `Pregunta ${attempt.current + 1} de ${attempt.ids.length} · ${answered} respondidas`;
  (el.progress.firstElementChild as HTMLElement).style.width = `${(answered / attempt.ids.length) * 100}%`;
}

function renderQuestion() {
  const id = attempt.ids[attempt.current];
  const question = byId.get(id)!;
  const selected = attempt.answers[id] ?? [];
  const revealed = attempt.revealed.includes(id);
  const order = attempt.optionOrder[id] ?? question.options.map((option) => option.key);
  const optionsByKey = new Map(question.options.map((option) => [option.key, option]));
  const flagged = attempt.flagged.includes(id);
  const multi = question.correct.length > 1;

  const optionsHtml = order
    .map((key, index) => {
      const option = optionsByKey.get(key);
      if (!option) return '';
      const isSelected = selected.includes(key);
      const isCorrect = question.correct.includes(key);
      const classes = ['option'];
      if (revealed) {
        classes.push('is-locked');
        if (isCorrect) classes.push('is-correct');
        else if (isSelected) classes.push('is-wrong');
      }
      const letter = String.fromCharCode(65 + index);
      return `
        <label class="${classes.join(' ')}" data-key="${key}">
          <input type="${multi ? 'checkbox' : 'radio'}" name="opt" value="${key}" ${isSelected ? 'checked' : ''} ${revealed ? 'disabled' : ''} />
          <span class="key">${letter}</span>
          <span>${escapeHtml(option.text)}</span>
        </label>`;
    })
    .join('');

  el.question.innerHTML = `
    <article class="card question-card">
      <div class="question-head">
        <span class="chip chip--accent">${attempt.current + 1} / ${attempt.ids.length}</span>
        <span class="chip">${escapeHtml(question.domain)}</span>
        <span class="chip">Dificultad ${escapeHtml(question.difficulty)}</span>
        ${multi ? `<span class="chip chip--accent">Elige ${question.correct.length}</span>` : ''}
        ${flagged ? '<span class="chip" style="border-color:var(--warn);color:var(--warn)">Marcada</span>' : ''}
      </div>

      <div class="question-stem">${escapeHtml(question.stem)}</div>

      <div class="options" id="options">${optionsHtml}</div>

      ${revealed ? explanationHtml(question, selected) : ''}

      <div class="quiz-actions">
        <button class="btn btn--ghost btn--sm" data-action="prev" data-hotkey="p" ${attempt.current === 0 ? 'disabled' : ''}>← Anterior</button>
        <button class="btn btn--ghost btn--sm" data-action="flag" data-hotkey="m">${flagged ? 'Quitar marca' : 'Marcar para revisar'}</button>
        ${
          attempt.mode === 'libre' && !revealed
            ? `<button class="btn btn--sm" data-action="check" data-hotkey="v" ${selected.length === 0 ? 'disabled' : ''}>Comprobar respuesta</button>`
            : ''
        }
        <span class="spacer"></span>
        ${
          attempt.current === attempt.ids.length - 1
            ? '<button class="btn btn--primary btn--sm" data-action="finish" data-hotkey="x">Finalizar y corregir</button>'
            : '<button class="btn btn--primary btn--sm" data-action="next" data-hotkey="n">Siguiente →</button>'
        }
      </div>
    </article>`;

  // Se escucha el input real, no el clic en la etiqueta: la etiqueta reenvía su
  // activación al input y el mismo clic llegaría dos veces, anulándose en las
  // preguntas de respuesta múltiple. Además así funciona el teclado sin más código.
  el.question.querySelectorAll<HTMLInputElement>('.option input').forEach((input) => {
    input.addEventListener('change', () => toggleAnswer(id, input.value));
  });

  el.question.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((button) => {
    button.addEventListener('click', () => {
      switch (button.dataset.action) {
        case 'prev':
          goTo(attempt.current - 1);
          break;
        case 'next':
          goTo(attempt.current + 1);
          break;
        case 'flag':
          attempt.flagged = flagged
            ? attempt.flagged.filter((item) => item !== id)
            : [...attempt.flagged, id];
          save();
          renderAll();
          break;
        case 'check':
          attempt.revealed = [...attempt.revealed, id];
          save();
          renderAll();
          break;
        case 'finish':
          confirmFinish();
          break;
      }
    });
  });
}

function explanationHtml(question: Question, selected: string[]): string {
  const ok = sameSet(selected, question.correct);
  const letterOf = (key: string) => {
    const order = attempt.optionOrder[question.id] ?? question.options.map((option) => option.key);
    const index = order.indexOf(key);
    return index >= 0 ? String.fromCharCode(65 + index) : key;
  };
  const wrongChosen = selected.filter((key) => !question.correct.includes(key));
  const otherWrong = question.options
    .map((option) => option.key)
    .filter((key) => !question.correct.includes(key) && !selected.includes(key));

  const listFor = (keys: string[]) =>
    keys
      .filter((key) => question.distractors[key])
      .map((key) => `<li><b>${letterOf(key)}.</b> ${escapeHtml(question.distractors[key])}</li>`)
      .join('');

  const chosenList = listFor(wrongChosen);
  const restList = listFor(otherWrong);

  return `
    <div class="explain">
      <div>
        <h4>${ok ? '✓ Respuesta correcta' : '✕ Respuesta incorrecta'} · la solución es ${question.correct.map(letterOf).sort().join(' y ')}</h4>
        <p>${escapeHtml(question.explanation)}</p>
      </div>
      ${
        chosenList
          ? `<div><h4>Por qué falla lo que elegiste</h4><ul>${chosenList}</ul></div>`
          : ''
      }
      ${restList ? `<div><h4>Por qué fallan las demás opciones</h4><ul>${restList}</ul></div>` : ''}
      ${
        question.references.length
          ? `<div class="refs">${question.references
              .map(
                (reference) =>
                  `<a href="${escapeHtml(reference.url)}" target="_blank" rel="noreferrer noopener">↗ ${escapeHtml(reference.label)}</a>`,
              )
              .join('')}</div>`
          : ''
      }
      ${question.topics.length ? `<div class="small dim">Temas: ${question.topics.map(escapeHtml).join(' · ')}</div>` : ''}
    </div>`;
}

function renderNavigator() {
  const dots = attempt.ids
    .map((id, index) => {
      const classes = ['nav-dot'];
      if (attempt.answers[id]) classes.push('is-answered');
      if (attempt.flagged.includes(id)) classes.push('is-flagged');
      if (index === attempt.current) classes.push('is-current');
      if (attempt.revealed.includes(id)) {
        classes.push(sameSet(attempt.answers[id] ?? [], byId.get(id)!.correct) ? 'is-correct' : 'is-wrong');
      }
      return `<button class="${classes.join(' ')}" data-index="${index}" title="Pregunta ${index + 1}">${index + 1}</button>`;
    })
    .join('');

  el.navigator.innerHTML = `
    <div class="card navigator">
      <h3 style="font-size:0.95rem;margin:0">Navegación</h3>
      <div class="nav-grid">${dots}</div>
      <div class="legend">
        <span><i class="a"></i> Respondida</span>
        <span><i class="f"></i> Marcada para revisar</span>
      </div>
      <button class="btn btn--primary btn--sm" data-action="finish-side" data-hotkey="x">Finalizar y corregir</button>
      <button class="btn btn--ghost btn--sm" data-action="exit" data-hotkey="q">Abandonar</button>
    </div>`;

  el.navigator.querySelectorAll<HTMLButtonElement>('.nav-dot').forEach((dot) => {
    dot.addEventListener('click', () => goTo(Number(dot.dataset.index)));
  });
  el.navigator.querySelector('[data-action="finish-side"]')?.addEventListener('click', confirmFinish);
  el.navigator.querySelector('[data-action="exit"]')?.addEventListener('click', () => {
    if (confirm('¿Salir del simulacro? Se perderá el progreso de este intento.')) {
      allowLeave = true;
      sessionStorage.removeItem(ATTEMPT_KEY);
      location.href = EXAM_URL;
    }
  });
}

/* ------------------------------------------------------------- resultados */

function confirmFinish() {
  const unanswered = attempt.ids.length - Object.keys(attempt.answers).length;
  const message = unanswered
    ? `Quedan ${unanswered} preguntas sin responder y contarán como falladas. ¿Finalizar igualmente?`
    : '¿Finalizar y ver la corrección?';
  if (confirm(message)) finish(false);
}

function finish(byTimeout: boolean) {
  stopTicker();
  attempt.finished = true;
  attempt.finishedAt = Date.now();
  attempt.elapsedMs = attempt.finishedAt - attempt.startedAt;
  save();
  renderResults(byTimeout);
}

function grade() {
  const rows = attempt.ids.map((id) => {
    const question = byId.get(id)!;
    const selected = attempt.answers[id] ?? [];
    return { id, question, selected, ok: selected.length > 0 && sameSet(selected, question.correct) };
  });
  const correct = rows.filter((row) => row.ok).length;
  const percent = Math.round((correct / rows.length) * 100);
  return { rows, correct, percent, passed: percent >= payload.exam.passingPercent };
}

function saveHistory(result: ReturnType<typeof grade>) {
  if (attempt.recorded) return;
  attempt.recorded = true;
  save();
  try {
    const previous = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
    const entries = Array.isArray(previous) ? previous : [];
    entries.unshift({
      at: attempt.finishedAt ?? Date.now(),
      mode: attempt.mode,
      total: attempt.ids.length,
      correct: result.correct,
      percent: result.percent,
      elapsedMs: attempt.elapsedMs ?? 0,
    });
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 30)));
  } catch {
    /* el historial es opcional: si el almacenamiento falla, no bloqueamos el resultado */
  }
}

function renderResults(byTimeout = false) {
  const result = grade();
  saveHistory(result);
  el.shell.hidden = true;
  el.bar.hidden = true;
  el.results.hidden = false;

  const byDomain = new Map<string, { total: number; correct: number }>();
  for (const row of result.rows) {
    const bucket = byDomain.get(row.question.domain) ?? { total: 0, correct: 0 };
    bucket.total += 1;
    if (row.ok) bucket.correct += 1;
    byDomain.set(row.question.domain, bucket);
  }

  const wrongIds = result.rows.filter((row) => !row.ok).map((row) => row.id);
  const unanswered = result.rows.filter((row) => row.selected.length === 0).length;

  el.results.innerHTML = `
    ${byTimeout ? '<p class="chip chip--bad" style="margin-bottom:1rem">Se agotó el tiempo: el intento se entregó automáticamente</p>' : ''}
    <section class="card score-hero">
      <div class="score-ring" style="--p:${result.percent};--ring-color:${result.passed ? 'var(--ok)' : 'var(--bad)'}">
        <div><b>${result.percent}%</b><span>${result.correct}/${result.rows.length}</span></div>
      </div>
      <div>
        <h1 style="margin-bottom:0.35rem">${result.passed ? 'Aprobado' : 'No superado'}</h1>
        <p class="muted" style="margin-bottom:1.1rem">
          Nota de corte estimada del examen: <b>${payload.exam.passingPercent}%</b>.
          ${result.passed ? 'Buen trabajo: repasa igualmente los fallos de abajo.' : 'Revisa las justificaciones de cada fallo antes de repetir.'}
        </p>
        <div class="result-stats">
          <div><span>Aciertos</span><b>${result.correct}</b></div>
          <div><span>Fallos</span><b>${result.rows.length - result.correct}</b></div>
          <div><span>Sin responder</span><b>${unanswered}</b></div>
          <div><span>Tiempo</span><b>${formatClock(attempt.elapsedMs ?? 0)}</b></div>
        </div>
      </div>
    </section>

    <section class="card" style="margin-top:1.25rem">
      <h2 style="font-size:1.1rem">Rendimiento por dominio</h2>
      <ul class="domain-list">
        ${[...byDomain.entries()]
          .map(([name, bucket]) => {
            const percent = Math.round((bucket.correct / bucket.total) * 100);
            return `<li>
              <div class="domain-head"><span>${escapeHtml(name)}</span><span>${bucket.correct}/${bucket.total} · ${percent}%</span></div>
              <div class="bar"><i style="width:${percent}%;background:${percent >= payload.exam.passingPercent ? 'var(--ok)' : 'var(--bad)'}"></i></div>
            </li>`;
          })
          .join('')}
      </ul>
    </section>

    <section style="margin-top:1.5rem">
      <div class="filters" style="margin-bottom:1rem">
        <h2 style="font-size:1.1rem;margin:0;flex:1">Revisión razonada</h2>
        <button class="btn btn--sm" data-filter="wrong" data-hotkey="1">Solo falladas (${wrongIds.length})</button>
        <button class="btn btn--ghost btn--sm" data-filter="flagged" data-hotkey="2">Marcadas (${attempt.flagged.length})</button>
        <button class="btn btn--ghost btn--sm" data-filter="all" data-hotkey="3">Todas (${result.rows.length})</button>
      </div>
      <div id="review-list"></div>
    </section>

    <div class="quiz-actions" style="margin-top:1.75rem">
      ${
        wrongIds.length
          ? `<a class="btn btn--primary" href="/examenes/${payload.slug}/simulacro?modo=libre&repaso=${wrongIds.join(',')}" data-hotkey="r">Repasar las ${wrongIds.length} falladas</a>`
          : ''
      }
      <a class="btn" href="${EXAM_URL}">Nuevo simulacro</a>
      <a class="btn btn--ghost" href="/">Otros exámenes</a>
    </div>`;

  const list = el.results.querySelector('#review-list') as HTMLElement;

  const renderList = (filter: 'wrong' | 'flagged' | 'all') => {
    const rows = result.rows.filter((row) => {
      if (filter === 'wrong') return !row.ok;
      if (filter === 'flagged') return attempt.flagged.includes(row.id);
      return true;
    });

    if (rows.length === 0) {
      list.innerHTML = '<p class="muted">No hay preguntas en esta vista.</p>';
      return;
    }

    list.innerHTML = rows
      .map((row) => {
        const index = attempt.ids.indexOf(row.id) + 1;
        const open = filter === 'wrong' || !row.ok;
        return `
          <div class="review-item">
            <button class="review-head" data-target="body-${row.id}" aria-expanded="${open}">
              <span class="idx">#${index}</span>
              <span class="chip ${row.ok ? 'chip--ok' : 'chip--bad'}">${row.ok ? 'Acierto' : 'Fallo'}</span>
              <span class="title">${escapeHtml(row.question.stem.split('\n')[0].slice(0, 140))}${row.question.stem.length > 140 ? '…' : ''}</span>
              <span class="dim small">${escapeHtml(row.question.domain)}</span>
            </button>
            <div class="review-body" id="body-${row.id}" ${open ? '' : 'hidden'}>
              <div class="question-stem" style="margin:1rem 0">${escapeHtml(row.question.stem)}</div>
              <div class="options">
                ${(attempt.optionOrder[row.id] ?? row.question.options.map((option) => option.key))
                  .map((key, position) => {
                    const option = row.question.options.find((item) => item.key === key)!;
                    const isCorrect = row.question.correct.includes(key);
                    const isSelected = row.selected.includes(key);
                    const classes = ['option', 'is-locked'];
                    if (isCorrect) classes.push('is-correct');
                    else if (isSelected) classes.push('is-wrong');
                    return `<div class="${classes.join(' ')}">
                      <span class="key">${String.fromCharCode(65 + position)}</span>
                      <span>${escapeHtml(option.text)}${isSelected ? ' <span class="chip">tu respuesta</span>' : ''}</span>
                    </div>`;
                  })
                  .join('')}
              </div>
              ${explanationHtml(row.question, row.selected)}
            </div>
          </div>`;
      })
      .join('');

    list.querySelectorAll<HTMLButtonElement>('.review-head').forEach((head) => {
      head.addEventListener('click', () => {
        const body = document.getElementById(head.dataset.target!) as HTMLElement;
        body.hidden = !body.hidden;
        head.setAttribute('aria-expanded', String(!body.hidden));
      });
    });
  };

  el.results.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      el.results.querySelectorAll('[data-filter]').forEach((other) => other.classList.add('btn--ghost'));
      button.classList.remove('btn--ghost');
      renderList(button.dataset.filter as 'wrong' | 'flagged' | 'all');
    });
  });

  renderList(wrongIds.length ? 'wrong' : 'all');
  allowLeave = true;
  window.scrollTo({ top: 0 });
}

/* ------------------------------------------------------------- atajos */

document.addEventListener('keydown', (event) => {
  if (!attempt || attempt.finished || event.metaKey || event.ctrlKey || event.altKey) return;
  const id = attempt.ids[attempt.current];
  const order = attempt.optionOrder[id] ?? [];
  const key = event.key.toLowerCase();

  if (/^[1-9]$/.test(key)) {
    const index = Number(key) - 1;
    if (index < order.length && !attempt.revealed.includes(id)) {
      event.preventDefault();
      toggleAnswer(id, order[index]);
    }
    return;
  }
  if (/^[a-f]$/.test(key)) {
    const index = key.charCodeAt(0) - 97;
    if (index < order.length && !attempt.revealed.includes(id)) {
      event.preventDefault();
      toggleAnswer(id, order[index]);
    }
    return;
  }
  // Dentro del grupo de opciones las flechas pertenecen a los radios.
  if ((event.target as HTMLElement | null)?.closest('.options')) return;
  if (event.key === 'ArrowRight') goTo(attempt.current + 1);
  if (event.key === 'ArrowLeft') goTo(attempt.current - 1);
});

window.addEventListener('beforeunload', (event) => {
  if (attempt && !attempt.finished && !allowLeave && Object.keys(attempt.answers).length > 0) {
    event.preventDefault();
    event.returnValue = '';
  }
});

void boot();
