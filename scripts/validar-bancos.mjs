#!/usr/bin/env node
/**
 * Validación de los bancos de preguntas, pensada para ejecutarse antes de
 * publicar un examen nuevo. Zod ya valida la forma durante la compilación;
 * esto comprueba además la coherencia pedagógica: que cada opción incorrecta
 * tenga su justificación, que no haya identificadores repetidos, etc.
 *
 *   node scripts/validar-bancos.mjs
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const EXAMS_DIR = 'src/content/exams';
const SETS_DIR = 'src/content/question-sets';
const CARDS_DIR = 'src/content/study-cards';
const GLOSSARY_DIR = 'src/content/glossary';

const errors = [];
const warnings = [];
const fail = (file, message) => errors.push(`${file}: ${message}`);
const warn = (file, message) => warnings.push(`${file}: ${message}`);

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : full.endsWith('.json') ? [full] : [];
  });
}

const examFiles = walk(EXAMS_DIR);
const exams = new Map();
for (const file of examFiles) {
  const slug = relative(EXAMS_DIR, file).replace(/\.json$/, '').split(sep).join('/');
  try {
    exams.set(slug, JSON.parse(readFileSync(file, 'utf8')));
  } catch (error) {
    fail(file, `JSON inválido (${error.message})`);
  }
}

const seenIds = new Map();
const perExam = new Map();

for (const file of walk(SETS_DIR)) {
  let set;
  try {
    set = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(file, `JSON inválido (${error.message})`);
    continue;
  }

  if (!exams.has(set.exam)) {
    fail(file, `apunta al examen "${set.exam}", que no existe en ${EXAMS_DIR}`);
    continue;
  }
  const exam = exams.get(set.exam);
  const declaredDomains = new Set(exam.domains?.map((domain) => domain.name) ?? []);
  perExam.set(set.exam, (perExam.get(set.exam) ?? 0) + (set.questions?.length ?? 0));

  for (const question of set.questions ?? []) {
    const where = `${file} [${question.id}]`;

    if (seenIds.has(question.id)) fail(where, `identificador duplicado (ya está en ${seenIds.get(question.id)})`);
    seenIds.set(question.id, file);

    const keys = question.options.map((option) => option.key);
    if (new Set(keys).size !== keys.length) fail(where, 'hay claves de opción repetidas');

    for (const key of question.correct) {
      if (!keys.includes(key)) fail(where, `marca correcta la opción "${key}", que no existe`);
    }
    if (question.correct.length === 0) fail(where, 'no tiene ninguna respuesta correcta');
    if (question.correct.length === keys.length) fail(where, 'todas las opciones son correctas');

    const declaredType = question.type ?? 'single';
    const expectedType = question.correct.length > 1 ? 'multiple' : 'single';
    if (declaredType !== expectedType) {
      warn(where, `type es "${declaredType}" pero tiene ${question.correct.length} respuestas correctas`);
    }
    if (question.correct.length > 1 && !/elige\s+(dos|tres)/i.test(question.stem)) {
      warn(where, 'respuesta múltiple sin indicar en el enunciado cuántas elegir');
    }

    for (const key of keys) {
      if (question.correct.includes(key)) continue;
      if (!question.distractors?.[key]) fail(where, `falta la justificación del distractor "${key}"`);
    }
    for (const key of Object.keys(question.distractors ?? {})) {
      if (!keys.includes(key)) warn(where, `justifica la opción "${key}", que no existe`);
      if (question.correct.includes(key)) warn(where, `justifica como fallo la opción correcta "${key}"`);
    }

    if (!question.explanation?.trim()) fail(where, 'no tiene explicación de la respuesta correcta');
    if ((question.explanation ?? '').length < 80) warn(where, 'la explicación es muy breve');

    const domain = question.domain ?? set.domain;
    if (domain && declaredDomains.size > 0 && !declaredDomains.has(domain)) {
      warn(where, `el dominio "${domain}" no está declarado en los metadatos del examen`);
    }
    for (const reference of question.references ?? []) {
      if (!/^https?:\/\//.test(reference.url)) fail(where, `referencia con URL inválida: ${reference.url}`);
    }
  }
}

for (const [slug, exam] of exams) {
  const count = perExam.get(slug) ?? 0;
  if (count === 0) warn(`${EXAMS_DIR}/${slug}.json`, 'no tiene ninguna pregunta todavía');
  const weights = (exam.domains ?? []).reduce((sum, domain) => sum + domain.weight, 0);
  if (exam.domains?.length && Math.abs(weights - 100) > 1) {
    warn(`${EXAMS_DIR}/${slug}.json`, `los pesos de los dominios suman ${weights}%, no 100%`);
  }
  console.log(`· ${slug.padEnd(16)} ${String(count).padStart(3)} preguntas`);
}

/* ------------------------------------------------- tarjetas de estudio */
const seenCards = new Map();
const cardProviders = new Map();
for (const file of walk(CARDS_DIR)) {
  let deck;
  try {
    deck = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(file, `JSON inválido (${error.message})`);
    continue;
  }
  if (!deck.provider || !deck.category) fail(file, 'faltan "provider" o "category"');

  // La carpeta es la ruta del proveedor (/tarjetas/<carpeta>): un nombre por carpeta.
  const folder = relative(CARDS_DIR, file).split(sep);
  if (folder.length !== 2) {
    fail(file, `debe estar en ${CARDS_DIR}/<proveedor>/<categoria>.json`);
  } else if (deck.provider) {
    const known = cardProviders.get(folder[0]);
    if (known && known !== deck.provider) {
      fail(file, `declara el proveedor "${deck.provider}", pero la carpeta "${folder[0]}" ya usa "${known}"`);
    }
    cardProviders.set(folder[0], deck.provider);
  }

  for (const card of deck.cards ?? []) {
    const where = `${file} [${card.id}]`;
    if (seenCards.has(card.id)) fail(where, `identificador duplicado (ya está en ${seenCards.get(card.id)})`);
    if (seenIds.has(card.id)) fail(where, 'el identificador coincide con el de una pregunta');
    seenCards.set(card.id, file);

    if (!card.name?.trim() || !card.summary?.trim()) fail(where, 'faltan el nombre o el resumen');
    if ((card.useCases?.length ?? 0) < 2) fail(where, 'necesita al menos dos casos de uso');
    const flow = card.architecture?.flow ?? [];
    if (flow.length < 2) fail(where, 'el flujo de la arquitectura necesita al menos dos pasos');
    for (const stage of flow) {
      // Una etapa es un componente o entre dos y tres en paralelo (más no caben en el diagrama).
      const parts = Array.isArray(stage) ? stage : [stage];
      if (parts.some((part) => typeof part !== 'string' || !part.trim())) {
        fail(where, 'el flujo de la arquitectura tiene un componente vacío');
      } else if (Array.isArray(stage) && (parts.length < 2 || parts.length > 3)) {
        fail(where, `una etapa en paralelo admite 2 o 3 componentes, no ${parts.length}: ${parts.join(' + ')}`);
      }
    }
    if (!card.architecture?.description?.trim()) fail(where, 'falta la descripción de la arquitectura');
    if (!/^https?:\/\//.test(card.url ?? '')) fail(where, `URL inválida: ${card.url}`);
  }
}
console.log(`· ${'tarjetas'.padEnd(16)} ${String(seenCards.size).padStart(3)} tarjetas de estudio`);

/* ------------------------------------------------------------- glosario */
const seenForms = new Map();
let termCount = 0;
for (const file of existsSync(GLOSSARY_DIR) ? walk(GLOSSARY_DIR) : []) {
  let glossary;
  try {
    glossary = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(file, `JSON inválido (${error.message})`);
    continue;
  }
  if (!glossary.title?.trim()) fail(file, 'falta "title"');
  for (const entry of glossary.terms ?? []) {
    const where = `${file} [${entry.term}]`;
    termCount += 1;
    if (!entry.term?.trim()) fail(file, 'hay un término sin nombre');
    if (!entry.definition?.trim()) fail(where, 'falta la definición');
    // Cada forma (término o alias) lleva a una sola definición.
    for (const form of [entry.term, ...(entry.aliases ?? [])]) {
      if (seenForms.has(form)) fail(where, `"${form}" ya está definido en ${seenForms.get(form)}`);
      seenForms.set(form, file);
    }
  }
}
console.log(`· ${'glosario'.padEnd(16)} ${String(termCount).padStart(3)} términos`);

console.log();
for (const warning of warnings) console.log(`AVISO  ${warning}`);
for (const error of errors) console.error(`ERROR  ${error}`);
console.log(
  `\n${seenIds.size} preguntas revisadas · ${errors.length} errores · ${warnings.length} avisos`,
);
process.exit(errors.length > 0 ? 1 : 0);
