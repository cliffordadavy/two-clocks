// Workflow link: GET or POST /api/meeting-times. See the README, "Use it in your workflows".
import { preflight, restTool } from '../src/http.js';

const run = restTool('find_meeting_time');
export const GET = run;
export const POST = run;
export const OPTIONS = preflight;
