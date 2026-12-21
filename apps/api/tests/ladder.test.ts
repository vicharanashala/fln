import assert from 'node:assert';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app';
import { loadQuestionBank } from '../src/questionBank';
import { memoryRepos } from '../src/repos';
import type { User } from '../src/types';

const hash = bcrypt.hashSync('Correct-horse1!', 4);
const users: User[] = [
  { id: 'u_super', email: 'super@fln.test', name: 'Super', role: 'superadmin', passwordHash: hash },
  { id: 'u_t1', email: 't1@fln.test', name: 'Teacher 1', role: 'teacher', schoolId: 'A', passwordHash: hash },
];
const repos = memoryRepos({ users, schools: [{ id: 'A', name: 'School A' }] });
const PIC = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

let base = '';
let closeApp: () => void = () => {};
before(() => new Promise<void>(resolve => {
  const server = createApp({ repos, auth: { jwtSecret: 'x'.repeat(40), tokenHours: 1, bcryptCost: 4 }, bank: loadQuestionBank() }).listen(0, () => {
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    closeApp = () => server.close();
    resolve();
  });
}));
after(() => closeApp());

async function call(path: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const res = await fetch(base + path, {
    method: opts.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    signal: AbortSignal.timeout(5000),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}
const login = async (email: string) => (await call('/api/auth/login', { method: 'POST', body: { email, password: 'Correct-horse1!' } })).json.token as string;

describe('worksheet ladder builder', () => {
  let su = '';
  let teacher = '';
  before(async () => { su = await login('super@fln.test'); teacher = await login('t1@fln.test'); });

  it('is for the superadmin only', async () => {
    assert.equal((await call('/api/ladder/tracks')).status, 401);
    assert.equal((await call('/api/ladder/tracks', { token: teacher })).status, 403);
    assert.equal((await call('/api/ladder/tracks', { method: 'POST', token: teacher, body: { name: 'x' } })).status, 403);
  });

  it('adds sheets to the end of a track, reorders them, tags and removes them', async () => {
    const t = (await call('/api/ladder/tracks', { method: 'POST', token: su, body: { name: '  Dots first ' } })).json.track;
    assert.equal(t.name, 'Dots first');
    const ids: string[] = [];
    for (const name of ['a.jpg', 'b.jpg', 'c.jpg']) {
      const r = await call(`/api/ladder/tracks/${t.id}/sheets`, { method: 'POST', token: su, body: { name, image: PIC } });
      assert.equal(r.status, 201);
      ids.push(r.json.sheet.id);
    }
    let list = (await call(`/api/ladder/tracks/${t.id}/sheets`, { token: su })).json.sheets;
    assert.deepEqual(list.map((s: { name: string }) => s.name), ['a.jpg', 'b.jpg', 'c.jpg']);

    const moved = await call(`/api/ladder/tracks/${t.id}`, { method: 'PATCH', token: su, body: { order: [ids[2], ids[0], ids[1]] } });
    assert.equal(moved.status, 200);
    list = (await call(`/api/ladder/tracks/${t.id}/sheets`, { token: su })).json.sheets;
    assert.deepEqual(list.map((s: { name: string }) => s.name), ['c.jpg', 'a.jpg', 'b.jpg']);

    const tagged = await call(`/api/ladder/sheets/${ids[0]}`, { method: 'PATCH', token: su, body: { skill: ' SK 1.1 ' } });
    assert.equal(tagged.json.sheet.skill, 'SK 1.1');

    assert.equal((await call(`/api/ladder/sheets/${ids[1]}`, { method: 'DELETE', token: su })).status, 204);
    list = (await call(`/api/ladder/tracks/${t.id}/sheets`, { token: su })).json.sheets;
    assert.deepEqual(list.map((s: { name: string }) => s.name), ['c.jpg', 'a.jpg']);
    assert.deepEqual((await call('/api/ladder/tracks', { token: su })).json.tracks[0].order, [ids[2], ids[0]]);
  });

  it('refuses an order that drops, repeats or invents a sheet', async () => {
    const t = (await call('/api/ladder/tracks', { method: 'POST', token: su, body: { name: 'Second' } })).json.track;
    const a = (await call(`/api/ladder/tracks/${t.id}/sheets`, { method: 'POST', token: su, body: { name: 'a.jpg', image: PIC } })).json.sheet.id;
    const b = (await call(`/api/ladder/tracks/${t.id}/sheets`, { method: 'POST', token: su, body: { name: 'b.jpg', image: PIC } })).json.sheet.id;
    for (const order of [[a], [a, a], [a, b, 'ls_x'], [a, 'ls_x'], 'a,b']) {
      assert.equal((await call(`/api/ladder/tracks/${t.id}`, { method: 'PATCH', token: su, body: { order } })).status, 400, JSON.stringify(order));
    }
    assert.equal((await call(`/api/ladder/tracks/${t.id}`, { method: 'PATCH', token: su, body: { name: '' } })).status, 400);
  });

  it('refuses a bad picture, a bad skill and unknown ids', async () => {
    const t = (await call('/api/ladder/tracks', { method: 'POST', token: su, body: { name: 'Third' } })).json.track;
    const bad = async (body: unknown) => (await call(`/api/ladder/tracks/${t.id}/sheets`, { method: 'POST', token: su, body })).status;
    assert.equal(await bad({ name: 'a.jpg', image: 'http://evil/x.jpg' }), 400);
    assert.equal(await bad({ name: 'a.jpg', image: 'data:text/html;base64,PGI+' }), 400);
    assert.equal(await bad({ name: 'a.jpg', image: `data:image/jpeg;base64,${'A'.repeat(200_001)}` }), 400);
    assert.equal(await bad({ name: '', image: PIC }), 400);
    assert.equal(await bad({ name: 'a.jpg', image: PIC, skill: 'x'.repeat(41) }), 400);
    assert.equal((await call('/api/ladder/tracks/nope/sheets', { method: 'POST', token: su, body: { name: 'a.jpg', image: PIC } })).status, 404);
    assert.equal((await call('/api/ladder/tracks/nope/sheets', { token: su })).status, 404);
    assert.equal((await call('/api/ladder/tracks/nope', { method: 'PATCH', token: su, body: { name: 'z' } })).status, 404);
    assert.equal((await call('/api/ladder/sheets/nope', { method: 'PATCH', token: su, body: { skill: 'a' } })).status, 404);
    assert.equal((await call('/api/ladder/sheets/nope', { method: 'DELETE', token: su })).status, 404);
  });

  it('deleting a track deletes its sheets', async () => {
    const t = (await call('/api/ladder/tracks', { method: 'POST', token: su, body: { name: 'Gone' } })).json.track;
    await call(`/api/ladder/tracks/${t.id}/sheets`, { method: 'POST', token: su, body: { name: 'a.jpg', image: PIC } });
    assert.equal((await call(`/api/ladder/tracks/${t.id}`, { method: 'DELETE', token: su })).status, 204);
    assert.equal((await call(`/api/ladder/tracks/${t.id}`, { method: 'DELETE', token: su })).status, 404);
    assert.deepEqual(await repos.ladder.sheets(t.id), []);
  });

  it('keeps a full-size page apart from the lists, and stores what a sheet asks for', async () => {
    const t = (await call('/api/ladder/tracks', { method: 'POST', token: su, body: { name: 'Full pages' } })).json.track;
    const a = (await call(`/api/ladder/tracks/${t.id}/sheets`, { method: 'POST', token: su, body: { name: 'a.jpg', image: PIC } })).json.sheet;
    const b = (await call(`/api/ladder/tracks/${t.id}/sheets`, { method: 'POST', token: su, body: { name: 'b.jpg', image: PIC, full: PIC } })).json.sheet;
    assert.equal(a.hasFull, undefined);
    assert.equal(b.hasFull, true);
    assert.equal((await call(`/api/ladder/sheets/${a.id}/full`, { token: su })).json.image, null);
    assert.equal((await call(`/api/ladder/sheets/${b.id}/full`, { token: su })).json.image, PIC);
    const put = await call(`/api/ladder/sheets/${a.id}/full`, { method: 'PUT', token: su, body: { image: PIC } });
    assert.equal(put.json.sheet.hasFull, true);
    const list = (await call(`/api/ladder/tracks/${t.id}/sheets`, { token: su })).json.sheets as Record<string, unknown>[];
    assert.ok(list.every(s => s.hasFull === true && !('full' in s)));
    assert.equal((await call(`/api/ladder/sheets/${a.id}/full`, { method: 'PUT', token: su, body: { image: 'http://x/y.jpg' } })).status, 400);
    assert.equal((await call('/api/ladder/sheets/nope/full', { token: su })).status, 404);
    assert.equal((await call('/api/ladder/sheets/nope/full', { method: 'PUT', token: su, body: { image: PIC } })).status, 404);

    const design = { kind: 'circle', expected: 'Circle the ball', zones: [{ id: 'z1', x: 0.1, y: 0.1, w: 0.3, h: 0.3, role: 'target', label: 'ball' }, { id: 'z2', x: 0.6, y: 0.1, w: 0.9, h: 0.3, role: 'distractor' }] };
    const saved = await call(`/api/ladder/sheets/${a.id}`, { method: 'PATCH', token: su, body: { design } });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.sheet.design.zones[1].w, 0.4, 'a zone cannot run off the page');
    assert.equal(saved.json.sheet.skill, '');
    const keep = await call(`/api/ladder/sheets/${a.id}`, { method: 'PATCH', token: su, body: { skill: 'shapes' } });
    assert.equal(keep.json.sheet.design.kind, 'circle', 'tagging a skill leaves the design alone');
    for (const bad of [{ kind: 'dance', zones: [] }, { kind: 'circle', zones: 'x' }, { kind: 'circle', zones: [{ x: 2, y: 0, w: 0.1, h: 0.1, role: 'target' }] }, { kind: 'circle', zones: [{ x: 0, y: 0, w: 0.1, h: 0.1, role: 'maybe' }] }]) {
      assert.equal((await call(`/api/ladder/sheets/${a.id}`, { method: 'PATCH', token: su, body: { design: bad } })).status, 400, JSON.stringify(bad));
    }
    assert.equal((await call(`/api/ladder/sheets/${a.id}`, { method: 'PATCH', token: su, body: {} })).status, 400);
  });
});
