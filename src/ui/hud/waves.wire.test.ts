// The store on the HUD of a page that opened in space (#3035): the economy
// comes with the city's rules, after the HUD is wired.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { spaceRulesData, type GuardianCode } from '../../core/net';
import { stood } from '../../core/net/useElsewhere.checks';
import { buildSpaceRules } from '../../core/net/rules';
import type { StartStage } from '../../core/net/start';
import {
	applyHit,
	countdownLeft,
	stepRun,
	storeNow,
	type Run,
	type RunRules
} from '../../core/run';
import { biomeName } from '../../core/biomeCard/card';
import { pickBiome } from '../../core/city/pick';
import { citySim } from '../../core/city/simCity';
import { canMark, nextBiome } from '../../core/continue/continue';
import { TIERS } from '../../core/combat/damage';
import { createArmour } from '../../core/drive/armour';
import { INVID_WAVES } from '../../core/earth/invidWaves';
import { TRUCK, truckTail } from '../../core/earth/trucks';
import { invidCount } from '../../core/earth/waveCounts';
import { cityRulesData } from '../../core/net';
import { buildCityRules } from '../../core/net/cityRules';
import { startRun } from '../../core/net/start';
import { placePilot } from '../../core/onfoot/placePilot';
import { code, hands, use } from '../../core/players/hands.checks';
import { createFlightInput } from '../../render/devices/flightInput';
import { wireWaves } from './waves.wire';

/** As much of an element as the waves' HUD uses. */
class El {
	id = '';
	className = '';
	textContent = '';
	hidden = false;
	readonly dataset: Record<string, string> = {};
	readonly children: El[] = [];
	readonly on = new Map<string, () => void>();
	readonly classList = { add() {}, toggle() {} };
	append(...els: El[]) {
		this.children.push(...els);
	}
	after() {}
	setAttribute() {}
	replaceChildren(...els: El[]) {
		this.children.splice(0, this.children.length, ...els);
	}
	focus() {}
	addEventListener(type: string, act: () => void) {
		this.on.set(type, act);
	}
	/** Every element under this one that `is` holds for. */
	all(is: (el: El) => boolean): El[] {
		return this.children.flatMap((c) => [...(is(c) ? [c] : []), ...c.all(is)]);
	}
}

/** The page wired in space, as a friend's plain link opens; `into` moves it to a city's run and rules. */
function openedInSpace(next: string | null = null) {
	vi.stubGlobal('document', { createElement: () => new El(), body: new El() });
	const hud = new El();
	let rules: RunRules = buildSpaceRules(
		spaceRulesData('', { intruderAi: null } as Parameters<typeof spaceRulesData>[1]),
		null as GuardianCode | null
	);
	let run = {} as Run;
	const pressBuy = vi.fn();
	const pressReady = vi.fn();
	const refocus = vi.fn();
	const again = vi.fn();
	const onward = vi.fn();
	const strip = vi.fn();
	const waves = wireWaves({
		hud: hud as unknown as HTMLElement,
		waveHud: { update: strip } as Parameters<typeof wireWaves>[0]['waveHud'],
		run: () => run,
		rules: () => rules,
		device: () => 'mouse',
		retryDue: () => next !== null,
		again,
		nextBiome: () => next,
		onward,
		act() {},
		refocus,
		input: { pressBuy, pressReady, storeCursor: () => 0, setStock() {} }
	});
	return {
		/** What the strip of wave pips was last told. */
		strip: () => strip.mock.lastCall?.[0],
		spaceEconomy: rules.economy ?? null,
		pressBuy,
		pressReady,
		refocus,
		again,
		onward,
		/** The Victory screen's buttons. */
		choices: () => hud.all((e) => !!e.dataset['choice']),
		show(r: Run, rr: RunRules) {
			[run, rules] = [r, rr];
			waves.frame({ ended: null, down: null });
		},
		/** The Ready button. */
		ready: () => hud.all((e) => e.className === 'chip' && !e.dataset['item'])[0]!,
		/** The countdown's clock, when it is on screen. */
		clock() {
			const root = hud.all((e) => e.id === 'economy')[0]!;
			const box = root.all((e) => e.className === 'countdown')[0]!;
			return root.hidden || box.hidden
				? null
				: box.all((e) => e.className === 'clock')[0]!.textContent;
		},
		/** The closed-shop hint's words, when on screen (#4165). */
		shut() {
			const root = hud.all((e) => e.id === 'economy')[0];
			const hint = root?.all((e) => e.className === 'shut')[0];
			return root && !root.hidden && hint && !hint.hidden ? hint.textContent : null;
		},
		/** The store's list, when it is on screen. */
		store() {
			const root = hud.all((e) => e.id === 'economy')[0];
			const list = root?.all((e) => e.className === 'store')[0];
			return root && !root.hidden && list && !list.hidden ? list : null;
		}
	};
}

