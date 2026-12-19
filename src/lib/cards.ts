import { getCollection, type CollectionEntry } from 'astro:content';

export type StudyDeck = CollectionEntry<'studyCards'>['data'];
export type StudyCard = StudyDeck['cards'][number];

/** Mazos (categorías) ordenados; falla si hay identificadores repetidos. */
export async function getStudyDecks(): Promise<StudyDeck[]> {
  const decks = (await getCollection('studyCards')).map((entry) => entry.data);

  const seen = new Set<string>();
  for (const deck of decks) {
    for (const card of deck.cards) {
      if (seen.has(card.id)) throw new Error(`Tarjeta de estudio duplicada: "${card.id}".`);
      seen.add(card.id);
    }
  }

  return decks.sort(
    (a, b) => a.provider.localeCompare(b.provider) || a.order - b.order || a.category.localeCompare(b.category),
  );
}
