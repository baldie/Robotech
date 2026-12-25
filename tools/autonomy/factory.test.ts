// The silence timer and the shutdown (#2794), end to end on a fake clock and
// an in-memory GitHub: nothing here reaches the real one.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLOUD_FOOTER, DAVID_ID } from './agent-comment.ts';
import { plan, render, type Issue } from './dispatch.ts';
import { runFactory } from './factory.ts';
import { shutdownNotice } from './nudge.ts';
import {
	factoryStop,
	isContact,
	isCrewOwn,
	readTimer,
	SCHEDULED_RUNS,
	toControl,
	type RawRow
} from './shutdown.ts';
import { runStatus } from './status-cli.ts';
import type { RestApi } from './status.ts';

const ROOT = resolve(__dirname, '../..');
const T0 = Date.parse('2027-01-01T00:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The repo's comments and issues, and a clock the test moves. */
class World {
	now = new Date(T0);
	backlog: number[] = [];
	claimed: { number: number; since: string | null }[] = [];
	claimsBroken = false;
	thread: RawRow[] = [];
	elsewhere: RawRow[] = [];
	reviews: RawRow[] = [];
	issues: RawRow[] = [];
	writes: string[] = [];
	broken: string | null = null;
	#id = 1;

	row(over: Partial<RawRow> & { body: string }): RawRow {
		return {
			id: this.#id++,
			user: { login: 'baldie', id: DAVID_ID },
			created_at: this.now.toISOString(),
			performed_via_github_app: null,
			...over
		};
	}
	api: RestApi = async <T>(path: string, init: { method?: string; body?: unknown } = {}) => {
		if (this.broken && path.includes(this.broken)) throw new Error(`GET ${path}: 502`);
		const method = init.method ?? 'GET';
		const agent = { performed_via_github_app: { slug: 'claude' } };
		if (method !== 'GET') {
			this.writes.push(`${method} ${path}`);
			const { body } = init.body as { body: string };
			if (method === 'POST') this.thread.push(this.row({ body, ...agent }));
			else this.thread.find((r) => path.endsWith(`/${r.id}`))!.body = body;
			return undefined as T;
		}
		const [base, query] = path.split('?') as [string, string];
		const q = new URLSearchParams(query);
		const rows =
			base === '/issues/43/comments'
				? this.thread
				: base === '/issues/comments'
					? [...this.thread, ...this.elsewhere]
					: base === '/pulls/comments'
						? this.reviews
						: base === '/issues'
							? this.issues
							: [];
		const page = Number(q.get('page') ?? 1);
		return rows.slice((page - 1) * 100, page * 100) as T;
	};
	run(verb: string, ...args: string[]) {
		return runFactory(verb, args, {
			api: this.api,
			backlog: async () => this.backlog,
			claimed: async () => {
				if (this.claimsBroken) throw new Error('claims: 502');
				return this.claimed;
			},
			now: this.now,
			footer: CLOUD_FOOTER
		});
	}
	async tick(...args: string[]) {
		return (await this.run('tick', ...args)).lines.join('\n');
	}
	at(days: number, hours = 0) {
		this.now = new Date(T0 + days * DAY + hours * HOUR);
	}
	timer = () => readTimer(this.thread.map(toControl)).startedAt;
	stop = () => factoryStop(this.thread.map(toControl))?.kind ?? null;
	/** A dry backlog, the timer running since T0, and both warnings sent on time. */
	async warned() {
		await this.tick();
		this.at(7);
		await this.run('remind');
		this.at(13);
		await this.run('remind');
	}
}

const iso = (days: number, hours = 0) => new Date(T0 + days * DAY + hours * HOUR).toISOString();

describe('the silence timer', () => {
	it('starts when no non-bug work is left, not before', async () => {
		const w = new World();
		w.backlog = [12];
		expect(await w.tick()).toContain('#12');
		expect(w.writes).toEqual([]);
		w.backlog = [];
		expect(await w.tick()).toContain('timer started');
		expect(w.timer()).toBe(iso(0));
		w.at(3);
		expect(await w.tick()).toContain(`shutdown due ${iso(14)}`);
		expect(w.writes).toEqual(['POST /issues/43/comments']);
	});

	it('is cancelled when work turns up, editing its one comment', async () => {
		const w = new World();
		await w.tick();
		w.at(5);
		w.backlog = [99];
		expect(await w.tick()).toContain('timer cancelled');
		expect(w.timer()).toBeNull();
		w.at(6);
		w.backlog = [];
		await w.tick();
		expect(w.timer()).toBe(iso(6));
		expect(w.thread).toHaveLength(1);
	});

	describe('work claimed between two ticks (#3149)', () => {
		it('cancels the timer when a feature ticket was claimed after it started', async () => {
			const w = new World();
			await w.tick();
			expect(w.timer()).toBe(iso(0));
			// Freed and claimed between two hourly ticks: backlog never shows it.
			w.at(0, 1);
			w.claimed = [{ number: 3032, since: iso(0, 0.4) }];
			expect(await w.tick()).toMatch(/timer cancelled.*#3032/);
			expect(w.timer()).toBeNull();
		});

		it('leaves it running for a claim from before it started, or of unknown start', async () => {
			const w = new World();
			w.at(0, 1);
			await w.tick();
			w.at(0, 2);
			w.claimed = [
				{ number: 1, since: iso(0, 0.5) },
				{ number: 2, since: null }
			];
			expect(await w.tick()).toContain('nothing to do');
			expect(w.timer()).toBe(iso(0, 1));
		});

		it('says nothing and changes nothing when the claims cannot be read', async () => {
			const w = new World();
			await w.tick();
			w.at(0, 1);
			w.claimed = [{ number: 3032, since: iso(0, 0.5) }];
			w.claimsBroken = true;
			const writes = w.writes.length;
			const r = await w.run('tick');
			expect(r.code).toBe(1);
			expect(r.lines.join('\n')).toMatch(/UNREADABLE[^]*Roundtable/);
			expect(w.writes).toHaveLength(writes);
			expect(w.timer()).toBe(iso(0));
		});
	});

	const contacts: [string, (w: World) => void][] = [
		['a comment', (w) => w.elsewhere.push(w.row({ body: 'looks good' }))],
		['a comment naming a PR', (w) => w.elsewhere.push(w.row({ body: 'PR #12 broke the city' }))],
		['a verdict', (w) => w.elsewhere.push(w.row({ body: 'A' }))],
		['a review comment', (w) => w.reviews.push(w.row({ body: 'why?' }))],
		['a ticket he opens', (w) => w.issues.push(w.row({ body: 'the car shadow is jagged' }))],
		[
			'a playtest, whoever filed it',
			(w) =>
				w.issues.push(
					w.row({
						body: 'x',
						user: { login: 'robotech-runner[bot]', id: 5 },
						labels: [{ name: 'playtest' }]
					})
				)
		]
	];
	it.each(contacts)('%s from David starts the 14 days over', async (_, speak) => {
		const w = new World();
		await w.warned();
		w.at(13, 20);
		speak(w);
		w.at(14, 6);
		expect((await w.run('shutdown')).code).toBe(1);
		expect(await w.tick()).toContain('David was in touch');
		expect(w.timer()).toBe(iso(13, 20));
		w.at(20);
		expect(await w.tick()).toContain('nothing to do');
		w.at(21);
		expect(await w.tick()).toContain('day 7 reminder');
	});

	it('takes a chat contact an agent records, and only while a timer runs', async () => {
		const w = new World();
		expect((await w.run('contact', 'chat with Tower')).lines[0]).toContain('no timer');
		expect(w.writes).toEqual([]);
		await expect(w.run('contact')).rejects.toThrow(/where David spoke/);
		await w.tick();
		w.at(4);
		await w.run('contact', 'chat with Tower');
		w.at(4, 1);
		await w.tick();
		expect(w.timer()).toBe(iso(4));
	});

	it('does not take an agent posting under his login for him (#1064)', async () => {
		const w = new World();
		await w.warned();
		w.elsewhere.push(
			w.row({ body: 'PR open', performed_via_github_app: { slug: 'claude' } }),
			w.row({ body: `Done.\n\n${CLOUD_FOOTER}` }),
			w.row({ body: 'hello', user: { login: 'stranger', id: 7 } })
		);
		w.issues.push(
			w.row({
				body: 'x',
				user: { login: 'stranger', id: 7 },
				labels: [{ name: 'playtest' }]
			})
		);
		w.at(14);
		expect(await w.tick()).toContain('npm run factory -- shutdown');
		expect(isContact({ userId: 7, body: 'hi' })).toBe(false);
	});

	it('finds his comment past the first page', async () => {
		const w = new World();
		await w.tick();
		const app = { performed_via_github_app: { slug: 'claude' } };
		w.at(1);
		for (let k = 0; k < 150; k++) w.elsewhere.push(w.row({ body: 'log', ...app }));
		w.elsewhere.push(w.row({ body: 'hi' }));
		w.at(2);
		expect(await w.tick()).toContain('David was in touch');
	});
});

describe('the reminders', () => {
	it('fall due on day 7 and day 13, once each, and name the time and the way out', async () => {
		const w = new World();
		await w.tick();
		w.at(6, 23);
		expect((await w.run('remind')).lines[0]).toContain('no reminder is due');
		for (const day of [7, 13]) {
			w.at(day);
			expect(await w.tick()).toContain('ask Scout');
			await w.run('remind');
			const body = w.thread.at(-1)!.body!;
			expect(body).toContain('Thu, Jan 14');
			expect(body).toContain('comment anything here');
			expect(body).toContain('shows as baldie: #1064');
			expect(await w.tick()).toContain('nothing to do');
			expect((await w.run('remind')).lines[0]).toContain('no reminder is due');
		}
	});

	it('are handed to Keel when Scout has not sent them within 12 hours', async () => {
		const w = new World();
		await w.tick();
		w.at(7, 12);
		expect(await w.tick()).toContain('overdue');
	});

	it('hold the shutdown back until a day after the last warning', async () => {
		const w = new World();
		await w.tick();
		w.at(20);
		expect((await w.run('shutdown')).code).toBe(1);
		expect(await w.tick()).toContain('day 13 reminder');
		await w.run('remind');
		expect(await w.tick()).toContain(`shutdown due ${iso(21)}`);
		w.at(21);
		expect(await w.tick()).toContain('day 14');
	});

	it('are also sent as a mention GitHub delivers, once a day marked', async () => {
		const w = new World();
		await w.tick();
		const notice = () => shutdownNotice(w.thread.map(toControl), w.now);
		w.at(6);
		expect(notice()).toBeNull();
		w.at(7, 3);
		const first = notice()!;
		expect(first).toContain('@baldie');
		w.thread.push(w.row({ body: first, user: { login: 'github-actions[bot]', id: 41 } }));
		w.at(8);
		expect(notice()).toBeNull();
		w.at(13, 3);
		expect(notice()).toContain('shutdown-notice 13');
		await w.run('contact', 'chat');
		expect(notice()).toBeNull();
	});
});

describe('the shutdown', () => {
	it('refuses before day 14 and stops everything on it, until David resumes', async () => {
		const w = new World();
		await w.warned();
		w.at(13, 23);
		expect((await w.run('shutdown')).code).toBe(1);
		expect(w.stop()).toBeNull();
		expect((await w.run('check')).lines).toEqual(['run']);

		w.at(14);
		expect((await w.run('shutdown')).lines).toEqual(['factory shut down']);
		expect(w.stop()).toBe('shutdown');
		expect((await w.run('check')).lines[0]).toMatch(/^exit: factory shut down/);
		expect(await w.tick()).toContain('nothing to do');
		expect((await w.run('contact', 'chat')).lines[0]).toContain('resume');

		// Neither an agent's resume nor any other word of his restarts it.
		w.at(15);
		w.thread.push(w.row({ body: 'resume', performed_via_github_app: { slug: 'claude' } }));
		w.thread.push(w.row({ body: 'resume', user: { login: 'stranger', id: 7 } }));
		w.thread.push(w.row({ body: 'what happened?' }));
		w.thread.push(w.row({ body: 'pause' }));
		expect(w.stop()).toBe('shutdown');

		w.at(16);
		w.thread.push(w.row({ body: 'resume' }));
		expect(w.stop()).toBeNull();
		expect((await w.run('check')).lines).toEqual(['run']);
		w.at(16, 1);
		await w.tick();
		expect(w.timer()).toBe(iso(16));
		expect((await w.run('shutdown')).code).toBe(1);
	});

	it('ignores a shutdown tag from anyone untrusted, or quoted in a comment', () => {
		const c = { userId: 7, author: 'stranger', at: iso(0), body: '<!-- factory-shutdown -->' };
		expect(factoryStop([c])).toBeNull();
		expect(
			factoryStop([{ ...c, author: 'baldie', body: 'about `<!-- factory-shutdown -->`' }])
		).toBeNull();
	});

	it('shuts nothing down when the timer, the contacts or the backlog cannot be read', async () => {
		const w = new World();
		await w.warned();
		w.at(15);
		const quiet = async () => {
			const writes = w.writes.length;
			for (const verb of ['tick', 'remind', 'shutdown']) {
				const r = await w.run(verb);
				expect(r.code).toBe(1);
				expect(r.lines.join('\n')).toMatch(/UNREADABLE[^]*Roundtable/);
			}
			expect(w.writes).toHaveLength(writes);
			expect(w.stop()).toBeNull();
		};
		for (const path of ['/issues/43/', '/issues/comments', '/pulls/comments', '/issues?']) {
			w.broken = path;
			await quiet();
		}
		expect((await w.run('check')).lines[0]).toMatch(/^run/);
		w.broken = null;
		const record = w.thread[0]!.body;
		for (const bad of ['<!-- factory-timer {"startedAt" -->', '<!-- factory-timer {} -->']) {
			w.thread[0]!.body = bad;
			await quiet();
		}
		w.thread[0]!.body = record ?? '';
		const r = await runFactory('shutdown', [], {
			api: w.api,
			backlog: () => Promise.reject(new Error('dispatch failed')),
			claimed: async () => [],
			now: w.now
		});
		expect(r.code).toBe(1);
		expect(w.stop()).toBeNull();
	});

	it('dry runs write nothing and list every scheduled run', async () => {
		const w = new World();
		await w.warned();
		w.at(14);
		const writes = w.writes.length;
		const text = (await w.run('shutdown', '--dry-run')).lines.join('\n');
		for (const r of SCHEDULED_RUNS) expect(text).toContain(r.name);
		expect(text).toMatch(/Cannot reach:\n[^]*The schedules themselves/);
		expect(text).toContain('due now');
		w.backlog = [5];
		await w.run('tick', '--dry-run');
		expect(w.writes).toHaveLength(writes);
		expect(w.stop()).toBeNull();
	});

	it('refuses a new claim but lets a running one renew', async () => {
		const w = new World();
		const claim = (run: string) =>
			runStatus(
				w.api,
				{
					number: 43,
					dryRun: true,
					cmd: { kind: 'claim', who: 'tower-cloud', run, until: iso(20) }
				},
				{ now: w.now }
			);
		await expect(claim('a')).resolves.toBeDefined();
		w.thread.push(w.row({ body: `<!-- claim: tower-cloud run=a until=${iso(20)} -->` }));
		w.thread.push(w.row({ body: '<!-- factory-shutdown -->' }));
		await expect(claim('b')).rejects.toThrow(/shut down/);
		await expect(claim('a')).resolves.toBeDefined();
	});
});

describe('the backlog dispatch counts', () => {
	const issue = (number: number, labels: string[], over: Partial<Issue> = {}): Issue => ({
		number,
		title: `issue ${number}`,
		author: 'baldie',
		labels,
		body: '',
		comments: [],
		...over
	});
	const signed = (who: string) =>
		`Work.\n\n— posted by ${who}, cloud (shows as baldie: #1064)\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_`;
	const backlog = (issues: Issue[], stop?: { kind: 'shutdown'; at: string }) =>
		plan({
			issues,
			prs: [],
			open: new Set(issues.map((i) => i.number)),
			now: new Date(T0),
			...(stop ? { stop } : {})
		});

	it("leaves out bugs, Keel's and Mach's own tickets, and parked ones", () => {
		const p = backlog([
			issue(1, ['bug', 'high']),
			issue(2, ['bug', 'low-priority']),
			issue(3, ['task'], { body: signed('Keel') }),
			issue(4, ['task'], { body: signed('Mach') }),
			issue(5, ['task', 'held']),
			issue(6, ['task', 'decision']),
			issue(7, ['task'], { title: 'Backlog: the next biome' }),
			issue(8, ['task'], { body: "Don't start this yet." }),
			issue(9, ['task'], { body: 'after #6' })
		]);
		expect(p.backlog).toEqual([]);
	});

	it('counts everything else, even past the caps', () => {
		const p = backlog([
			issue(1, ['task']),
			issue(2, ['task'], { title: 'Keel: David asked for this one' }),
			issue(3, ['task'], { body: 'Machine-only' }),
			issue(4, ['task'], { body: 'Machine-only' }),
			issue(5, ['task'], { body: 'Machine-only' }),
			issue(6, ['task'], { body: signed('Lark') })
		]);
		expect(p.backlog).toEqual([1, 2, 3, 4, 5, 6]);
	});

	it('goes by the last signature, so quoting Keel does not make a ticket his', () => {
		expect(isCrewOwn(signed('Keel'))).toBe(true);
		expect(isCrewOwn(`${signed('Keel')}\n\n${CLOUD_FOOTER}`)).toBe(false);
	});

	it('starts nothing after a shutdown, bugs included', () => {
		const p = backlog([issue(1, ['bug', 'critical'])], { kind: 'shutdown', at: iso(14) });
		expect(p.next).toEqual([]);
		expect(p.reviewFree).toBe(0);
		expect(render(p)).toMatch(/^PAUSED: factory shut down/);
	});
});

describe('the claims the timer reads (#3149)', () => {
	const signed = (who: string) =>
		`Work.\n\n— posted by ${who}, cloud (shows as baldie: #1064)\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_`;
	const claim = (at: string, until = iso(1)) => ({
		author: 'baldie',
		body: `<!-- claim: tower-cloud run=a until=${until} -->`,
		at
	});
	const issue = (number: number, labels: string[], over: Partial<Issue> = {}): Issue => ({
		number,
		title: `issue ${number}`,
		author: 'baldie',
		labels: [...labels, 'in-progress'],
		body: '',
		comments: [claim(iso(0, 3))],
		...over
	});
	const claimed = (issues: Issue[]) =>
		plan({
			issues,
			prs: [],
			open: new Set(issues.map((i) => i.number)),
			now: new Date(T0 + 4 * HOUR)
		}).claimed;

	it('lists live feature claims with when they began', () => {
		expect(claimed([issue(1, ['task'])])).toEqual([{ number: 1, since: iso(0, 3) }]);
	});

	it("leaves out claimed bugs, Keel's and Mach's own, and expired claims", () => {
		expect(
			claimed([
				issue(1, ['bug', 'high']),
				issue(2, ['task'], { body: signed('Keel') }),
				issue(3, ['task'], { body: signed('Mach') }),
				issue(4, ['task'], { comments: [claim(iso(0, 1), iso(0, 2))] }),
				issue(5, ['task'], { comments: [] })
			])
		).toEqual([]);
	});
});

describe('every scheduled run knows about the shutdown', () => {
	const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

	it('lists each workflow with a schedule', () => {
		const dir = join(ROOT, '.github/workflows');
		const names = SCHEDULED_RUNS.map((r) => r.name);
		for (const f of readdirSync(dir)) {
			if (/^\s+schedule:/m.test(read(`.github/workflows/${f}`))) expect(names).toContain(f);
		}
	});

	it.each(['keel', 'mach', 'lark'])('%s checks it before anything else', (who) => {
		const text = read(`.claude/agents/${who}.md`);
		const check = text.indexOf('npm run factory -- check');
		expect(check).toBeGreaterThan(-1);
		expect(check).toBeLessThan(text.indexOf('check Roundtable'));
	});
});