/** The pilot at (`gap` m beside) the first depot's console in the countdown. */
const at =
	(gap: number) =>
	(r: RunRules): StartStage[] => {
		const { at: c } = r.consoles![0]!;
		const [x, z] = [c.x + gap * Math.cos(c.yaw), c.z - gap * Math.sin(c.yaw)];
		return [
			{ kind: 'pilot', at: { x, y: c.y, z }, yaw: 0 },
			{ kind: 'store', left: 30, dolls: 12 }
		];
	};

describe('the depot’s store on a page that opened in space (#3035)', () => {
	afterEach(() => vi.unstubAllGlobals());

	for (const [how, players] of [
		['flown into the city, single player', 1],
		['joined a multiplayer world from the title', 2]
	] as const)
		it(`${how}: shows at the console from either side, hides away from it, comes back, and sells`, () => {
			const page = openedInSpace();
			expect(page.spaceEconomy).toBeNull();
			const { rules: city, run: here } = stood('chase', '', at(0));
			const rules = { ...city, players };
			const away = stood('chase', '', at(6)).run;
			for (const [run, open] of [
				[here, true],
				[stood('chase', '', at(-2)).run, true],
				[stood('chase', '', at(2)).run, true],
				[away, false],
				[here, true]
			] as const) {
				expect(storeNow(run, rules) !== null).toBe(open);
				page.show(run, rules);
				expect(page.store() !== null).toBe(open);
			}
			const chip = page.store()!.all((e) => e.dataset['item'] === 'swarm')[0]!;
			chip.on.get('click')!();
			expect(page.pressBuy).toHaveBeenCalledWith('swarm');
		});

	it('gives the keys back to the game after a click on an item or Ready, so the pilot can walk on', () => {
		const page = openedInSpace();
		const { rules, run } = stood('chase', '', at(0));
		page.show(run, rules);
		page
			.store()!
			.all((e) => e.dataset['item'] === 'rate')[0]!
			.on.get('click')!();
		expect(page.pressBuy).toHaveBeenCalledWith('rate');
		expect(page.refocus).toHaveBeenCalledTimes(1);
		page.ready().on.get('click')!();
		expect(page.pressReady).toHaveBeenCalledTimes(1);
		expect(page.refocus).toHaveBeenCalledTimes(2);
	});
});

