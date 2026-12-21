import { describe, expect, it } from 'vitest';
import { agentMarkerIn, CLOUD_FOOTER } from './agent-comment.ts';
import {
	applyCommand,
	findStatus,
	isStatusComment,
	labelChanges,
	legacyMarks,
	liveLease,
	parseStatus,
	refuse,
	renderStatus,
	STATES,
	STATUS_MARK,
	ticketView,
	writeStatus,
	type Command,
	type RestApi,
	type StatusRecord,
	type TicketComment
} from './status.ts';

const APP = 'robotech-runner[bot]';
const NOW = new Date('2026-12-14T20:00:00Z');
const LATER = '2026-12-15T02:30:00.000Z';
const AT = (h: number) => new Date(NOW.getTime() + h * 3_600_000).toISOString();

const status = (rec: StatusRecord, author = APP, extra: Partial<TicketComment> = {}) => ({
	author,
	body: renderStatus(rec),
	...extra
});
const step = (prev: StatusRecord | null, cmd: Command, h = 0) =>
	applyCommand(prev, cmd, new Date(NOW.getTime() + h * 3_600_000));

describe('the status comment', () => {
	it('round-trips its record and starts with the mark', () => {
		const rec: StatusRecord = { state: 'held', reason: 'waits on --> David\'s "OK"', card: 12 };
		const body = renderStatus(rec);
		expect(body.startsWith(STATUS_MARK)).toBe(true);
		expect(isStatusComment(body)).toBe(true);
		expect(parseStatus(body)).toEqual(rec);
		// The reason cannot close the HTML comment the record sits in.
		expect(body.split('\n')[1]!.split('-->').length).toBe(2);
	});
	it('is an agent comment, so the verdict lock never reads it as David', () => {
		expect(agentMarkerIn(renderStatus({ state: 'open' }))).toBe('<!-- status');
	});
	it('ends with a footer when one is given', () => {
		expect(renderStatus({ state: 'open' }, { footer: CLOUD_FOOTER }).endsWith(CLOUD_FOOTER)).toBe(
			true
		);
	});
	it('is not read from a quote: only a body that starts with the mark', () => {
		const quoted = '`<!-- status -->` is how a status comment starts';
		expect(parseStatus(quoted)).toBeNull();
		expect(parseStatus('```\n' + renderStatus({ state: 'claimed' }) + '\n```')).toBeNull();
		expect(parseStatus(`${STATUS_MARK}\nno data`)).toBeNull();
	});
	it('keeps the newest record when a writer had to post a second one', () => {
		const old = status({ state: 'claimed', updated: AT(0) });
		const fresh = status({ state: 'held', reason: 'x', updated: AT(1) });
		expect(findStatus([fresh, old])?.record.state).toBe('held');
		expect(findStatus([old, fresh])?.record.state).toBe('held');
	});
	it('ignores a status comment from anyone untrusted', () => {
		expect(findStatus([status({ state: 'held', reason: 'x' }, 'mallory')])).toBeNull();
		expect(findStatus([status({ state: 'open' }, 'github-actions[bot]')])).not.toBeNull();
	});
	it('names a state list #1447 can add `revising` to; an unknown state holds nothing', () => {
		expect(STATES).toContain('claimed');
		const v = ticketView([
			status({
				state: 'revising',
				note: 'pod shading: three new looks',
				who: 'x',
				run: 'r',
				until: LATER
			})
		]);
		expect(v.state).toBe('revising');
		expect(v.claim).toBeNull();
		expect(v.hold).toBeNull();
		expect(renderStatus({ state: 'revising', note: 'n' })).toContain('**Revising**: n.');
	});
});

describe('card revision (#1447)', () => {
	it('lists revising and settled as states', () => {
		expect(STATES).toContain('revising');
		expect(STATES).toContain('settled');
	});
	it('marks a card revising with what David asked for', () => {
		const rec = applyCommand(null, { kind: 'revising', note: 'three new pod looks' }, NOW);
		expect(rec).toMatchObject({ state: 'revising', note: 'three new pod looks' });
		expect(renderStatus(rec)).toContain('**Revising**: three new pod looks.');
		expect(refuse({ kind: 'revising', note: ' ' })).toMatch(/one-line summary/);
		expect(labelChanges({ kind: 'revising', note: 'n' })).toEqual({ add: [], remove: [] });
	});
	it('clears revising when the revision overtakes the card', () => {
		const revising = applyCommand(null, { kind: 'revising', note: 'n' }, NOW);
		const after = applyCommand(revising, { kind: 'overtaken', by: 1500 }, NOW);
		expect(after.state).toBe('open');
		expect(after.overtaken).toBe(1500);
		expect(after.note).toBeUndefined();
		const v = ticketView([status(after)]);
		expect(v.state).toBe('open');
		expect(v.overtaken).toBe(1500);
	});
	it('settles an answered card that needs no follow-up, with a note', () => {
		const rec = applyCommand(null, { kind: 'settled', note: 'A keeps what shipped' }, NOW);
		expect(rec).toMatchObject({ state: 'settled', note: 'A keeps what shipped' });
		expect(renderStatus(rec)).toContain('**Settled**: A keeps what shipped.');
		expect(refuse({ kind: 'settled', note: '' })).toMatch(/one-line/);
	});
});

