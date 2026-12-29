// Earth's ending UI (#3411): credits roll (from /credits.txt, skip on key/tap/pad, auto-advance),
// Earth scores screen (own score, inline name entry when qualifying, top 10 board, offline resilience),
// and returning cleanly to the title screen.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunOver } from '../../core/run';
import type { BoardView } from '../../core/score/board';
import type { Fetch } from '../settings/hiscores';
import { createEarthEnding } from './earthEnding';

type Listener = (event: Record<string, unknown>) => void;

class FakeEl {
	id = '';
	className = '';
	textContent = '';
	value = '';
	type = '';
	htmlFor = '';
	maxLength = 0;
	autocomplete = '';
	spellcheck = true;
	hidden = false;
	clientHeight = 600;
	scrollHeight = 900;
	selectionStart: number | null = 0;
	readonly style: Record<string, string> = {};
	readonly dataset: Record<string, string> = {};
	readonly children: FakeEl[] = [];
	readonly listeners = new Map<string, Listener[]>();
	readonly classes = new Set<string>();
	readonly classList = {
		add: (...names: string[]) => names.forEach((n) => this.classes.add(n)),
		remove: (...names: string[]) => names.forEach((n) => this.classes.delete(n)),
		toggle: (name: string, on?: boolean) =>
			on ? this.classes.add(name) : this.classes.delete(name)
	};
	append(...els: (FakeEl | string)[]) {
		for (const el of els) if (typeof el !== 'string') this.children.push(el);
	}
	replaceChildren(...els: (FakeEl | string)[]) {
		this.children.splice(0, this.children.length);
		this.append(...els);
	}
	setAttribute() {}
	removeAttribute() {}
	focus() {}
	select() {}
	setSelectionRange() {}
	addEventListener(type: string, fn: Listener) {
		const list = this.listeners.get(type) ?? [];
		list.push(fn);
		this.listeners.set(type, list);
	}
	fire(type: string, event: Record<string, unknown> = {}) {
		const ev = { preventDefault: vi.fn(), stopPropagation: vi.fn(), ...event };
		for (const fn of this.listeners.get(type) ?? []) fn(ev);
		return ev;
	}
	all(pred: (el: FakeEl) => boolean): FakeEl[] {
		return this.children.flatMap((c) => [...(pred(c) ? [c] : []), ...c.all(pred)]);
	}
}

const SAMPLE_CREDITS = [
	'# Credits',
	'',
	'Robocross: City Adrift is an unofficial, noncommercial fan game. Rights holders: contact@pocketsquire.com.',
	'',
	'## 3D models',
	'',
	'### Invid Scout',
	'',
	'> This work is based on "INVID" by jaimezegpi licensed under CC-BY-4.0'
].join('\n');

const WON: RunOver = {
	why: 'won',
	kills: 13,
	scouts: 13,
	worth: 78,
	score: 6842,
	ms: 210_000,
	wave: 3,
	endless: false
};

const BOARD: BoardView = {
	top: [
		{
			id: 'e1',
			name: 'Scott',
			score: 9500,
			kills: 18,
			ms: 300_000,
			wave: 5,
			date: '2026-12-28T00:00:00.000Z',
			build: '#3411'
		}
	],
	floor: null
};

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

function setup(options: { scoresUrl?: string | null; fetch?: Fetch } = {}) {
	const winListeners = new Map<string, Listener[]>();
	const body = new FakeEl();
	const hud = new FakeEl();
	vi.stubGlobal('document', {
		createElement: () => new FakeEl(),
		body,
		activeElement: null
	});
	vi.stubGlobal('window', {
		addEventListener(type: string, fn: Listener) {
			const list = winListeners.get(type) ?? [];
			list.push(fn);
			winListeners.set(type, list);
		},
		localStorage: {
			getItem: () => null,
			setItem: () => {}
		}
	});
	vi.stubGlobal('localStorage', {
		getItem: () => null,
		setItem: () => {}
	});

	const onSilence = vi.fn();
	const onTitle = vi.fn();
	const fetchFn: Fetch =
		options.fetch ??
		(async (_url, init) => {
			if (init?.method === 'POST') {
				const posted = JSON.parse(String(init.body)) as { name: string };
				return new Response(
					JSON.stringify({
						id: 'mine1',
						rank: 2,
						view: {
							top: [
								...BOARD.top,
								{
									id: 'mine1',
									name: posted.name,
									score: WON.score,
									kills: WON.kills,
									ms: WON.ms,
									wave: WON.wave,
									date: '2026-12-28T01:00:00.000Z',
									build: '#3411'
								}
							],
							floor: null
						}
					}),
					{ status: 201 }
				);
			}
			return new Response(JSON.stringify(BOARD), { status: 200 });
		});

	const ending = createEarthEnding(hud as unknown as HTMLElement, {
		scoresUrl:
			options.scoresUrl === undefined ? 'http://localhost:4188/scores/earth' : options.scoresUrl,
		fetch: fetchFn,
		fetchCredits: async () => SAMPLE_CREDITS,
		buildLabel: () => '#3411',
		onSilence,
		onTitle
	});

	const fireKey = (key: string, repeat = false) => {
		const ev = { key, repeat, preventDefault: vi.fn(), stopPropagation: vi.fn() };
		for (const fn of winListeners.get('keydown') ?? []) fn(ev);
	};

	const pad = (pressed: number[]): Gamepad =>
		({
			connected: true,
			mapping: 'standard',
			axes: [0, 0, 0, 0],
			buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i) }))
		}) as unknown as Gamepad;

	return { ending, hud, body, onSilence, onTitle, fireKey, pad };
}