describe('the lull between waves on Earth (#2906)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('shows its countdown and Ready with no truck by, and none of it in a fight', () => {
		const page = openedInSpace();
		const rulesOf = (words: string) => {
			const search = `?biome=earth&cityseed=5&at=chase${words}`;
			const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
			const sim = citySim(search, 5, { lowPower: false, graze: data.graze });
			return buildCityRules(data, code, { sim });
		};
		const lull = rulesOf('&wave=lull');
		const start = startRun(lull, { from: 'deck', speed: 0, stages: [] });
		const run = stepRun(start, hands(), lull).run;
		expect(countdownLeft(run, lull)).toBe(INVID_WAVES.quietMs / 1000);
		page.show(run, lull);
		expect(page.clock()).toContain('1:15');
		expect(page.store()).toBeNull();
		page.ready().on.get('click')!();
		expect(page.pressReady).toHaveBeenCalledTimes(1);
		const third = rulesOf('&wave=3');
		const fight = startRun(third, { from: 'deck', speed: 0, stages: [] });
		expect(fight.waves).toMatchObject({ index: 2, phase: 'fighting' });
		expect(fight.scouts).toHaveLength(invidCount(2));
		page.show(fight, third);
		expect(page.clock()).toBeNull();
	});

	it('has a pip for each wave there is to beat: eight on Earth, three with the word for them, three in the city (#4358)', () => {
		const page = openedInSpace();
		const pips = (search: string) => {
			const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
			const sim = citySim(search, 5, { lowPower: false, graze: data.graze });
			const rules = buildCityRules(data, code, { sim });
			page.show(startRun(rules, { from: 'deck', speed: 0, stages: [] }), rules);
			return page.strip().count as number;
		};
		const earth = '?biome=earth&cityseed=5&at=chase';
		expect([pips(earth), pips(`${earth}&earthwaves=3`)]).toEqual([8, 3]);
		const city = stood('chase', '', () => []);
		page.show({ ...city.run, waves: { ...city.run.waves!, phase: 'fighting' } }, city.rules);
		expect(page.strip().count).toBe(3);
	});

	it('hides the next-wave countdown on the HUD through a prolonged chase until the opening Scout is defeated (#3597)', () => {
		const page = openedInSpace();
		const search = '?biome=earth&cityseed=5&at=chase';
		const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
		const sim = citySim(search, 5, { lowPower: false, graze: data.graze });
		const chase = buildCityRules(data, code, { sim });
		let run = placePilot(
			startRun(chase, { from: 'deck', speed: 0, stages: [] }),
			chase,
			{ x: 0, y: 0, z: 560 },
			0
		);
		for (let t = 0; t < 60 * 60; t++) run = stepRun(run, hands(), chase).run;
		expect(run.scouts![0]!.alert.state).toBe('unaware');
		page.show(run, chase);
		expect(page.clock()).toBeNull();
		const down = applyHit(
			run,
			{ victim: { kind: 'scout', id: run.scouts![0]!.id }, damage: TIERS.grunt },
			chase
		).run;
		const beaten = stepRun(down, hands(), chase).run;
		page.show(beaten, chase);
		expect(page.clock()).toContain('1:15');
	});

	it('shows Lunk’s truck shop during the lull on foot, on the bike and in Cyclone armor, restores focus after buying, and reopens (#3847)', () => {
		const search = '?biome=earth&cityseed=5&at=yard&wave=lull';
		const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
		const sim = citySim(search, 5, { lowPower: false, graze: data.graze });
		const rules = buildCityRules(data, code, { sim });
		const truck = rules.trucks!.at[0]!;
		const opens = Math.ceil((TRUCK.gateMs / 1000) * 60) + 2;
		const advance = (run: Run, ticks: number) => {
			let now = run;
			for (let t = 0; t < ticks; t++) now = stepRun(now, hands(), rules).run;
			return now;
		};
		const base = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		const bike = base.cars![0]!;
		const mounted = stepRun(
			placePilot(
				{ ...base, tank: { level: 10, max: 10 } },
				rules,
				{ x: bike.x, y: 0, z: bike.z - 0.9 },
				0
			),
			use,
			rules
		).run;
		expect(mounted.drive?.cls).toBe('cyclone');
		const tail = truckTail(truck, 1.5);
		const side = truckTail(truck, 0.4, -1.8);
		const far = truckTail(truck, 14);
		const modes: readonly (readonly [string, Run, (r: Run) => Run, (r: Run) => Run])[] = [
			[
				'on foot without the Cyclone behind the truck',
				placePilot(
					{ ...base, tank: { level: 10, max: 10 } },
					rules,
					{ x: tail.x, y: 0, z: tail.z },
					truck.yaw + Math.PI
				),
				(r) => placePilot(r, rules, { x: far.x, y: 0, z: far.z }, truck.yaw),
				(r) => placePilot(r, rules, { x: tail.x, y: 0, z: tail.z }, truck.yaw + Math.PI)
			],
			[
				'riding the Cyclone',
				{
					...mounted,
					tank: { level: 10, max: 10 },
					drive: {
						...mounted.drive!,
						x: tail.x,
						y: 0,
						z: tail.z,
						heading: truck.yaw + Math.PI,
						vx: 0,
						vz: 0
					},
					foot: { ...mounted.foot!, position: { x: tail.x, y: 0, z: tail.z } }
				},
				(r) => ({ ...r, drive: { ...r.drive!, x: far.x, z: far.z, vx: 0, vz: 0 } }),
				(r) => ({ ...r, drive: { ...r.drive!, x: tail.x, z: tail.z, vx: 0, vz: 0 } })
			],
			[
				'wearing Cyclone armor',
				{
					...mounted,
					tank: { level: 10, max: 10 },
					drive: {
						...mounted.drive!,
						x: side.x,
						y: 0,
						z: side.z,
						heading: truck.yaw + Math.PI,
						vx: 0,
						vz: 0,
						armour: { ...createArmour(), k: 1, up: true }
					},
					foot: { ...mounted.foot!, position: { x: side.x, y: 0, z: side.z } }
				},
				(r) => ({
					...r,
					drive: { ...r.drive!, x: far.x, z: far.z, vx: 0, vz: 0 },
					foot: { ...r.foot!, position: { x: far.x, y: 0, z: far.z } }
				}),
				(r) => ({
					...r,
					drive: { ...r.drive!, x: side.x, z: side.z, vx: 0, vz: 0 },
					foot: { ...r.foot!, position: { x: side.x, y: 0, z: side.z } }
				})
			]
		];
		for (const [label, start, leave, returnTo] of modes) {
			const page = openedInSpace();
			const opened = advance(start, opens);
			page.show(opened, rules);
			expect(page.clock(), label).toMatch(/Next wave \d:\d\d/);
			const list = page.store();
			expect(list, `${label}: shop menu visible`).not.toBeNull();
			list!.all((e) => e.dataset['item'] === 'mines')[0]!.on.get('click')!();
			expect(page.pressBuy, label).toHaveBeenCalledWith('mines');
			expect(page.refocus, label).toHaveBeenCalledTimes(1);
			const closed = advance(leave(opened), opens);
			page.show(closed, rules);
			expect(page.store(), `${label}: shop closes after leaving`).toBeNull();
			const reopened = advance(returnTo(closed), opens);
			page.show(reopened, rules);
			expect(page.store(), `${label}: shop reopens during break`).not.toBeNull();
		}
	});
});

