import { getCollection } from 'astro:content';

export interface GlossaryEntry {
  /** Identificador estable; es el ancla en `/glosario#<id>`. */
  id: string;
  term: string;
  definition: string;
}

/** Trozo de un texto: tal cual, o un término del glosario con su entrada. */
export type GlossSegment = string | { text: string; entry: GlossaryEntry };

export interface Glossary {
  /** Entradas en orden alfabético. */
  entries: GlossaryEntry[];
  /**
   * Parte `text` en trozos y marca los términos del glosario. Cada término se
   * marca una sola vez por `seen` (pásale el mismo conjunto a todos los textos
   * de una tarjeta) y se ignoran los de `skip`.
   */
  annotate(text: string, seen: Set<string>, skip?: Set<string>): GlossSegment[];
  /** Identificadores de los términos que aparecen en `text`. */
  termsIn(text: string): Set<string>;
}

const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** Una forma en minúsculas ("sin servidor") también vale a principio de frase. */
const startsLower = (form: string) => form[0] !== form[0]!.toUpperCase();
const lowerFirst = (text: string) => text[0]!.toLowerCase() + text.slice(1);

let cached: Promise<Glossary> | undefined;

/** Glosario completo, a partir de `src/content/glossary/*.json`. */
export function getGlossary(): Promise<Glossary> {
  cached ??= loadGlossary();
  return cached;
}

async function loadGlossary(): Promise<Glossary> {
  const files = await getCollection('glossary');
  const entries: GlossaryEntry[] = [];
  const byForm = new Map<string, GlossaryEntry>();

  for (const file of files) {
    for (const item of file.data.terms) {
      const entry = { id: slugify(item.term), term: item.term, definition: item.definition };
      if (entries.some((other) => other.id === entry.id)) {
        throw new Error(`Término de glosario duplicado: "${item.term}".`);
      }
      entries.push(entry);
      for (const form of [item.term, ...item.aliases]) {
        if (byForm.has(form)) throw new Error(`Forma de glosario duplicada: "${form}".`);
        byForm.set(form, entry);
      }
    }
  }
  entries.sort((a, b) => a.term.localeCompare(b.term, 'es', { sensitivity: 'base' }));

  // Las formas largas primero, para que "réplicas de lectura" gane a un término
  // más corto que contenga. Las siglas distinguen mayúsculas ("CA" no es "ca").
  const pattern = [...byForm.keys()]
    .sort((a, b) => b.length - a.length)
    .map((form) => {
      const rest = escapeRegExp(form.slice(1));
      const first = form[0]!;
      return startsLower(form) ? `[${first}${first.toUpperCase()}]${rest}` : escapeRegExp(first) + rest;
    })
    .join('|');
  // Palabra completa: ni letras ni cifras pegadas a los lados.
  const matcher = pattern ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'gu') : null;

  const lookup = (match: string) => byForm.get(match) ?? byForm.get(lowerFirst(match))!;

  function annotate(text: string, seen: Set<string>, skip?: Set<string>): GlossSegment[] {
    if (!matcher) return [text];
    const segments: GlossSegment[] = [];
    let last = 0;
    for (const match of text.matchAll(matcher)) {
      const entry = lookup(match[0]);
      if (seen.has(entry.id) || skip?.has(entry.id)) continue;
      seen.add(entry.id);
      if (match.index > last) segments.push(text.slice(last, match.index));
      segments.push({ text: match[0], entry });
      last = match.index + match[0].length;
    }
    if (last < text.length) segments.push(text.slice(last));
    return segments;
  }

  function termsIn(text: string): Set<string> {
    const found = new Set<string>();
    if (matcher) for (const match of text.matchAll(matcher)) found.add(lookup(match[0]).id);
    return found;
  }

  return { entries, annotate, termsIn };
}
