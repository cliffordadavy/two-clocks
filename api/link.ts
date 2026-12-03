// Workflow link: GET or POST /api/link. See the README, "Use it in your workflows".
import { preflight, restTool } from '../src/http.js';

const run = restTool('make_share_link');
export const GET = run;
export const POST = run;
export const OPTIONS = preflight;
