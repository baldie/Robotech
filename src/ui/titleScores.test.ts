/**
 * The title's Top scores button and side panel (#4496): first-paint button,
 * opening beside the title without changing screens, keyboard/gamepad/touch/mouse
 * flows, 6 s cycling, empty-board skipping, permanent stop on tab pick, pauses on
 * hover/marker/reduced-motion, and unreachable server handling.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardEntry, BoardList, BoardView } from '../core/score/board';
import { createIntroOverlay } from './intro';
import { FakeDoc, fakePad, firstPaint, key, tap, type PadButton } from './mp/fakePage.checks';
import { BEST_SPEED_KEY, type Fetch } from './settings/hiscores';
import {
	TITLE_SCORES_CYCLE_MS,
	TITLE_SCORES_DOWN,
	mountTitleScores,
	type TitleScoresOptions
} from './titleScores';

const entry = (
	id: string,
	name: string,
	score: number,
	over: Partial<BoardEntry> = {}
): BoardEntry => ({
	id,
	name,
	score,
	kills: 14,
	ms: 195_000,
	wave: 4,
	date: '2026-12-30T10:00:00.000Z',
	build: '#4495',
	...over
});

const CITY: BoardView = {
	top: [entry('c1', 'Rick', 18_400), entry('c2', 'Max', 14_200)],
	floor: null
};
const EARTH: BoardView = {
	top: [entry('e1', 'Scott', 22_000, { wave: 6 })],
	floor: null
};
const SPEED8: BoardView = {
	top: [entry('s8', 'Rand', 16_500, { ms: 965_400, wave: 8 })],
	floor: null
};
const SPEED3: BoardView = {
	top: [entry('s3', 'Lisa', 12_100, { ms: 214_500, wave: 3 })],
	floor: null
};
const EMPTY: BoardView = { top: [], floor: null };

const URLS: Readonly<Record<BoardList, string>> = {
	city: 'https://relay.example/scores',
	earth: 'https://relay.example/scores/earth',
	speed8: 'https://relay.example/scores/speed8',
	speed: 'https://relay.example/scores/speed'
};

type BoardReply = BoardView | null | Promise<BoardView | null>;

function makeFetch(replies: Partial<Record<BoardList, () => BoardReply>>): {
	fetch: Fetch;
	calls: string[];
} {
	const calls: string[] = [];
	const byUrl = new Map<string, BoardList>([
		[URLS.city, 'city'],
		[URLS.earth, 'earth'],
		[URLS.speed8, 'speed8'],
		[URLS.speed, 'speed']
	]);
	const fetch: Fetch = async (url) => {
		calls.push(url);
		const board = byUrl.get(url);
		const reply = board && replies[board] ? await replies[board]!() : null;
		if (!reply) throw new TypeError('Failed to fetch');
		return new Response(JSON.stringify(reply), { status: 200 });
	};
	return { fetch, calls };
}

let doc: FakeDoc;
beforeEach(() => {
	vi.useFakeTimers();
	doc = new FakeDoc();
	vi.stubGlobal('document', doc);
	vi.stubGlobal('window', { addEventListener() {} });
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

function setup(
	replies: Partial<Record<BoardList, () => BoardReply>> = {
		city: () => CITY,
		earth: () => EARTH,
		speed8: () => SPEED8,
		speed: () => SPEED3
	},
	opts: {
		ready?: boolean;
		device?: 'mouse' | 'touch' | 'gamepad';
		reducedMotion?: () => boolean;
		coversTitle?: () => boolean;
		storage?: Map<string, string>;
		urls?: Readonly<Record<BoardList, string | null>>;
		cycleMs?: number;
	} = {}
) {
	const intro = firstPaint(doc);
	const launched = vi.fn();
	const overlay = createIntroOverlay(launched, opts.device ?? 'mouse');
	if (opts.ready !== false) overlay.ready();
	const { fetch, calls } = makeFetch(replies);
	const kept = opts.storage ?? new Map<string, string>();
	const store = {
		getItem: (k: string) => kept.get(k) ?? null,
		setItem: (k: string, v: string) => void kept.set(k, v)
	};
	const mountOpts: TitleScoresOptions = {
		introRoot: intro as never,
		overlay,
		urls: opts.urls ?? URLS,
		fetch,
		store,
		reducedMotion: opts.reducedMotion ?? (() => false),
		coversTitle: opts.coversTitle ?? (() => false),
		...(opts.cycleMs !== undefined ? { cycleMs: opts.cycleMs } : {})
	};
	const scores = mountTitleScores(mountOpts);
	const pad = fakePad();
	overlay.pollPads(pad.now());
	const press = (...buttons: PadButton[]) => {
		for (const b of buttons) {
			pad.held.add(b);
			overlay.pollPads(pad.now());
			pad.held.delete(b);
			overlay.pollPads(pad.now());
		}
	};
	const panel = intro.querySelector('#title-scores')!;
	const toggle = intro.querySelector('#title-scores-btn')!;
	const closeBtn = intro.querySelector('#title-scores-close')!;
	const tab = (id: BoardList) => intro.querySelector(`#title-tab-${id}`)!;
	const activeTab = () =>
		(['city', 'earth', 'speed8', 'speed'] as const).find(
			(id) => tab(id).getAttribute('aria-selected') === 'true'
		);
	const rows = () => panel.querySelectorAll('li').map((li) => li.said);
	const status = () => {
		const el = panel.querySelector('.title-scores-status')!;
		return el.hidden ? '' : el.said;
	};
	const best = () => {
		const el = panel.querySelector('.title-scores-best')!;
		return el.hidden ? '' : el.said;
	};
	const spinning = () => !panel.querySelector('.title-scores-loading')!.hidden;
	const on = () => (doc.body.dataset['marker'] === 'on' ? doc.activeElement!.said : null);
	const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
	const flush = () => vi.advanceTimersByTimeAsync(0);
	return {
		intro,
		overlay,
		scores,
		launched,
		calls,
		panel,
		toggle,
		closeBtn,
		tab,
		activeTab,
		rows,
		status,
		best,
		spinning,
		on,
		press,
		wait,
		flush
	};
}

describe('the whole way with one input style (#4496)', () => {
	it('keyboard only: open, reach tabs, switch with left/right, close with Esc, and launch with board open', async () => {
		const t = setup();
		expect(t.toggle.said).toBe('Top scores');
		expect(t.panel.hidden).toBe(true);

		// Down from Campaign reaches Top scores (mp-new is disabled before servers answer).
		key(doc, 'ArrowDown');
		expect(t.on()).toBe('Top scores');
		key(doc, 'Enter');
		await t.flush();
		expect(t.panel.hidden).toBe(false);
		expect(t.intro.classList.contains('gone')).toBe(false);
		expect(t.activeTab()).toBe('city');
		expect(t.rows()[0]).toContain('Rick');

		// Down enters the tabs row on the active tab; Right switches to Earth and stops cycling.
		key(doc, 'ArrowDown');
		expect(t.on()).toBe('City Section 2');
		key(doc, 'ArrowRight');
		expect(t.activeTab()).toBe('earth');
		expect(t.rows()[0]).toContain('Scott');

		// ArrowLeft wraps back to City Section 2.
		key(doc, 'ArrowLeft');
		expect(t.activeTab()).toBe('city');
		key(doc, 'ArrowRight');
		expect(t.activeTab()).toBe('earth');

		// Escape closes the panel and returns the marker to Top scores.
		key(doc, 'Escape');
		expect(t.panel.hidden).toBe(true);
		expect(t.on()).toBe('Top scores');

		// Reopen, move back up to Single player campaign, and start the game with the board open.
		key(doc, 'Enter');
		await t.flush();
		expect(t.panel.hidden).toBe(false);
		key(doc, 'ArrowUp');
		expect(t.on()).toBe('Single player campaign');
		key(doc, 'Enter');
		expect(t.launched).toHaveBeenCalledTimes(1);
		expect(t.panel.hidden).toBe(true);
	});

	it('gamepad only: open with A, switch tabs with left/right, close with B, and launch with board open', async () => {
		const t = setup();
		t.press('down');
		expect(t.on()).toBe('Top scores');
		t.press('A');
		await t.flush();
		expect(t.panel.hidden).toBe(false);
		expect(t.activeTab()).toBe('city');

		// D-pad down lands on the active tab; right switches to Earth, then Fastest runs.
		t.press('down');
		expect(t.on()).toBe('City Section 2');
		t.press('right');
		expect(t.activeTab()).toBe('earth');
		expect(t.rows()[0]).toContain('Scott');
		t.press('right');
		expect(t.activeTab()).toBe('speed8');
		expect(t.rows()[0]).toContain('Rand');

		// B closes the panel and restores the marker to Top scores.
		t.press('B');
		expect(t.panel.hidden).toBe(true);
		expect(t.on()).toBe('Top scores');

		// Reopen and launch single player with the board open.
		t.press('A');
		await t.flush();
		expect(t.panel.hidden).toBe(false);
		t.press('up');
		expect(t.on()).toBe('Single player campaign');
		t.press('A');
		expect(t.launched).toHaveBeenCalledTimes(1);
		expect(t.panel.hidden).toBe(true);
	});

	it('touch only: tap to open, tap a tab, tap Close, and tap Campaign with board open', async () => {
		const t = setup(undefined, { device: 'touch' });
		tap(t.toggle);
		await t.flush();
		expect(t.panel.hidden).toBe(false);
		expect(t.on()).toBeNull();
		expect(t.activeTab()).toBe('city');

		tap(t.tab('speed8'));
		expect(t.activeTab()).toBe('speed8');
		expect(t.rows()[0]).toContain('Rand');

		tap(t.closeBtn);
		expect(t.panel.hidden).toBe(true);

		// Reopen and tap Single player campaign while the board is open.
		tap(t.toggle);
		await t.flush();
		expect(t.panel.hidden).toBe(false);
		tap(t.intro.querySelector('#campaign')!);
		expect(t.launched).toHaveBeenCalledTimes(1);
		expect(t.panel.hidden).toBe(true);
	});

	it('switching between keyboard, mouse, touch, and gamepad partway through just works', async () => {
		const t = setup();
		// Open with keyboard.
		key(doc, 'ArrowDown');
		key(doc, 'Enter');
		await t.flush();
		expect(t.on()).toBe('Top scores');

		// Switch to mouse to click a tab (marker goes out).
		t.tab('earth').fire('pointerdown', { pointerType: 'mouse' });
		t.tab('earth').click();
		expect(t.on()).toBeNull();
		expect(t.activeTab()).toBe('earth');

		// Switch to gamepad to close with B (marker returns on Top scores).
		t.press('B');
		expect(t.panel.hidden).toBe(true);
		expect(t.on()).toBe('Top scores');
	});

	it('pressing Top scores a second time closes the panel', async () => {
		const t = setup();
		t.toggle.click();
		await t.flush();
		expect(t.panel.hidden).toBe(false);
		expect(t.toggle.getAttribute('aria-expanded')).toBe('true');

		t.toggle.click();
		expect(t.panel.hidden).toBe(true);
		expect(t.toggle.getAttribute('aria-expanded')).toBe('false');
	});
});

describe('cycling through boards (#4496)', () => {
	it('starts on City Section 2 and cycles every 6 seconds through all four boards', async () => {
		const t = setup();
		tap(t.toggle);
		await t.flush();
		expect(t.activeTab()).toBe('city');

		await t.wait(TITLE_SCORES_CYCLE_MS - 100);
		expect(t.activeTab()).toBe('city');

		await t.wait(100);
		expect(t.activeTab()).toBe('earth');

		await t.wait(TITLE_SCORES_CYCLE_MS);
		expect(t.activeTab()).toBe('speed8');

		await t.wait(TITLE_SCORES_CYCLE_MS);
		expect(t.activeTab()).toBe('speed');

		await t.wait(TITLE_SCORES_CYCLE_MS);
		expect(t.activeTab()).toBe('city');
	});

	it('skips empty boards while cycling', async () => {
		const t = setup({
			city: () => CITY,
			earth: () => EMPTY,
			speed8: () => SPEED8,
			speed: () => EMPTY
		});
		tap(t.toggle);
		await t.flush();
		expect(t.activeTab()).toBe('city');

		await t.wait(TITLE_SCORES_CYCLE_MS);
		expect(t.activeTab()).toBe('speed8');

		await t.wait(TITLE_SCORES_CYCLE_MS);
		expect(t.activeTab()).toBe('city');
	});

	it('stays calm on City Section 2 when every board is empty', async () => {
		const empty = setup({
			city: () => EMPTY,
			earth: () => EMPTY,
			speed8: () => EMPTY,
			speed: () => EMPTY
		});
		tap(empty.toggle);
		await empty.flush();
		expect(empty.activeTab()).toBe('city');
		expect(empty.status()).toContain('No scores yet');
		await empty.wait(TITLE_SCORES_CYCLE_MS * 3);
		expect(empty.activeTab()).toBe('city');
	});

	it('stops cycling for good once a tab is picked, and restarts on reopen', async () => {
		const t = setup();
		tap(t.toggle);
		await t.flush();
		expect(t.activeTab()).toBe('city');

		// Pick Earth by tapping it: stays on Earth forever even well past several cycles.
		tap(t.tab('earth'));
		expect(t.activeTab()).toBe('earth');
		await t.wait(TITLE_SCORES_CYCLE_MS * 4);
		expect(t.activeTab()).toBe('earth');

		// Close and reopen: resets to City Section 2 and cycles again.
		tap(t.toggle);
		expect(t.panel.hidden).toBe(true);
		tap(t.toggle);
		await t.flush();
		expect(t.activeTab()).toBe('city');
		await t.wait(TITLE_SCORES_CYCLE_MS);
		expect(t.activeTab()).toBe('earth');
	});

	it('pauses cycling while the mouse is on the panel and resumes when it leaves', async () => {
		const t = setup();
		tap(t.toggle);
		await t.flush();
		expect(t.activeTab()).toBe('city');

		t.panel.fire('pointerenter', { pointerType: 'mouse' });
		await t.wait(TITLE_SCORES_CYCLE_MS * 3);
		expect(t.activeTab()).toBe('city');

		t.panel.fire('pointerleave', { pointerType: 'mouse' });
		await t.wait(TITLE_SCORES_CYCLE_MS);
		expect(t.activeTab()).toBe('earth');
	});

	it('pauses cycling while the gamepad or keyboard marker is on the panel and resumes when it leaves', async () => {
		const t = setup();
		t.press('down', 'A');
		await t.flush();
		expect(t.activeTab()).toBe('city');

		// Move marker onto the panel (without picking a tab): pauses cycling.
		t.press('down');
		expect(t.on()).toBe('City Section 2');
		await t.wait(TITLE_SCORES_CYCLE_MS * 3);
		expect(t.activeTab()).toBe('city');

		// Move marker back off the panel: cycling resumes.
		t.press('up');
		expect(t.on()).toBe('Top scores');
		await t.wait(TITLE_SCORES_CYCLE_MS);
		expect(t.activeTab()).toBe('earth');
	});

	it('never cycles when prefers-reduced-motion is set', async () => {
		const t = setup(undefined, { reducedMotion: () => true });
		tap(t.toggle);
		await t.flush();
		expect(t.activeTab()).toBe('city');

		await t.wait(TITLE_SCORES_CYCLE_MS * 4);
		expect(t.activeTab()).toBe('city');
	});
});

describe('loading, unreachable server, shared rows, and upright phone sheet (#4496)', () => {
	it('shows a spinner while loading and never holds up single player', async () => {
		let resolveCity!: (v: BoardView | null) => void;
		const pending = new Promise<BoardView | null>((r) => {
			resolveCity = r;
		});
		const t = setup({
			city: () => pending,
			earth: () => pending,
			speed8: () => pending,
			speed: () => pending
		});
		tap(t.toggle);
		expect(t.spinning()).toBe(true);
		expect(t.status()).toBe('');

		// Single player can launch immediately while scores are still loading.
		tap(t.intro.querySelector('#campaign')!);
		expect(t.launched).toHaveBeenCalledTimes(1);
		expect(t.panel.hidden).toBe(true);

		// Stale load resolving after launch does nothing.
		resolveCity(CITY);
		await t.flush();
		expect(t.panel.hidden).toBe(true);
	});

	it('says scores cannot be reached when the server is down, and still shows device speed best', async () => {
		const storage = new Map([[BEST_SPEED_KEY, '1650000']]);
		const t = setup(
			{
				city: () => null,
				earth: () => null,
				speed8: () => null,
				speed: () => null
			},
			{ storage }
		);
		tap(t.toggle);
		await t.flush();
		expect(t.spinning()).toBe(false);
		expect(t.status()).toBe(TITLE_SCORES_DOWN);

		// Selecting Fastest runs shows local personal best even while the relay is unreachable.
		tap(t.tab('speed8'));
		await t.flush();
		expect(t.best()).toBe('Your best: 27:30.0');
		expect(t.status()).toBe(TITLE_SCORES_DOWN);
	});

	it('marks this device own best row just like the in-game High scores', async () => {
		const storage = new Map([['robotech.hiscore.mine', JSON.stringify(['c2'])]]);
		const t = setup(undefined, { storage });
		tap(t.toggle);
		await t.flush();
		const items = t.panel.querySelectorAll('li');
		expect(items).toHaveLength(2);
		expect(items[0]!.className).toBe('');
		expect(items[1]!.className).toBe('mine');
		expect(items[1]!.said).toContain('Max (you)');
		expect(items[1]!.said).toContain('14,200');
	});

	it('on an upright phone sheet, marker stays inside the sheet and Close or B returns to Top scores', async () => {
		const t = setup(undefined, { coversTitle: () => true });
		t.press('down', 'A');
		await t.flush();
		expect(t.panel.hidden).toBe(false);
		// Marker moved into the visible sheet; Up/Down only cycles between tabs and Close.
		expect(t.on()).toBe('City Section 2');
		t.press('down');
		expect(t.on()).toBe('Close');
		t.press('down');
		expect(t.on()).toBe('City Section 2');

		t.press('B');
		expect(t.panel.hidden).toBe(true);
		expect(t.on()).toBe('Top scores');
	});
});
