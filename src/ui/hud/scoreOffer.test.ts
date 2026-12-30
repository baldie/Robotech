// High-score offer vs retry / Fly again race (#3939): ending an endless run or
// dying in Macross City while the score relay is slow (> 0.9 s after End run,
// > 1.85 s after MIA) must not offer Fly again / retry until the board check
// settles and any qualifying name entry has opened.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ceilingBreach } from '../../core/arrival/ceiling';
import { cityLayout } from '../../core/city/layout';
import { defaultGrazeTuning, type Graze } from '../../core/collision/graze';
import { box } from '../../core/collision/proxy';
import { canRetry, DEATH } from '../../core/death/death';
import { createArcadeModel } from '../../core/flight/arcade';
import { defaultGravity } from '../../core/flight/gravity';
import { defaultTuning } from '../../core/flight/model';
import { defaultGuardianTuning, stepGuardian } from '../../core/guardian/guardian';
import { gunAim } from '../../core/guardian/view';
import { roamRules, roamWorld } from '../../core/guide/roam';
import { boulevardZ, leadRoute } from '../../core/guide/route';
import type { InputIntent } from '../../core/input/intent';
import { STEP_MS } from '../../core/loop';
import { defaultMissionTuning } from '../../core/mission/sequencer';
import { startRun } from '../../core/net';
import { applyAct } from '../../core/net/acts';
import { stepRun, type Run, type RunInput, type RunOver, type RunRules } from '../../core/run';
import type { BoardView } from '../../core/score/board';
import { scoreOf } from '../../core/score/score';
import { canGoAgain, WAVES } from '../../core/waves/waves';
import { cityWorld } from '../../core/world/city';
import type { Fetch } from '../settings/hiscores';
import { createMia } from './mia';
import { createNameEntry } from './nameEntry';
import { replayAction } from './replay';
import { createScoreOffer, isRetryDue, OFFER_BOARD_TIMEOUT_MS, stampReady } from './scoreOffer';
import { wireWaves } from './waves.wire';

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
	static focused: FakeEl | null = null;
	append(...els: (FakeEl | string)[]) {
		for (const el of els) if (typeof el !== 'string') this.children.push(el);
	}
	after() {}
	replaceChildren(...els: (FakeEl | string)[]) {
		this.children.splice(0, this.children.length);
		this.append(...els);
	}
	setAttribute() {}
	removeAttribute() {}
	focus() {
		FakeEl.focused = this;
	}
	click() {
		this.fire('click');
	}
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

function stubDom() {
	FakeEl.focused = null;
	const body = new FakeEl();
	vi.stubGlobal('document', {
		body,
		get activeElement() {
			return FakeEl.focused;
		},
		createElement: () => new FakeEl(),
		createElementNS: () => new FakeEl()
	});
	return body;
}

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false };
const pilot: RunInput = { launch: () => false, intent: () => level };
const stepsIn = (ms: number) => Math.ceil(ms / STEP_MS);

let cachedRules: RunRules | null = null;
function cityRules(): RunRules {
	if (cachedRules) return cachedRules;
	const layout = cityLayout(7);
	const breach = ceilingBreach(layout);
	const route = leadRoute(breach, boulevardZ(layout, breach));
	const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
	cachedRules = {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		gravity: { ...defaultGravity },
		arrival: breach,
		lead: route,
		roam: roamRules(roamWorld(layout, cityWorld(layout))),
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim
		},
		missiles: true,
		waves: WAVES,
		death: DEATH
	};
	return cachedRules;
}

function stepMs(run: Run, rules: RunRules, ms: number): Run {
	let cur = run;
	for (let i = stepsIn(ms); i > 0; i--) cur = stepRun(cur, pilot, rules).run;
	return cur;
}

/** A real Macross City endless run that just chose End run, returning the frozen run and its `step.over`. */
function endEndlessRun(rules: RunRules): { run: Run; over: RunOver } {
	const base = startRun(rules, { from: 'chase', speed: 0, stages: [] });
	const won: Run = {
		...base,
		clock: 120_000,
		lead: null,
		waves: {
			index: 2,
			phase: 'won',
			phaseMs: rules.waves!.victoryMs + rules.waves!.promptMs,
			escorts: [],
			kills: 11,
			worth: 90
		}
	};
	const endless = applyAct(won, rules, { kind: 'endless' });
	const quitting = applyAct(endless, rules, { kind: 'quit' });
	const step = stepRun(quitting, pilot, rules);
	expect(step.over).toBeDefined();
	expect(step.over!.why).toBe('quit');
	expect(step.over!.score).toBeGreaterThan(0);
	return { run: step.run, over: step.over! };
}

