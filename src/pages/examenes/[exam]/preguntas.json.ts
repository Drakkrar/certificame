import type { APIRoute } from 'astro';
import { getExams, getExamBundle } from '../../../lib/exams';

/**
 * Banco de preguntas como fichero estático: la página del simulacro pesa unos
 * pocos KB y el navegador cachea el banco entre intentos.
 */
export async function getStaticPaths() {
  const exams = await getExams();
  return exams.map((exam) => ({ params: { exam: exam.id } }));
}

export const GET: APIRoute = async ({ params }) => {
  const { questions } = await getExamBundle(params.exam!);
  return new Response(JSON.stringify({ questions }), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
};
