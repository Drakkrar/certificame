import { getCollection, getEntry, type CollectionEntry } from 'astro:content';

export type ExamEntry = CollectionEntry<'exams'>;
export type QuestionSetEntry = CollectionEntry<'questionSets'>;
export type Question = QuestionSetEntry['data']['questions'][number];

/** Pregunta enriquecida con el dominio del lote al que pertenece. */
export type ExamQuestion = Question & { domain: string };

/** Todo lo que necesita el simulador para un examen. */
export interface ExamBundle {
  slug: string;
  exam: ExamEntry['data'];
  questions: ExamQuestion[];
  domains: { name: string; weight: number; count: number }[];
  /** Segundos por pregunta del examen real, para escalar el cronómetro. */
  secondsPerQuestion: number;
}

export async function getExams(): Promise<ExamEntry[]> {
  const exams = await getCollection('exams', ({ data }) => data.published);
  return exams.sort((a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title));
}

export async function getExamQuestions(slug: string): Promise<ExamQuestion[]> {
  const sets = await getCollection('questionSets', ({ data }) => data.exam.id === slug);
  const questions = sets.flatMap((set) =>
    set.data.questions.map((question) => ({
      ...question,
      domain: question.domain ?? set.data.domain ?? 'General',
    })),
  );

  const seen = new Set<string>();
  for (const question of questions) {
    if (seen.has(question.id)) {
      throw new Error(`Pregunta duplicada "${question.id}" en el examen "${slug}".`);
    }
    seen.add(question.id);
    for (const key of question.correct) {
      if (!question.options.some((option) => option.key === key)) {
        throw new Error(`La pregunta "${question.id}" marca como correcta la opción "${key}", que no existe.`);
      }
    }
  }

  return questions.sort((a, b) => a.id.localeCompare(b.id));
}

export async function getExamBundle(slug: string): Promise<ExamBundle> {
  const entry = await getEntry('exams', slug);
  if (!entry) throw new Error(`No existe el examen "${slug}".`);
  const questions = await getExamQuestions(slug);

  const counts = new Map<string, number>();
  for (const question of questions) {
    counts.set(question.domain, (counts.get(question.domain) ?? 0) + 1);
  }

  // Dominios declarados en los metadatos + los que solo aparecen en las preguntas.
  const declared = entry.data.domains.map((domain) => ({ ...domain, count: counts.get(domain.name) ?? 0 }));
  const extra = [...counts.keys()]
    .filter((name) => !entry.data.domains.some((domain) => domain.name === name))
    .map((name) => ({ name, weight: 0, count: counts.get(name) ?? 0 }));

  return {
    slug,
    exam: entry.data,
    questions,
    domains: [...declared, ...extra],
    secondsPerQuestion: Math.round((entry.data.durationMinutes * 60) / entry.data.officialQuestionCount),
  };
}

/** Datos mínimos para las tarjetas del catálogo. */
export async function getCatalog() {
  const exams = await getExams();
  return Promise.all(
    exams.map(async (entry) => ({
      slug: entry.id,
      data: entry.data,
      questionCount: (await getExamQuestions(entry.id)).length,
    })),
  );
}