describe('state changes', () => {
	it('claims, renews and releases, keeping the claim time', () => {
		const a = step(null, { kind: 'claim', who: 'tower-cloud', run: 'ov-1', until: LATER });
		expect(a).toMatchObject({ state: 'claimed', who: 'tower-cloud', run: 'ov-1', until: LATER });
		expect(a.since).toBe(NOW.toISOString());
		const b = step(a, { kind: 'claim', who: 'tower-cloud', run: 'ov-1', until: AT(9) }, 1);
		expect(b.until).toBe(AT(9));
		expect(b.since).toBe(NOW.toISOString());
		expect(b.updated).toBe(AT(1));
		const c = step(b, { kind: 'release', card: 40, note: 'PR #41 waits on the card' }, 2);
		expect(c).toMatchObject({ state: 'released', who: 'tower-cloud', run: 'ov-1', card: 40 });
		expect(c.until).toBeUndefined();
		expect(c.since).toBe(AT(2));
	});
	it('holds and unholds', () => {
		const h = step(null, { kind: 'hold', reason: 'asset pack not downloaded' });
		expect(h).toMatchObject({ state: 'held', reason: 'asset pack not downloaded' });
		const u = step(h, { kind: 'unhold' }, 1);
		expect(u.state).toBe('open');
		expect(u.reason).toBeUndefined();
	});
	it('records the tickets a hold waits on, and a new hold restarts its clock (#2016)', () => {
		const h = step(null, { kind: 'hold', reason: 'needs the boss rig', on: [1771] });
		expect(h).toMatchObject({ state: 'held', on: [1771], since: NOW.toISOString() });
		expect(renderStatus(h)).toContain('**Held**: needs the boss rig, after #1771.');
		expect(ticketView([status(h)]).hold).toMatchObject({ on: [1771] });
		const again = step(h, { kind: 'hold', reason: 'waits on respawn' }, 3);
		expect(again.on).toBeUndefined();
		expect(again.since).toBe(AT(3));
		expect(step(h, { kind: 'unhold' }, 1).on).toBeUndefined();
	});
	it('runs a follow-up lease on a PR and ends it', () => {
		const f = step(null, { kind: 'follow-up', who: 'tower-cloud', run: 'fu-1', until: LATER });
		expect(f).toMatchObject({ state: 'follow-up', run: 'fu-1', until: LATER });
		expect(step(f, { kind: 'follow-up-done', run: 'fu-1' }, 1)).toMatchObject({ state: 'open' });
	});
	it('records overtaken and stuck beside any state, and keeps them through changes', () => {
		const c = step(null, { kind: 'claim', who: 'w', run: 'r', until: LATER });
		const s = step(c, { kind: 'stuck', key: 'abc1234 conflict' });
		expect(s).toMatchObject({ state: 'claimed', run: 'r', stuck: 'abc1234 conflict' });
		const o = step(s, { kind: 'overtaken', by: 99 });
		const r = step(o, { kind: 'release' });
		expect(r).toMatchObject({ state: 'released', stuck: 'abc1234 conflict', overtaken: 99 });
	});
	it('keeps fields a newer writer added', () => {
		const r = step({ state: 'open', future: 'x' }, { kind: 'hold', reason: 'y' });
		expect(r['future']).toBe('x');
	});
	it('moves the labels that show the state', () => {
		expect(labelChanges({ kind: 'claim', who: 'w', run: 'r', until: LATER })).toEqual({
			add: ['in-progress'],
			remove: ['held']
		});
		expect(labelChanges({ kind: 'hold', reason: 'x' })).toEqual({
			add: ['held'],
			remove: ['in-progress']
		});
		expect(labelChanges({ kind: 'release' }).remove).toEqual(['in-progress']);
		expect(labelChanges({ kind: 'release', note: 'gave up: blocked on #9' }).remove).toEqual([
			'in-progress'
		]);
		expect(labelChanges({ kind: 'unhold' }).remove).toEqual(['held']);
	});

	it('keeps in-progress on a release that names its PR, until it lands (David, 2026-12-15)', () => {
		expect(labelChanges({ kind: 'release', note: 'PR #41: the fix' })).toEqual({
			add: [],
			remove: []
		});
		expect(labelChanges({ kind: 'release', card: 40, note: 'PR #41 waits on the card' })).toEqual({
			add: [],
			remove: []
		});
		expect(labelChanges({ kind: 'overtaken', by: 1 })).toEqual({ add: [], remove: [] });
	});
	const OWNER_ONLY = [
		'Needs download: low-poly-sci-fi-station-modular-kit not found on disk (assets/private/x)',
		'needs a download',
		'upload the screenshot',
		'provide the model file',
		'supply a file for the kit',
		'needs install of the toolchain',
		'must buy the asset pack',
		'sign in to Sketchfab',
		'create an account on the site',
		'needs access granted to the repo',
		'waiting for approval',
		'kit not found on disk',
		'waiting on David',
		'needs his OK'
	];
	const AGENT_SIDE = [
		'after #12 merges',
		'waits on #1771 to land',
		'waiting on a perf measurement',
		'ci is red on main',
		'PR #55 is in review',
		'blocked by the shadows sweep'
	];
	it.each(OWNER_ONLY)('refuses an owner-only hold with no card: %s', (reason) => {
		expect(refuse({ kind: 'hold', reason })).toMatch(/card/);
		expect(refuse({ kind: 'hold', reason, card: 7 })).toBeNull();
	});
	it.each(AGENT_SIDE)('allows an agent-side hold with no card: %s', (reason) => {
		expect(refuse({ kind: 'hold', reason })).toBeNull();
	});

	it('refuses a hold on David with no card: every wait on David is a card', () => {
		expect(refuse({ kind: 'hold', reason: 'deletes files: waiting on David' })).toMatch(/card/);
		expect(refuse({ kind: 'hold', reason: 'needs his OK' })).toMatch(/card/);
		expect(refuse({ kind: 'hold', reason: 'waiting on David', card: 7 })).toBeNull();
		expect(refuse({ kind: 'hold', reason: 'after #12 merges' })).toBeNull();
		expect(refuse({ kind: 'hold', reason: '  ' })).toMatch(/reason/);
		expect(refuse({ kind: 'claim', who: 'w', run: 'r', until: 'soon' })).toMatch(/time/);
	});
});