describe('the closed-shop hint near Lunk’s truck (#4165)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('says to come back between waves near a truck in a fight, on foot, on the bike and in armor, and swaps for the shop when the wave ends', () => {
		const rulesOf = (words: string) => {
			const search = `?biome=earth&cityseed=5&at=yard${words}`;
			const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
			const sim = citySim(search, 5, { lowPower: false, graze: data.graze });
			return buildCityRules(data, code, { sim });
		};
		const fight = rulesOf('&wave=3');
		const lull = rulesOf('&wave=lull');
		const truck = fight.trucks!.at[0]!;
		const tail = truckTail(truck, 1.5);
		const side = truckTail(truck, 0.4, -1.8);
		const far = truckTail(truck, 14);
		const base = startRun(fight, { from: 'deck', speed: 0, stages: [] });
		const bike = base.cars![0]!;
		const mounted = stepRun(
			placePilot(
				{ ...base, tank: { level: 10, max: 10 } },
				fight,
				{ x: bike.x, y: 0, z: bike.z - 0.9 },
				0
			),
			use,
			fight
		).run;
		expect(mounted.drive?.cls).toBe('cyclone');
		const at = (p: { x: number; z: number }, armour = false): Run => ({
			...mounted,
			tank: { level: 10, max: 10 },
			drive: {
				...mounted.drive!,
				x: p.x,
				y: 0,
				z: p.z,
				heading: truck.yaw + Math.PI,
				vx: 0,
				vz: 0,
				...(armour ? { armour: { ...createArmour(), k: 1, up: true } } : {})
			},
			foot: { ...mounted.foot!, position: { x: p.x, y: 0, z: p.z } }
		});
		const onFoot = (p: { x: number; z: number }): Run =>
			placePilot(
				{ ...base, tank: { level: 10, max: 10 } },
				fight,
				{ x: p.x, y: 0, z: p.z },
				truck.yaw + Math.PI
			);
		const cases: readonly (readonly [string, (p: { x: number; z: number }) => Run, typeof tail])[] =
			[
				['on foot', onFoot, tail],
				['on the bike', (p) => at(p), tail],
				['in Cyclone armor', (p) => at(p, true), side]
			];
		for (const [label, make, near] of cases) {
			const page = openedInSpace();
			expect(base.waves?.phase, label).toBe('fighting');
			page.show(make(near), fight);
			expect(page.shut(), `${label}: hint near`).toBe('Come back between waves.');
			expect(page.store(), label).toBeNull();
			page.show(make(far), fight);
			expect(page.shut(), `${label}: hint clears away`).toBeNull();
			// The wave ends while the pilot stays: the usual shop, no hint.
			const quiet = make(near);
			const opens = Math.ceil((TRUCK.gateMs / 1000) * 60) + 2;
			let now: Run = { ...quiet, waves: { ...quiet.waves!, phase: 'quiet' } };
			for (let t = 0; t < opens; t++) now = stepRun(now, hands(), lull).run;
			page.show(now, lull);
			expect(page.shut(), `${label}: hint gone in the lull`).toBeNull();
			expect(page.store(), `${label}: shop open`).not.toBeNull();
		}
	});
});