/** A real Macross City run where the pilot is shot down (MIA) with kills on the board. */
function miaCityRun(rules: RunRules): { run: Run; over: RunOver } {
	const base = startRun(rules, { from: 'chase', speed: 0, stages: [] });
	const dying: Run = {
		...base,
		clock: 90_000,
		death: {
			...base.death,
			mia: { atMs: 90_000, afoot: false, at: base.craft.position, from: null }
		},
		waves: {
			...base.waves!,
			kills: 7,
			worth: 60
		}
	};
	const step = stepRun(dying, pilot, rules);
	expect(step.over).toBeDefined();
	expect(step.over!.why).toBe('mia');
	expect(step.over!.score).toBeGreaterThan(0);
	return { run: step.run, over: step.over! };
}

/** A fake `fetch` that answers with `view` after `delayMs` on fake timers (honouring AbortSignal). */
function delayedBoard(view: BoardView, delayMs: number): Fetch {
	return (_url, init) =>
		new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				resolve({
					ok: true,
					status: 200,
					json: async () => view
				} as Response);
			}, delayMs);
			init?.signal?.addEventListener('abort', () => {
				clearTimeout(timer);
				reject(new DOMException('Aborted', 'AbortError'));
			});
		});
}

/** A fake `fetch` that never answers until aborted (for timeout tests). */
function stalledBoard(): Fetch {
	return (_url, init) =>
		new Promise((_resolve, reject) => {
			init?.signal?.addEventListener('abort', () => {
				reject(new DOMException('Aborted', 'AbortError'));
			});
		});
}