describe('reading a ticket', () => {
	it('reads the claim, follow-up and hold from the status comment', () => {
		const claimed = ticketView([status({ state: 'claimed', who: 'w', run: 'r', until: LATER })]);
		expect(claimed.claim).toEqual({ who: 'w', run: 'r', until: LATER });
		expect(liveLease(claimed.claim, NOW)).not.toBeNull();
		expect(liveLease(claimed.claim, new Date(LATER))).toBeNull();
		expect(claimed.everClaimed).toBe(true);
		const fu = ticketView([status({ state: 'follow-up', who: 'w', run: 'r', until: LATER })]);
		expect(fu.followUp?.run).toBe('r');
		expect(fu.claim).toBeNull();
		const held = ticketView([status({ state: 'held', reason: 'x', card: 5, since: AT(0) })]);
		expect(held.hold).toEqual({ reason: 'x', at: AT(0), card: 5 });
		const rel = ticketView([status({ state: 'released', who: 'w', card: 9, since: AT(0) })]);
		expect(rel.waiting).toEqual({ card: 9, at: AT(0) });
	});

	it('still reads every old tag on a ticket with no status comment', () => {
		const c = (body: string, at = AT(0)): TicketComment => ({ author: APP, body, at });
		const v = ticketView(
			[
				c(`<!-- claim: tower-cloud run=a until=${LATER} -->`),
				c('<!-- hold: waits on #5 -->', AT(1)),
				c('<!-- overtaken: #77 -->', AT(2)),
				c('<!-- stuck: abc1234 conflict -->', AT(3)),
				c(`<!-- follow-up: tower-cloud run=f until=${LATER} -->`, AT(4))
			],
			{ author: APP, text: '' }
		);
		expect(v.claim?.run).toBe('a');
		expect(v.hold?.reason).toBe('waits on #5');
		expect(v.overtaken).toBe(77);
		expect(v.stuck).toEqual(['abc1234 conflict']);
		expect(v.followUp?.run).toBe('f');
		expect(v.state).toBe('held');
		const after = ticketView([
			c(`<!-- claim: tower-cloud run=a until=${LATER} -->`),
			c('<!-- release: tower-cloud run=a -->\nWaiting on #40: the card.', AT(1)),
			c('<!-- unhold -->', AT(2)),
			c('<!-- follow-up-done: tower-cloud run=f -->', AT(3))
		]);
		expect(after.claim).toBeNull();
		expect(after.waiting).toEqual({ card: 40, at: AT(1) });
		expect(after.state).toBe('released');
	});

	it('reads a hold in the body, and lets a later status lift it', () => {
		const body = { author: APP, text: '<!-- hold: waits for #1354 -->', at: AT(-5) };
		expect(ticketView([], body).hold?.reason).toBe('waits for #1354');
		const claimed = status({ state: 'claimed', who: 'w', run: 'r', until: LATER, updated: AT(0) });
		expect(ticketView([claimed], body).hold).toBeNull();
	});

	it('lets a status supersede every old tag before it, and an old tag after it count', () => {
		const old: TicketComment = {
			author: APP,
			body: '<!-- hold: waiting on his OK -->',
			at: AT(0)
		};
		const st = status({ state: 'open', updated: AT(1) });
		expect(ticketView([old, st]).hold).toBeNull();
		const late: TicketComment = { author: APP, body: '<!-- hold: late -->', at: AT(2) };
		expect(ticketView([old, st, late]).hold?.reason).toBe('late');
	});

	it('never counts a tag quoted in code, or one from an untrusted author', () => {
		const quoted = [
			'Use `<!-- hold: x -->` to hold.',
			'```\n<!-- claim: w run=r until=' + LATER + ' -->\n```'
		].join('\n');
		expect(legacyMarks(quoted)).toEqual([]);
		const v = ticketView([
			{ author: APP, body: quoted, at: AT(0) },
			{ author: 'mallory', body: `<!-- claim: m run=r until=${LATER} -->`, at: AT(1) }
		]);
		expect(v.claim).toBeNull();
		expect(v.hold).toBeNull();
		expect(ticketView([], { author: 'mallory', text: '<!-- hold: x -->' }).hold).toBeNull();
	});

	it('collects stuck keys from old tags, then the status', () => {
		const v = ticketView([
			{ author: 'github-actions[bot]', body: '<!-- stuck: abc1234 conflict -->', at: AT(0) },
			status({ state: 'open', stuck: 'def5678 ci-red', updated: AT(1) })
		]);
		expect(v.stuck).toEqual(['abc1234 conflict', 'def5678 ci-red']);
	});
});

