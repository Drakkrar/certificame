/**
 * Glosario emergente: al pasar el ratón, enfocar o pulsar un término marcado
 * (`<button class="gloss" data-gloss="id">`) aparece su definición justo debajo.
 * Las definiciones vienen en `<script type="application/json" id="glossary-data">`.
 */
interface Definition {
  term: string;
  definition: string;
}

const source = document.getElementById('glossary-data');
const definitions: Record<string, Definition> = source ? JSON.parse(source.textContent ?? '{}') : {};

const pop = document.createElement('div');
pop.className = 'gloss-pop';
pop.id = 'gloss-pop';
pop.setAttribute('role', 'tooltip');
pop.hidden = true;
const title = document.createElement('strong');
const body = document.createElement('p');
const more = document.createElement('a');
more.textContent = 'Ver en el glosario';
pop.append(title, body, more);
// Fuera de <main>, para que el modo zen no lo oculte.
document.body.append(pop);

let current: HTMLElement | null = null;
/** Abierto con un clic o un toque: no se cierra al apartar el ratón. */
let pinned = false;
let timer: number | undefined;

/** Cierre con un pequeño margen, para poder llevar el ratón hasta la ventana. */
function hideSoon() {
  window.clearTimeout(timer);
  timer = window.setTimeout(hide, 180);
}

const termOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>('.gloss') : null;

function place(anchor: HTMLElement) {
  const gap = 8;
  const margin = 10;
  // Si el término ocupa dos líneas, se usa la caja de la primera.
  const rect = anchor.getClientRects()[0] ?? anchor.getBoundingClientRect();
  const width = pop.offsetWidth;
  const height = pop.offsetHeight;
  const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
  const below = rect.bottom + gap;
  const fitsBelow = below + height <= window.innerHeight - margin;
  const top = fitsBelow || rect.top - gap - height < margin ? below : rect.top - gap - height;
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
}

function show(anchor: HTMLElement, pin: boolean) {
  const entry = definitions[anchor.dataset.gloss ?? ''];
  if (!entry) return;
  window.clearTimeout(timer);
  if (current && current !== anchor) hide();
  current = anchor;
  pinned = pin;
  title.textContent = entry.term;
  body.textContent = entry.definition;
  more.href = `/glosario#${anchor.dataset.gloss}`;
  pop.hidden = false;
  anchor.setAttribute('aria-describedby', pop.id);
  anchor.setAttribute('aria-expanded', 'true');
  place(anchor);
}

function hide() {
  window.clearTimeout(timer);
  if (!current) return;
  current.removeAttribute('aria-describedby');
  current.removeAttribute('aria-expanded');
  current = null;
  pinned = false;
  pop.hidden = true;
}

document.addEventListener('mouseover', (event) => {
  const term = termOf(event.target);
  if (!term) return;
  if (term === current) window.clearTimeout(timer);
  else show(term, false);
});

document.addEventListener('mouseout', (event) => {
  if (!pinned && current && termOf(event.target) === current) hideSoon();
});

pop.addEventListener('mouseenter', () => window.clearTimeout(timer));
pop.addEventListener('mouseleave', () => {
  if (!pinned) hideSoon();
});

document.addEventListener('focusin', (event) => {
  const term = termOf(event.target);
  if (term && term !== current) show(term, false);
});

document.addEventListener('focusout', (event) => {
  if (!current || termOf(event.target) !== current) return;
  if (event.relatedTarget instanceof Node && pop.contains(event.relatedTarget)) return;
  hide();
});

document.addEventListener('click', (event) => {
  const term = termOf(event.target);
  if (term) {
    if (term === current && pinned) hide();
    else show(term, true);
  } else if (!(event.target instanceof Node && pop.contains(event.target))) {
    hide();
  }
});

// En captura, para que Escape cierre la definición antes que el modo zen.
window.addEventListener(
  'keydown',
  (event) => {
    if (!current) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      hide();
    } else if (!['Enter', ' ', 'Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
      // Cualquier atajo (cambiar de tarjeta, taparla…) puede mover el término de sitio.
      hide();
    }
  },
  true,
);

window.addEventListener('scroll', hide, { passive: true, capture: true });
window.addEventListener('resize', hide);
