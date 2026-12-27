import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enterBehind, LOST_WORLD } from './enterWorld';
import { AWAY_TOO_LONG, leaveNote, NO_ANSWER, takeNote } from './turnedAway';

/** A page that can be hidden and shown. */
function fakePage() {
	const heard = new Set<() => void>();
	return {
		hidden: false,
		heard,
		addEventListener: (_: string, l: () => void) => void heard.add(l),
		removeEventListener: (_: string, l: () => void) => void heard.delete(l),
		turn(hidden: boolean) {
			this.hidden = hidden;
			for (const l of heard) l();
		}
	};
}

describe('a join given up says why over the reload (#3344)', () => {
	let page: ReturnType<typeof fakePage>;
	beforeEach(() => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		page = fakePage();
		vi.stubGlobal('document', page);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	/** A join whose city stands and is waiting to be drawn. */
	async function waiting() {
		const client = { keepAlive() {}, kicked: null as 'idle' | 'closed' | null };
		let close = () => {};
		let fail: (e: Error) => void = () => {};
		const reload = vi.fn();
		const link = { open: true, onClose: (l: () => void) => void (close = l) };
		void enterBehind(
			{ client, link },
			{ raise() {}, lower() {}, up: true },
			{
				load: async () => 'code',
				build: () => 'city',
				ready: () => new Promise((_, no) => (fail = no)),
				enter: async () => {},
				drawn: async () => {},
				reload
			}
		);
		const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
		await pass(0);
		return { client, reload, pass, close: () => close(), fail: (e: Error) => fail(e) };
	}

	it('a seat freed for idling in a hidden tab: away too long, as soon as the tab is back', async () => {
		const j = await waiting();
		page.turn(true);
		await j.pass(180_000);
		j.client.kicked = 'idle';
		await j.pass(20_000);
		expect(j.reload).not.toHaveBeenCalled();
		page.turn(false);
		await j.pass(1000);
		expect(j.reload.mock.calls).toEqual([[AWAY_TOO_LONG]]);
	});

	it.each(['the socket closed', 'no answer'])(
		'a frozen tab the room dropped without a word (%s): away too long too',
		async (how) => {
			const j = await waiting();
			page.turn(true);
			await j.pass(60_000);
			page.turn(false);
			if (how === 'no answer') j.fail(new Error('the shared world did not answer'));
			else j.close();
			await j.pass(0);
			expect(j.reload.mock.calls).toEqual([[AWAY_TOO_LONG]]);
		}
	);

	it('still hidden when the socket closes, it counts the time so far', async () => {
		const j = await waiting();
		page.turn(true);
		await j.pass(60_000);
		j.close();
		await j.pass(0);
		expect(j.reload.mock.calls).toEqual([[AWAY_TOO_LONG]]);
	});

	it('a glance at another tab is not blamed: the server went', async () => {
		const j = await waiting();
		page.turn(true);
		await j.pass(3000);
		page.turn(false);
		j.close();
		await j.pass(0);
		expect(j.reload.mock.calls).toEqual([[LOST_WORLD]]);
	});

	it('nor is a player who stayed: the world did not answer', async () => {
		const j = await waiting();
		await j.pass(60_000);
		j.fail(new Error('the shared world did not answer'));
		await j.pass(0);
		expect(j.reload.mock.calls).toEqual([[NO_ANSWER]]);
	});

	it('stops watching the page once it is over', async () => {
		const j = await waiting();
		expect(page.heard.size).toBe(1);
		j.close();
		await j.pass(0);
		expect(page.heard.size).toBe(0);
	});
});

describe('the note the next title reads (#3344)', () => {
	it('is said once', () => {
		const kept = new Map<string, string>();
		const store = {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v),
			removeItem: (k: string) => void kept.delete(k)
		};
		expect(takeNote(store)).toBeNull();
		leaveNote(store, AWAY_TOO_LONG);
		expect(takeNote(store)).toBe(AWAY_TOO_LONG);
		expect(takeNote(store)).toBeNull();
	});

	it('main.ts leaves it, says it on the title and offers the worlds, no window over it', () => {
		const main = readFileSync(resolve(__dirname, '../../main.ts'), 'utf8');
		expect(main).toMatch(/leaveNote\(sessionStore\(\), why\);\s*location\.reload\(\)/);
		expect(main).toMatch(/const turned = takeNote\(sessionStore\(\)\)/);
		expect(main).toMatch(
			/mountTitleJoin\(turned \? \{ \.\.\.title, initialWorld: null \} : title\)/
		);
		expect(main).toMatch(/if \(turned\) overlay\.say\(turned\)/);
	});
});