describe('writeStatus over REST', () => {
	function fakeApi(
		comments: { id: number; user: { login: string }; body: string }[],
		refuseEdit = false
	) {
		const calls: { method: string; path: string; body?: unknown }[] = [];
		const api: RestApi = async <T>(
			path: string,
			init: { method?: string; body?: unknown } = {}
		) => {
			const method = init.method ?? 'GET';
			calls.push({ method, path, ...(init.body ? { body: init.body } : {}) });
			if (method === 'GET' && path.startsWith('/issues/7/comments')) return comments as T;
			if (method === 'PATCH' && refuseEdit) throw new Error('PATCH: 403');
			return {} as T;
		};
		return { api, calls };
	}
	const claim: Command = { kind: 'claim', who: 'tower-cloud', run: 'r', until: LATER };

	it('posts the first status comment', async () => {
		const f = fakeApi([]);
		const w = await writeStatus(f.api, 7, claim, { now: NOW });
		expect(w.edited).toBe(false);
		const post = f.calls.find((c) => c.method === 'POST');
		expect(post?.path).toBe('/issues/7/comments');
		expect(parseStatus((post?.body as { body: string }).body)?.state).toBe('claimed');
	});

	it('edits the status comment in place, keeping a cloud footer it had', async () => {
		const body = renderStatus({ state: 'open', updated: AT(-1) }, { footer: CLOUD_FOOTER });
		const f = fakeApi([{ id: 55, user: { login: 'baldie' }, body }]);
		const w = await writeStatus(f.api, 7, claim, { now: NOW });
		expect(w.edited).toBe(true);
		const patch = f.calls.find((c) => c.method === 'PATCH');
		expect(patch?.path).toBe('/issues/comments/55');
		expect((patch?.body as { body: string }).body.endsWith(CLOUD_FOOTER)).toBe(true);
	});

	it('posts a newer comment when the edit is refused', async () => {
		const body = renderStatus({ state: 'open', updated: AT(-1) });
		const f = fakeApi([{ id: 55, user: { login: APP }, body }], true);
		const w = await writeStatus(f.api, 7, claim, { now: NOW });
		expect(w.edited).toBe(false);
		expect(f.calls.map((c) => c.method)).toEqual(['GET', 'PATCH', 'POST']);
	});

	it('refuses a hold on David with no card, and writes nothing', async () => {
		const f = fakeApi([]);
		await expect(
			writeStatus(f.api, 7, { kind: 'hold', reason: 'David must pick' }, { now: NOW })
		).rejects.toThrow(/card/);
		expect(f.calls).toEqual([]);
	});
});