afterEach(() => vi.unstubAllGlobals());

describe('Earth ending flow (#3411)', () => {
	it('Finish silences audio, rolls credits from /credits.txt, advances to scores when done, saves score, and returns to title', async () => {
		const { ending, hud, onSilence, onTitle } = setup();
		ending.startFinish(WON, 'mouse');
		expect(onSilence).toHaveBeenCalledTimes(1);
		expect(ending.phase).toBe('credits');
		await flush();

		const roll = hud.all((e) => e.id === 'credits-roll')[0]!;
		expect(roll.hidden).toBe(false);
		const rollText = roll
			.all(() => true)
			.map((e) => e.textContent)
			.join('\n');
		expect(rollText).toContain('unofficial, noncommercial fan game');
		expect(rollText).toContain('jaimezegpi');

		// Stepping past the end of the track advances automatically to the scores screen.
		ending.step(30_000, 'mouse');
		expect(ending.phase).toBe('scores');
		await flush();

		const scores = hud.all((e) => e.id === 'earth-scores')[0]!;
		expect(scores.hidden).toBe(false);
		expect(scores.all((e) => e.className === 'score')[0]!.textContent).toBe('6,842');
		expect(scores.all((e) => e.className === 'scores-entry')[0]!.hidden).toBe(false);

		// Enter a name and save: updates the board and hides the name entry.
		const field = scores.all((e) => e.id === 'earth-name-field')[0]!;
		field.value = 'Rand';
		scores.all((e) => e.dataset['choice'] === 'save')[0]!.fire('click');
		await flush();
		expect(scores.all((e) => e.className === 'scores-entry')[0]!.hidden).toBe(true);
		const boardText = scores
			.all((e) => e.className === 'scores-list')[0]!
			.all(() => true)
			.map((e) => e.textContent)
			.join(' ');
		expect(boardText).toContain('Scott');
		expect(boardText).toContain('Rand');

		// Return to title button triggers onTitle.
		scores.all((e) => e.dataset['choice'] === 'title')[0]!.fire('click');
		expect(onTitle).toHaveBeenCalledTimes(1);
		expect(ending.open).toBe(false);
	});

	it('skips the credits roll on keyboard press, touch/pointer tap, or fresh gamepad button press', async () => {
		// Keyboard skip
		const kb = setup();
		kb.ending.startFinish(WON, 'mouse');
		kb.fireKey('Shift'); // modifier alone does not skip
		expect(kb.ending.phase).toBe('credits');
		kb.fireKey('Space');
		expect(kb.ending.phase).toBe('scores');

		// Pointer / phone tap skip
		const touch = setup();
		touch.ending.startFinish(WON, 'touch');
		touch.hud.all((e) => e.id === 'credits-roll')[0]!.fire('pointerdown');
		expect(touch.ending.phase).toBe('scores');

		// Gamepad skip: held button from Victory does not skip, fresh button press does.
		const gp = setup();
		gp.ending.startFinish(WON, 'gamepad');
		gp.ending.pollPads([gp.pad([0])]);
		expect(gp.ending.phase).toBe('credits');
		gp.ending.pollPads([gp.pad([0])]);
		expect(gp.ending.phase).toBe('credits');
		gp.ending.pollPads([gp.pad([0, 1])]);
		expect(gp.ending.phase).toBe('scores');
	});

	it('dying on Earth skips credits, shows scores directly, and never gets stuck when the relay is unreachable', async () => {
		const downFetch: Fetch = async () => Promise.reject(new TypeError('offline'));
		const { ending, hud, onSilence, onTitle } = setup({ fetch: downFetch });
		ending.startOver({ ...WON, why: 'mia', wave: 2, score: 2500 });
		expect(onSilence).not.toHaveBeenCalled();
		expect(ending.phase).toBe('scores');
		await flush();

		const scores = hud.all((e) => e.id === 'earth-scores')[0]!;
		expect(scores.hidden).toBe(false);
		expect(scores.all((e) => e.className === 'stamp')[0]!.textContent).toBe('Run Over');
		expect(scores.all((e) => e.className === 'score')[0]!.textContent).toBe('2,500');
		expect(scores.all((e) => e.className === 'scores-status')[0]!.textContent).toContain(
			"can't be reached"
		);
		// Player is never stuck: Return to title still works immediately.
		scores.all((e) => e.dataset['choice'] === 'title')[0]!.fire('click');
		expect(onTitle).toHaveBeenCalledTimes(1);
	});
});
