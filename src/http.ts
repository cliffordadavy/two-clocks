// Small helpers shared by the server functions in api/.
import { runTool, ToolError, type Json } from './tools.js';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });

const LIST_FIELDS = new Set(['to', 'places']);

/**
 * Read the inputs of a workflow call from the query string (GET) or a JSON or form body (POST).
 * Lists can be repeated (?to=Tokyo&to=London) or comma separated (?to=Tokyo,London).
 */
export async function argsFrom(request: Request): Promise<Json> {
  const out: Json = {};
  const add = (k: string, v: unknown) => {
    if (LIST_FIELDS.has(k)) {
      const items = (Array.isArray(v) ? v : String(v).split(',')).map((x) => String(x).trim()).filter(Boolean);
      out[k] = [...((out[k] as string[]) ?? []), ...items];
    } else out[k] = v;
  };
  new URL(request.url).searchParams.forEach((v, k) => add(k, v));
  if (request.method === 'POST') {
    const type = request.headers.get('content-type') ?? '';
    const raw = (await request.text()).slice(0, 64_000);
    if (raw && type.includes('json')) {
      const body = JSON.parse(raw);
      if (body && typeof body === 'object' && !Array.isArray(body)) Object.entries(body).forEach(([k, v]) => add(k, v));
    } else if (raw) new URLSearchParams(raw).forEach((v, k) => add(k, v));
  }
  return out;
}

/** A workflow endpoint for one tool: answers with the tool's data as JSON. */
export function restTool(name: string) {
  return async (request: Request): Promise<Response> => {
    try {
      const { data } = runTool(name, await argsFrom(request));
      return json(data);
    } catch (e) {
      if (e instanceof SyntaxError) return json({ error: 'The body is not valid JSON.' }, 400);
      return json({ error: e instanceof ToolError ? e.message : 'Something went wrong working that out.' }, 400);
    }
  };
}

export const preflight = () => new Response(null, { status: 204, headers: CORS });
