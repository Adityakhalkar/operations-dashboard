import { getSummary } from '../../../lib/data.mjs';

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const options: Record<string, string> = {};
  for (const key of ['service', 'from', 'to', 'search']) {
    if (params.getAll(key).length > 1) return Response.json({ error: `Repeated parameter: ${key}` }, { status: 400 });
    options[key] = params.get(key) || '';
  }
  try { return Response.json(getSummary(options)); }
  catch (error) {
    if (error instanceof RangeError) return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}
