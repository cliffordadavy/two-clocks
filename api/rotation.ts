// Workflow link: GET or POST /api/rotation. See the README, "Use it in your workflows".
import { preflight, restTool } from '../src/http.js';

const run = restTool('plan_fair_rotation');
export const GET = run;
export const POST = run;
export const OPTIONS = preflight;
