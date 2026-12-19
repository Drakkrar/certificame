import { getCollection, type CollectionEntry } from 'astro:content';

export type StudyDeck = CollectionEntry<'studyCards'>['data'];
export type StudyCard = StudyDeck['cards'][number];

/** Proveedor de nube con sus mazos; sale de la carpeta `study-cards/<slug>/`. */
export interface StudyProvider {
  /** Nombre de la carpeta; es el segmento de la URL (`/tarjetas/<slug>`). */
  slug: string;
  /** Nombre visible, tomado del campo `provider` de los mazos. */
  name: string;
  /** Mazos (categorías) ordenados. */
  decks: StudyDeck[];
  total: number;
  /** Acento de los exámenes de ese proveedor, si hay alguno. */
  accent?: string;
}

/**
 * Proveedores con tarjetas, agrupados por carpeta. Añadir una carpeta nueva
 * (p. ej. `study-cards/azure/`) crea su página sin tocar código.
 */
export async function getStudyProviders(): Promise<StudyProvider[]> {
  const entries = await getCollection('studyCards');
  const exams = (await getCollection('exams')).sort((a, b) => a.data.order - b.data.order);
  const providers = new Map<string, StudyProvider>();
  const seen = new Set<string>();

  for (const entry of entries) {
    const slug = entry.id.split('/')[0]!;
    const deck = entry.data;

    for (const card of deck.cards) {
      if (seen.has(card.id)) throw new Error(`Tarjeta de estudio duplicada: "${card.id}".`);
      seen.add(card.id);
    }

    let provider = providers.get(slug);
    if (!provider) {
      const accent = exams.find((exam) => exam.data.provider === deck.provider)?.data.accent;
      provider = { slug, name: deck.provider, decks: [], total: 0, accent };
      providers.set(slug, provider);
    } else if (provider.name !== deck.provider) {
      throw new Error(
        `Los mazos de "study-cards/${slug}/" declaran proveedores distintos: "${provider.name}" y "${deck.provider}".`,
      );
    }
    provider.decks.push(deck);
    provider.total += deck.cards.length;
  }

  for (const provider of providers.values()) {
    provider.decks.sort((a, b) => a.order - b.order || a.category.localeCompare(b.category));
  }
  return [...providers.values()].sort((a, b) => a.name.localeCompare(b.name));
}
