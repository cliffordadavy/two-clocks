// Workflow link: GET or POST /api/invite returns a calendar invite file (.ics).
// Its notes carry the Two Clocks link, so each person can see the time where they are.
import { argsFrom, CORS, json, preflight } from '../src/http.js';
import { inviteFile, ToolError } from '../src/tools.js';

async function run(request: Request): Promise<Response> {
  try {
    const { name, body } = inviteFile(await argsFrom(request));
    return new Response(body, {
      headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store', ...CORS },
    });
  } catch (e) {
    return json({ error: e instanceof ToolError ? e.message : 'Could not make the calendar invite.' }, 400);
  }
}

export const GET = run;
export const POST = run;
export const OPTIONS = preflight;
