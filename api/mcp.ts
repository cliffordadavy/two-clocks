// Two Clocks for AI assistants: a Model Context Protocol (MCP) server over plain HTTP.
// It is stateless and stores nothing: every answer is worked out from the question alone.
import { HANDLERS, SITE, SUPPORTED, TOOLS, ToolError, type Json, type RpcRequest } from '../src/tools.js';
import { CORS, json } from '../src/http.js';
import { VERSION } from '../src/version.js';

function handle(msg: RpcRequest): Json | null {
  const id = msg.id ?? null;
  const ok = (result: Json) => ({ jsonrpc: '2.0', id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'Invalid request');
  // Notifications have no id and get no answer.
  if (msg.id === undefined) return null;
  const params = (msg.params ?? {}) as Json;
  switch (msg.method) {
    case 'initialize': {
      const asked = String(params.protocolVersion ?? '');
      return ok({
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'two-clocks', title: 'Two Clocks', version: VERSION, websiteUrl: SITE },
        instructions: 'Use these tools for anything about time zones: converting a time between places, finding a fair meeting time, sharing out awkward hours for a weekly meeting, and making a link that shows a meeting or deadline in each person\'s own time. Places can be cities, countries or time zone ids.',
      });
    }
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: TOOLS });
    case 'tools/call': {
      const name = String(params.name ?? '');
      const run = HANDLERS[name];
      if (!run) return fail(-32602, `Unknown tool: ${name}`);
      try {
        const { text, data } = run((params.arguments ?? {}) as Json);
        return ok({ content: [{ type: 'text', text }], structuredContent: data, isError: false });
      } catch (e) {
        const message = e instanceof ToolError ? e.message : 'Something went wrong working that out.';
        return ok({ content: [{ type: 'text', text: message }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}

export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  if (raw.length > 64_000) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large' } }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
  if (Array.isArray(body)) {
    const out = body.slice(0, 20).map((m) => handle(m as RpcRequest)).filter((x) => x !== null);
    return out.length ? json(out) : new Response(null, { status: 202, headers: CORS });
  }
  const out = handle(body as RpcRequest);
  return out ? json(out) : new Response(null, { status: 202, headers: CORS });
}

// This server never pushes messages, so there is no event stream to open.
export function GET(): Response {
  return new Response('Two Clocks MCP server. Add ' + SITE + '/api/mcp as a custom connector in your AI assistant. It answers JSON-RPC requests sent with POST.', {
    status: 405, headers: { Allow: 'POST, OPTIONS', 'Content-Type': 'text/plain; charset=utf-8', ...CORS },
  });
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

export const _test = { handle };