describe('scoreOffer & retryDue (#3939)', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('holds Fly again after End run while a 1.5 s board check is still out, then opens name entry', async () => {
		vi.useFakeTimers();
		stubDom();
		const rules = cityRules();
		const { run: initial, over } = endEndlessRun(rules);
		let run = initial;
		const board: BoardView = { top: [], floor: Math.max(1, over.score - 100) };

		const scoreOffer = createScoreOffer({
			scoresUrl: 'https://relay.example/scores',
			fetch: delayedBoard(board, 1_500),
			timeoutMs: OFFER_BOARD_TIMEOUT_MS
		});
		const hud = new FakeEl();
		const again = vi.fn(() => {
			scoreOffer.clear();
		});
		const nameEntry = createNameEntry(hud as unknown as HTMLElement, {
			saved: async () => null,
			skipped: () => {}
		});

		const baseState = () => ({
			menuOpen: false,
			entryOpen: nameEntry.open,
			downed: false,
			canGoAgain: canGoAgain(run.waves, rules.waves),
			canRetry: canRetry(run.death, run.clock, rules.death!)
		});
		const retryDue = () =>
			isRetryDue({
				...baseState(),
				scoreHolding: scoreOffer.holding,
				earthPending: false
			});

		const waves = wireWaves({
			hud: hud as unknown as HTMLElement,
			waveHud: { update() {} } as Parameters<typeof wireWaves>[0]['waveHud'],
			run: () => run,
			rules: () => rules,
			device: () => 'mouse',
			retryDue,
			again,
			nextBiome: () => null,
			onward: () => {},
			act() {},
			refocus: () => {},
			input: { pressBuy: () => {}, pressReady: () => {}, storeCursor: () => 0, setStock() {} }
		});

		// Step.over fired: ask the board.
		scoreOffer.ask(over);

		// Advance 1.0 s: past WAVES.promptMs (0.9 s), but before the 1.5 s board answer.
		run = stepMs(run, rules, 1_000);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(canGoAgain(run.waves, rules.waves)).toBe(true);
		expect(retryDue()).toBe(false);
		expect(scoreOffer.checking).toBe(true);
		expect(scoreOffer.holding).toBe(true);

		// Run the frame: Fly again must NOT appear or take focus while the board question is out.
		waves.frame({ ended: null, down: null });
		expect(hud.all((e) => e.dataset['choice'] === 'again')).toHaveLength(0);
		expect(FakeEl.focused).toBeNull();
		expect(again).not.toHaveBeenCalled();

		// Advance another 0.5 s (1.5 s total): the board answers and the score qualifies.
		await vi.advanceTimersByTimeAsync(500);
		expect(scoreOffer.checking).toBe(false);
		expect(scoreOffer.pending).toEqual(over);
		// Even before the frame opens nameEntry, retryDue stays false so no keydown/pad races ahead.
		expect(retryDue()).toBe(false);

		// End-of-frame check opens the name entry.
		if (stampReady(baseState())) {
			const ready = scoreOffer.take();
			if (ready) nameEntry.show(ready);
		}
		expect(nameEntry.open).toBe(true);
		expect(retryDue()).toBe(false);

		// Skip the name entry -> now Fly again becomes due and can restart the run.
		const skip = hud.all((e) => e.dataset['choice'] === 'skip')[0]!;
		skip.click();
		expect(nameEntry.open).toBe(false);
		expect(retryDue()).toBe(true);
		waves.frame({ ended: null, down: null });
		const flyAgain = hud.all((e) => e.dataset['choice'] === 'again')[0]!;
		expect(FakeEl.focused).toBe(flyAgain);
		flyAgain.click();
		expect(again).toHaveBeenCalledTimes(1);
	});

	it('holds MIA retry in Macross City while a 1.95 s board check is still out, then opens name entry', async () => {
		vi.useFakeTimers();
		stubDom();
		const rules = cityRules();
		const { run: initial, over } = miaCityRun(rules);
		let run = initial;
		const board: BoardView = { top: [], floor: null };

		const scoreOffer = createScoreOffer({
			scoresUrl: 'https://relay.example/scores',
			fetch: delayedBoard(board, 1_950),
			timeoutMs: OFFER_BOARD_TIMEOUT_MS
		});
		const hud = new FakeEl();
		const onRetry = vi.fn();
		const mia = createMia(hud as unknown as HTMLElement, onRetry);
		const nameEntry = createNameEntry(hud as unknown as HTMLElement, {
			saved: async () => null,
			skipped: () => {}
		});

		const baseState = () => ({
			menuOpen: false,
			entryOpen: nameEntry.open,
			downed: false,
			canGoAgain: canGoAgain(run.waves, rules.waves),
			canRetry: canRetry(run.death, run.clock, rules.death!)
		});
		const retryDue = () =>
			isRetryDue({
				...baseState(),
				scoreHolding: scoreOffer.holding,
				earthPending: false
			});

		scoreOffer.ask(over);
		// Advance 1.90 s: past DEATH.promptMs (1.85 s), before the 1.95 s board answer.
		run = stepMs(run, rules, 1_900);
		await vi.advanceTimersByTimeAsync(1_900);
		expect(canRetry(run.death, run.clock, rules.death!)).toBe(true);
		expect(retryDue()).toBe(false);

		// MIA click and keyboard/pad replay must not retry while the question is out.
		mia.update(1_900, 'mouse', retryDue());
		hud.all((e) => e.id === 'mia')[0]!.click();
		expect(onRetry).not.toHaveBeenCalled();
		expect(
			replayAction({
				pressed: true,
				menuUp: false,
				entryOpen: nameEntry.open,
				choosing: false,
				canReplay: false,
				retryDue: retryDue()
			})
		).not.toBe('retry');

		// At 1.95 s the board answers and nameEntry opens.
		await vi.advanceTimersByTimeAsync(50);
		expect(scoreOffer.pending).toEqual(over);
		if (stampReady(baseState())) {
			const ready = scoreOffer.take();
			if (ready) nameEntry.show(ready);
		}
		expect(nameEntry.open).toBe(true);
	});

	it('releases Fly again without opening name entry when a slow board answer says the score did not qualify', async () => {
		vi.useFakeTimers();
		const rules = cityRules();
		const { run: initial, over } = endEndlessRun(rules);
		let run = initial;
		const board: BoardView = { top: [], floor: over.score + 5_000 };

		const scoreOffer = createScoreOffer({
			scoresUrl: 'https://relay.example/scores',
			fetch: delayedBoard(board, 1_500),
			timeoutMs: OFFER_BOARD_TIMEOUT_MS
		});
		scoreOffer.ask(over);

		run = stepMs(run, rules, 1_000);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(
			isRetryDue({
				menuOpen: false,
				entryOpen: false,
				downed: false,
				canGoAgain: canGoAgain(run.waves, rules.waves),
				canRetry: false,
				scoreHolding: scoreOffer.holding,
				earthPending: false
			})
		).toBe(false);

		await vi.advanceTimersByTimeAsync(500);
		expect(scoreOffer.checking).toBe(false);
		expect(scoreOffer.pending).toBeNull();
		expect(scoreOffer.holding).toBe(false);
		expect(
			isRetryDue({
				menuOpen: false,
				entryOpen: false,
				downed: false,
				canGoAgain: canGoAgain(run.waves, rules.waves),
				canRetry: false,
				scoreHolding: scoreOffer.holding,
				earthPending: false
			})
		).toBe(true);
	});

	it('opens name entry after the 2 s timeout when the score relay never answers', async () => {
		vi.useFakeTimers();
		const rules = cityRules();
		const { run: initial, over } = endEndlessRun(rules);
		let run = initial;

		const scoreOffer = createScoreOffer({
			scoresUrl: 'https://relay.example/scores',
			fetch: stalledBoard(),
			timeoutMs: OFFER_BOARD_TIMEOUT_MS
		});
		scoreOffer.ask(over);

		run = stepMs(run, rules, 1_000);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(canGoAgain(run.waves, rules.waves)).toBe(true);
		expect(
			isRetryDue({
				menuOpen: false,
				entryOpen: false,
				downed: false,
				canGoAgain: canGoAgain(run.waves, rules.waves),
				canRetry: false,
				scoreHolding: scoreOffer.holding,
				earthPending: false
			})
		).toBe(false);
		expect(scoreOffer.checking).toBe(true);
		expect(scoreOffer.holding).toBe(true);

		await vi.advanceTimersByTimeAsync(OFFER_BOARD_TIMEOUT_MS - 1_000);
		expect(scoreOffer.checking).toBe(false);
		expect(scoreOffer.pending).toEqual(over);
		expect(scoreOffer.take()).toEqual(over);
		expect(scoreOffer.holding).toBe(false);
	});

	it('drops an in-flight board check on clear() so a reset is never blocked by a stale answer', async () => {
		vi.useFakeTimers();
		const over: RunOver = {
			why: 'quit',
			kills: 10,
			scouts: 0,
			worth: 80,
			score: scoreOf({ kills: 10, scouts: 0, worth: 80, ms: 90_000 }),
			ms: 90_000,
			wave: 4,
			endless: true
		};
		const scoreOffer = createScoreOffer({
			scoresUrl: 'https://relay.example/scores',
			fetch: delayedBoard({ top: [], floor: null }, 1_500),
			timeoutMs: OFFER_BOARD_TIMEOUT_MS
		});

		scoreOffer.ask(over);
		expect(scoreOffer.checking).toBe(true);
		await vi.advanceTimersByTimeAsync(500);
		scoreOffer.clear();
		expect(scoreOffer.checking).toBe(false);
		expect(scoreOffer.holding).toBe(false);
		expect(scoreOffer.pending).toBeNull();

		await vi.advanceTimersByTimeAsync(1_000);
		expect(scoreOffer.checking).toBe(false);
		expect(scoreOffer.holding).toBe(false);
		expect(scoreOffer.pending).toBeNull();
	});

	it('queues immediately when scoresUrl is null and holds retry until taken', () => {
		const over: RunOver = {
			why: 'quit',
			kills: 5,
			scouts: 0,
			worth: 40,
			score: scoreOf({ kills: 5, scouts: 0, worth: 40, ms: 60_000 }),
			ms: 60_000,
			wave: 4,
			endless: true
		};
		const scoreOffer = createScoreOffer({
			scoresUrl: null,
			fetch: stalledBoard()
		});
		scoreOffer.ask(over);
		expect(scoreOffer.checking).toBe(false);
		expect(scoreOffer.pending).toEqual(over);
		expect(scoreOffer.holding).toBe(true);
		expect(scoreOffer.take()).toEqual(over);
		expect(scoreOffer.holding).toBe(false);
	});

	it('holds retry while earthPending is queued so Earth post-run scores cannot be bypassed', () => {
		const base = {
			menuOpen: false,
			entryOpen: false,
			downed: false,
			canGoAgain: false,
			canRetry: true
		};
		expect(stampReady(base)).toBe(true);
		expect(isRetryDue({ ...base, scoreHolding: false, earthPending: true })).toBe(false);
		expect(isRetryDue({ ...base, scoreHolding: false, earthPending: false })).toBe(true);
	});
});
