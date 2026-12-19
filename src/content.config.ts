import { defineCollection, reference, z } from 'astro:content';
import { glob } from 'astro/loaders';

/**
 * Opción de respuesta. `key` es la letra que se muestra (A, B, C...).
 */
const option = z.object({
  key: z.string().min(1),
  text: z.string().min(1),
});

const question = z.object({
  /** Identificador único y estable dentro del examen. */
  id: z.string().min(1),
  /** `single` = una respuesta. `multiple` = varias (se infiere cuántas de `correct`). */
  type: z.enum(['single', 'multiple']).default('single'),
  difficulty: z.enum(['baja', 'media', 'alta']).default('media'),
  /** Opcional: sobrescribe el dominio del lote para esta pregunta concreta. */
  domain: z.string().optional(),
  /** Servicios o conceptos que se evalúan; se usan para el informe final. */
  topics: z.array(z.string()).default([]),
  /** Enunciado / escenario. Admite saltos de línea. */
  stem: z.string().min(1),
  options: z.array(option).min(2),
  /** Letras correctas, p. ej. ["B"] o ["A","D"]. */
  correct: z.array(z.string().min(1)).min(1),
  /** Por qué la(s) correcta(s) lo son. */
  explanation: z.string().min(1),
  /** Por qué falla cada opción incorrecta: { "A": "...", "C": "..." }. */
  distractors: z.record(z.string(), z.string()).default({}),
  references: z
    .array(z.object({ label: z.string(), url: z.string().url() }))
    .default([]),
});

export type QuizQuestion = z.infer<typeof question>;

/**
 * Metadatos de una certificación. Un fichero JSON por examen en
 * `src/content/exams/`. El nombre del fichero es el slug de la URL.
 */
const exams = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/exams' }),
  schema: z.object({
    title: z.string(),
    code: z.string(),
    provider: z.string(),
    /** Acento de color del proveedor (cualquier color CSS). */
    accent: z.string().default('#ff9900'),
    level: z.enum(['Fundamentos', 'Asociado', 'Profesional', 'Especialidad']),
    summary: z.string(),
    /** Duración oficial del examen real, en minutos. */
    durationMinutes: z.number().int().positive(),
    /** Nº de preguntas del examen real: sirve para escalar el cronómetro. */
    officialQuestionCount: z.number().int().positive(),
    /** Porcentaje de aciertos necesario para aprobar (aproximado). */
    passingPercent: z.number().int().min(1).max(100),
    /** Dominios oficiales con su peso; el informe final los usa. */
    domains: z.array(z.object({ name: z.string(), weight: z.number() })).default([]),
    officialUrl: z.string().url().optional(),
    /** Orden en el catálogo (menor primero). */
    order: z.number().default(100),
    published: z.boolean().default(true),
  }),
});

/**
 * Lote de preguntas. Varios ficheros pueden apuntar al mismo examen, así que
 * se puede trocear el banco por dominio sin tocar nada de código.
 */
const questionSets = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/question-sets' }),
  schema: z.object({
    exam: reference('exams'),
    domain: z.string().optional(),
    questions: z.array(question).min(1),
  }),
});

/**
 * Tarjeta de estudio de un servicio: qué es, para qué se usa y un ejemplo de
 * arquitectura donde encaja.
 */
const studyCard = z.object({
  /** Identificador único en todo el repositorio, p. ej. "aws-s3". */
  id: z.string().min(1),
  name: z.string().min(1),
  /** Qué es el servicio, en una frase. */
  summary: z.string().min(1),
  useCases: z.array(z.string().min(1)).min(2),
  architecture: z.object({
    /**
     * Etapas del diagrama, de arriba abajo. Cada una es un componente o una
     * lista de componentes en paralelo: ["Usuarios", ["Route 53", "CloudFront"], "ALB"].
     * Un paréntesis final, "CloudFront (caché)", se pinta como detalle del nodo.
     */
    flow: z.array(z.union([z.string().min(1), z.array(z.string().min(1)).min(2).max(3)])).min(2),
    description: z.string().min(1),
  }),
  /** Página oficial del servicio. */
  url: z.string().url(),
});

/**
 * Mazo de tarjetas: un fichero por categoría en
 * `src/content/study-cards/<proveedor>/<categoria>.json`.
 */
const studyCards = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/study-cards' }),
  schema: z.object({
    provider: z.string(),
    category: z.string(),
    /** Orden de la categoría dentro del proveedor (menor primero). */
    order: z.number().default(100),
    cards: z.array(studyCard).min(1),
  }),
});

/**
 * Glosario: siglas y conceptos que aparecen en las tarjetas. Un fichero por
 * tema en `src/content/glossary/`. Las tarjetas resaltan cada término y
 * muestran su definición en una ventana emergente.
 */
const glossary = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/glossary' }),
  schema: z.object({
    title: z.string(),
    terms: z
      .array(
        z.object({
          /** Tal como se escribe en las tarjetas. Las siglas distinguen mayúsculas. */
          term: z.string().min(1),
          /** Otras formas que llevan a la misma definición: plurales, sinónimos. */
          aliases: z.array(z.string().min(1)).default([]),
          definition: z.string().min(1),
        }),
      )
      .min(1),
  }),
});

export const collections = { exams, questionSets, studyCards, glossary };
