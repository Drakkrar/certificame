/* -------------------------------------------------------------------------
   Atajos de teclado del portal: permiten recorrer y usar todo el sitio sin
   ratón. El módulo se carga desde el layout, así que está en todas las
   páginas.

   Dos mecanismos:
   1. Atajos globales fijos (ayuda, tema, foco, saltos "ir a …").
   2. Atajos declarativos: cualquier elemento con data-hotkey="x" se activa
      al pulsar esa tecla. Así cada página (o el motor del simulacro, que
      pinta sus botones por JS) declara sus atajos sin tocar este fichero.

   El listener va en fase de captura sobre window y detiene la propagación
   de las teclas que consume, para que nunca compita con los atajos propios
   del simulacro (a-f y 1-9 para responder).
   ------------------------------------------------------------------------- */

interface NavTarget {
  key: string;
  href: string;
}

/** Tiempo que espera la segunda tecla de un acorde antes de olvidarlo. */
const CHORD_MS = 1600;

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex^="-"])',
].join(',');

const helpDialog = document.getElementById('hotkeys-dialog') as HTMLDialogElement | null;
const chordHint = document.getElementById('chord-hint');

let chord: string | null = null;
let chordTimer: number | undefined;

/* ------------------------------------------------------------------ utils */

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function reveal(element: HTMLElement) {
  element.scrollIntoView({
    block: 'center',
    behavior: reducedMotion.matches ? 'auto' : 'smooth',
  });
}

/** Visible de verdad: descarta hidden, display:none y ramas ocultas. */
function isVisible(element: HTMLElement): boolean {
  return element.getClientRects().length > 0;
}

/** ¿El foco está en un campo donde las letras son texto y no atajos? */
function isTyping(node: EventTarget | null): boolean {
  const element = node as HTMLElement | null;
  if (!element) return false;
  if (element.isContentEditable) return true;
  if (element.tagName === 'TEXTAREA' || element.tagName === 'SELECT') return true;
  if (element.tagName === 'INPUT') {
    const type = (element as HTMLInputElement).type;
    return !['radio', 'checkbox', 'button', 'submit', 'reset', 'file', 'range', 'color'].includes(type);
  }
  return false;
}

/* ------------------------------------------------------- foco secuencial */

function focusables(): HTMLElement[] {
  const scope: ParentNode = helpDialog?.open ? helpDialog : document;
  return [...scope.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.tabIndex >= 0 && !element.classList.contains('skip-link') && isVisible(element),
  );
}

/** j / k: salta al siguiente o al anterior elemento utilizable de la página. */
function moveFocus(step: 1 | -1) {
  const items = focusables();
  if (items.length === 0) return;

  const index = items.indexOf(document.activeElement as HTMLElement);
  let next: HTMLElement;

  if (index === -1) {
    // Sin foco previo se entra por el primer elemento visible en pantalla,
    // no por el principio del documento: respeta dónde está mirando quien lee.
    const inView = items.findIndex((element) => element.getBoundingClientRect().top > 0);
    const start = inView === -1 ? 0 : inView;
    next = items[step === 1 ? start : Math.max(0, start - 1)]!;
  } else {
    next = items[(index + step + items.length) % items.length]!;
  }

  next.focus({ preventScroll: true });
  reveal(next);
}

/* ------------------------------------------------------------- acciones */

function toggleHelp() {
  if (!helpDialog) return;
  if (helpDialog.open) helpDialog.close();
  else helpDialog.showModal();
}

function toggleTheme() {
  document.getElementById('theme-toggle')?.click();
}

function navTargets(): NavTarget[] {
  const raw = document.getElementById('site-nav-map')?.textContent;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NavTarget[]) : [];
  } catch {
    return [];
  }
}

/** Segunda tecla de un acorde "g". Devuelve si la ha consumido. */
function runGoto(key: string): boolean {
  if (key === 'i') {
    location.href = '/';
    return true;
  }
  if (key === 'v') {
    const back = document.body.dataset.backHref;
    if (back) location.href = back;
    else history.back();
    return true;
  }
  const target = navTargets().find((item) => item.key === key);
  if (target) {
    location.href = target.href;
    return true;
  }
  return false;
}

/** Primer elemento visible que declara data-hotkey="key". */
function pageTarget(key: string): HTMLElement | null {
  const matches = document.querySelectorAll<HTMLElement>(`[data-hotkey="${CSS.escape(key)}"]`);
  for (const element of matches) if (isVisible(element)) return element;
  return null;
}

function activate(element: HTMLElement) {
  // Los campos de formulario se enfocan para que se usen con el teclado;
  // enlaces y botones se activan directamente.
  if (isTyping(element)) {
    element.focus({ preventScroll: true });
    reveal(element);
    return;
  }
  element.focus({ preventScroll: true });
  reveal(element);
  element.click();
}

/* -------------------------------------------------------------- acordes */

function clearChord() {
  chord = null;
  window.clearTimeout(chordTimer);
  chordTimer = undefined;
  if (chordHint) chordHint.hidden = true;
}

function startChord(key: string) {
  chord = key;
  if (chordHint) {
    chordHint.textContent = `${key} …`;
    chordHint.hidden = false;
  }
  window.clearTimeout(chordTimer);
  chordTimer = window.setTimeout(clearChord, CHORD_MS);
}

/* ----------------------------------------------------------- despachador */

function consume(event: KeyboardEvent) {
  event.preventDefault();
  event.stopPropagation();
}

function onKeyDown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;

  // El aviso legal es bloqueante: ningún atajo actúa mientras está abierto.
  if (document.getElementById('notice-dialog')?.hasAttribute('open')) return;

  if (event.key === 'Escape') {
    clearChord();
    // El diálogo se cierra solo; en un campo, Escape devuelve el foco al documento
    // para que los atajos de una sola letra vuelvan a estar disponibles.
    if (!helpDialog?.open && isTyping(event.target)) (event.target as HTMLElement).blur();
    return;
  }

  if (isTyping(event.target)) return;
  if (event.repeat && event.key !== 'j' && event.key !== 'k') return;

  const key = event.key.toLowerCase();

  if (event.key === '?') {
    consume(event);
    toggleHelp();
    return;
  }

  // Con la ayuda abierta solo se recorre la propia ayuda: nada de navegar.
  if (helpDialog?.open) {
    if (key === 'j' || key === 'k') {
      consume(event);
      moveFocus(key === 'j' ? 1 : -1);
    }
    return;
  }

  if (chord === 'g') {
    const handled = runGoto(key);
    clearChord();
    if (handled) consume(event);
    return;
  }

  if (event.shiftKey) return;

  switch (key) {
    case 'g':
      consume(event);
      startChord('g');
      return;
    case 'j':
      consume(event);
      moveFocus(1);
      return;
    case 'k':
      consume(event);
      moveFocus(-1);
      return;
    case 't':
      consume(event);
      toggleTheme();
      return;
  }

  const target = pageTarget(key);
  if (target) {
    consume(event);
    activate(target);
  }
}

window.addEventListener('keydown', onKeyDown, true);

document.getElementById('hotkeys-open')?.addEventListener('click', toggleHelp);
