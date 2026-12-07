import { describe, expect, it } from 'vitest';
import { POST as mcpPost, GET as mcpGet } from '../api/mcp';
import { GET as convertGet } from '../api/convert';
import { POST as linkPost } from '../api/link';
import { GET as inviteGet } from '../api/invite';
import { parseShared } from '../src/calendar';

const rpc = async (body: unknown) => {
  const res = await mcpPost(new Request('https://x.test/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, body: res.status === 202 ? null : await res.json() };
};

describe('AI connector (MCP)', () => {
  it('starts a session and lists the four tools', async () => {
    const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    expect(init.body.result.protocolVersion).toBe('2025-06-18');
    expect(init.body.result.capabilities.tools).toBeDefined();
    expect((await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
    const list = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    expect(list.body.result.tools.map((t: { name: string }) => t.name)).toEqual(['convert_time', 'find_meeting_time', 'plan_fair_rotation', 'make_share_link']);
  });

  it('converts a time, with the day shift', async () => {
    const r = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'convert_time', arguments: { from: 'New York', to: ['Vietnam'], date: '2026-12-08', time: '20:00' } } });
    const vn = r.body.result.structuredContent.places[1];
    expect(vn.zone).toBe('Asia/Ho_Chi_Minh');
    expect(vn.date).toBe('2026-12-09');
    expect(vn.time).toBe('08:00');
    expect(vn.day_shift).toBe('Next day');
  });

  it('makes a deadline link that opens as a deadline', async () => {
    const r = await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'make_share_link', arguments: { title: 'Proposal due', place: 'London', date: '2026-12-18', time: '17:00', deadline: true } } });
    const d = r.body.result.structuredContent;
    const m = parseShared(new URL(d.share_link).hash)!;
    expect(m.kind).toBe('deadline');
    expect(m.start).toBe('2026-12-18T17:00:00.000Z');
    expect(d.embed_code).toContain('/embed.html#m=');
    expect(d.invite_file_link).toContain('/api/invite?');
  });

  it('knows cities that are not a time zone of their own', async () => {
    const r = await rpc({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'convert_time', arguments: { from: 'Pittsburgh', to: ['Hanoi'], date: '2026-12-08', time: '20:00' } } });
    const [pgh, hn] = r.body.result.structuredContent.places;
    expect(pgh.zone).toBe('America/New_York');
    expect(hn.zone).toBe('Asia/Ho_Chi_Minh');
    expect(hn.time).toBe('08:00');
  });

  it('gives a plain error for an unknown place instead of failing', async () => {
    const r = await rpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'convert_time', arguments: { from: 'Atlantis', to: ['Tokyo'] } } });
    expect(r.body.result.isError).toBe(true);
    expect(r.body.result.content[0].text).toContain('Atlantis');
  });

  it('rejects unknown methods and says GET is not used', async () => {
    expect((await rpc({ jsonrpc: '2.0', id: 6, method: 'nope' })).body.error.code).toBe(-32601);
    expect(mcpGet().status).toBe(405);
  });
});

describe('workflow links', () => {
  it('GET /api/convert reads lists from the query string', async () => {
    const res = await convertGet(new Request('https://x.test/api/convert?from=Tokyo&to=London,New%20York&date=2026-07-01&time=09:00'));
    const d = await res.json();
    expect(d.places.map((p: { zone: string }) => p.zone)).toEqual(['Asia/Tokyo', 'Europe/London', 'America/New_York']);
    expect(d.places[1].time).toBe('01:00');
  });

  it('POST /api/link takes JSON, like an n8n HTTP Request step', async () => {
    const res = await linkPost(new Request('https://x.test/api/link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Weekly sync', place: 'Asia/Ho_Chi_Minh', date: '2026-12-10', time: '09:00', minutes: 45 }) }));
    const d = await res.json();
    expect(parseShared(new URL(d.share_link).hash)!.minutes).toBe(45);
  });

  it('GET /api/invite returns a calendar file carrying the share link', async () => {
    const res = await inviteGet(new Request('https://x.test/api/invite?title=Weekly%20sync&place=Tokyo&date=2026-12-10&time=09:00&minutes=30'));
    expect(res.headers.get('content-type')).toContain('text/calendar');
    const ics = (await res.text()).replace(/\r?\n /g, '');
    expect(ics).toContain('DTSTART:20261210T000000Z');
    expect(ics).toContain('DTEND:20261210T003000Z');
    expect(ics).toContain('URL:https://two-clocks-gamma.vercel.app/#m=');
  });

  it('bad input gets a 400 with a readable message', async () => {
    const res = await convertGet(new Request('https://x.test/api/convert?from=Tokyo&to=London&date=12/10/2026&time=09:00'));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('2026-12-08');
  });
});
