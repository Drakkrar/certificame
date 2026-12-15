#!/usr/bin/env node
/**
 * Validación de los bancos de preguntas, pensada para ejecutarse antes de
 * publicar un examen nuevo. Zod ya valida la forma durante la compilación;
 * esto comprueba además la coherencia pedagógica: que cada opción incorrecta
 * tenga su justificación, que no haya identificadores repetidos, etc.
 *
 *   node scripts/validar-bancos.mjs
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const EXAMS_DIR = 'src/content/exams';
const SETS_DIR = 'src/content/question-sets';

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

console.log();
for (const warning of warnings) console.log(`AVISO  ${warning}`);
for (const error of errors) console.error(`ERROR  ${error}`);
console.log(
  `\n${seenIds.size} preguntas revisadas · ${errors.length} errores · ${warnings.length} avisos`,
);
process.exit(errors.length > 0 ? 1 : 0);