describe('Continue to next level (#2907)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('is on a default single-player win, and goes on, never again (#3413)', () => {
		// As main.ts asks it, for a plain link: no switch anywhere (main.test.ts holds the call).
		const kept = { getItem: () => null, setItem() {}, removeItem() {} };
		const next = nextBiome({ canLeave: canMark(kept), from: pickBiome(''), shared: false });
		expect(next).toBe('earth');
		const page = openedInSpace(biomeName(next!).name);
		const { rules, run } = stood('chase', '&wave=won', () => []);
		const won = { ...run, waves: { ...run.waves!, phase: 'won' as const, phaseMs: 60_000 } };
		page.show(won, rules);
		expect(page.choices().map((b) => b.dataset['choice'])).toEqual(['endless', 'next', 'again']);
		page.choices()[1]!.on.get('click')!();
		expect(page.onward).toHaveBeenCalledTimes(1);
		expect(page.again).not.toHaveBeenCalled();
	});
});

describe('releases on-foot pointer lock on Victory and Run over (#3757)', () => {
	afterEach(() => vi.unstubAllGlobals());

	function lockEnv() {
		const canvas = Object.assign(new EventTarget(), {
			getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
			focus() {
				page.activeElement = canvas;
			},
			requestPointerLock() {
				page.pointerLockElement = canvas;
				page.dispatchEvent(new Event('pointerlockchange'));
				return Promise.resolve();
			}
		});
		const page = Object.assign(new EventTarget(), {
			activeElement: canvas as unknown,
			hidden: false,
			hasFocus: () => true,
			pointerLockElement: null as unknown,
			exitPointerLock: vi.fn(() => {
				page.pointerLockElement = null;
				page.dispatchEvent(new Event('pointerlockchange'));
			}),
			createElement: () => new El(),
			body: new El()
		});
		vi.stubGlobal('document', page);
		vi.stubGlobal('window', new EventTarget());
		vi.stubGlobal('navigator', { getGamepads: () => [] });
		const input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		return { canvas, page, input };
	}

	it('releases pointer lock and clears pending look when Victory appears on foot', () => {
		const { canvas, page, input } = lockEnv();
		const hud = new El();
		const { rules, run: base } = stood('chase', '&wave=won', () => []);
		let currentRun: Run = { ...base, waves: { ...base.waves!, phase: 'fighting', phaseMs: 0 } };
		let retry = false;
		const again = vi.fn();
		const waves = wireWaves({
			hud: hud as unknown as HTMLElement,
			waveHud: { update() {} } as Parameters<typeof wireWaves>[0]['waveHud'],
			run: () => currentRun,
			rules: () => rules,
			device: () => 'mouse',
			retryDue: () => retry,
			again,
			nextBiome: () => null,
			onward: () => {},
			act() {},
			refocus: () => canvas.focus(),
			input
		});

		input.setMode('foot');
		expect(page.pointerLockElement).toBe(canvas);
		canvas.dispatchEvent(
			Object.assign(new Event('pointermove'), {
				pointerType: 'mouse',
				movementX: 40,
				movementY: -10
			})
		);
		expect(input.pendingLook().turn).toBeGreaterThan(0);

		// Boss falls while still on foot (`run.foot` kept): Victory stamp appears, then choices.
		currentRun = {
			...base,
			waves: { ...base.waves!, phase: 'won', phaseMs: rules.waves!.victoryMs }
		};
		waves.frame({ ended: null, down: null });
		expect(page.pointerLockElement).toBeNull();
		expect(page.exitPointerLock).toHaveBeenCalledTimes(1);
		expect(input.pendingLook()).toEqual({ turn: 0, tilt: 0 });

		// Victory buttons appear and respond to a click.
		retry = true;
		currentRun = { ...base, waves: { ...base.waves!, phase: 'won', phaseMs: 60_000 } };
		waves.frame({ ended: null, down: null });
		const flyAgain = hud.all((e) => e.dataset['choice'] === 'again')[0]!;
		flyAgain.on.get('click')!();
		expect(again).toHaveBeenCalledTimes(1);

		input.dispose();
	});

	it('releases pointer lock when Run over appears on foot', () => {
		const { canvas, page, input } = lockEnv();
		const hud = new El();
		const { rules, run: base } = stood('chase', '&wave=won', () => []);
		let currentRun: Run = { ...base, waves: { ...base.waves!, phase: 'fighting', phaseMs: 0 } };
		const waves = wireWaves({
			hud: hud as unknown as HTMLElement,
			waveHud: { update() {} } as Parameters<typeof wireWaves>[0]['waveHud'],
			run: () => currentRun,
			rules: () => rules,
			device: () => 'mouse',
			retryDue: () => true,
			again: () => {},
			nextBiome: () => null,
			onward: () => {},
			act() {},
			refocus: () => canvas.focus(),
			input
		});

		input.setMode('foot');
		expect(page.pointerLockElement).toBe(canvas);

		currentRun = { ...base, waves: { ...base.waves!, over: 'quit', phaseMs: 60_000 } };
		waves.frame({ ended: null, down: null });
		expect(page.pointerLockElement).toBeNull();
		expect(page.exitPointerLock).toHaveBeenCalledTimes(1);

		input.dispose();
	});
});

