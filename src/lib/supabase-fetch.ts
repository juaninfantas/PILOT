/**
 * Supabase (PostgREST) devuelve como máximo 1000 filas por consulta y no avisa cuando recorta.
 * Estos helpers traen el resultado completo y parten los `.in(...)` largos para no exceder el largo de URL.
 */
const PAGE_SIZE = 1000;
const IDS_PER_QUERY = 150;

type QueryError = { message: string };
type QueryResult = { data: unknown; error: QueryError | null };

/** `page` debe ordenar por una clave única (p. ej. terminar en `.order("id")`) para no repetir ni saltear filas. */
export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<QueryResult>,
): Promise<{ data: T[]; error: QueryError | null }> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) return { data: [], error };
    const rows = (data as T[] | null) ?? [];
    out.push(...rows);
    if (rows.length < PAGE_SIZE) return { data: out, error: null };
  }
}

/** El orden sólo se garantiza dentro de cada id (cada id cae entero en una misma tanda). */
export async function fetchByIds<T>(
  ids: string[],
  page: (chunk: string[], from: number, to: number) => PromiseLike<QueryResult>,
): Promise<{ data: T[]; error: QueryError | null }> {
  const unique = [...new Set(ids)];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += IDS_PER_QUERY) chunks.push(unique.slice(i, i + IDS_PER_QUERY));
  const results = await Promise.all(chunks.map((chunk) => fetchAllRows<T>((from, to) => page(chunk, from, to))));
  const failed = results.find((r) => r.error);
  if (failed) return { data: [], error: failed.error };
  return { data: results.flatMap((r) => r.data), error: null };
}