describe("Earth's Victory choices (#3411)", () => {
	afterEach(() => vi.unstubAllGlobals());

	it('shows Finish and Endless (no Continue or Fly again), calls finish, and hides while ending screens are open', () => {
		vi.stubGlobal('document', { createElement: () => new El(), body: new El() });
		const hud = new El();
		const search = '?biome=earth&cityseed=5&at=chase&wave=won';
		const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
		const sim = citySim(search, 5, { lowPower: false, graze: data.graze });
		const rules = buildCityRules(data, code, { sim });
		const run = {
			...startRun(rules, { from: 'deck', speed: 0, stages: [] }),
			waves: {
				index: 2,
				phase: 'won' as const,
				phaseMs: 60_000,
				escorts: []
			}
		};
		const finish = vi.fn();
		const act = vi.fn();
		let ending = false;
		const waves = wireWaves({
			hud: hud as unknown as HTMLElement,
			waveHud: { update() {} } as Parameters<typeof wireWaves>[0]['waveHud'],
			run: () => run,
			rules: () => rules,
			device: () => 'mouse',
			retryDue: () => !ending,
			again: vi.fn(),
			nextBiome: () => 'Earth',
			onward: vi.fn(),
			earth: true,
			finish,
			endingActive: () => ending,
			act,
			refocus: vi.fn(),
			input: { pressBuy: vi.fn(), pressReady: vi.fn(), storeCursor: () => 0, setStock() {} }
		});
		waves.frame({ ended: null, down: null });
		const buttons = hud.all((e) => !!e.dataset['choice']);
		expect(buttons.map((b) => b.dataset['choice'])).toEqual(['finish', 'endless']);
		buttons[0]!.on.get('click')!();
		expect(finish).toHaveBeenCalledTimes(1);
		buttons[1]!.on.get('click')!();
		expect(act).toHaveBeenCalledWith({ kind: 'endless' });
		ending = true;
		waves.frame({ ended: null, down: null });
		expect(hud.all((e) => !!e.dataset['choice'])).toEqual([]);
	});
});
