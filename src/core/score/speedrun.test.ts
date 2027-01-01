// Speedrun clock & eligibility (#3750): plays a finished run across the change from
// Macross City to Earth, verifying the time is both parts added together with pauses,
// loading, opening and Victory wait adding nothing, and verifies normal-start eligibility.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import {
	carriedOf,
	consumeContinue,
	continueSearch,
	isCarried,
	markContinue
} from '../continue/continue';
import { EARTH_WAVES } from '../earth/waveCounts';
import { hasWreck } from '../earth/lastWreck';
import { EXPERIMENTS, experimentSearch, toggle } from '../experiments';
import { STEP_MS } from '../loop';
import { cityRulesData } from '../net';
import { applyAct } from '../net/acts';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { applyHit, stepRun, wonOver, type Run, type RunInput, type RunRules } from '../run';
import { scoutUp } from '../earth/scout';
import { canGoAgain, engaged, victorious, WAVES } from '../waves/waves';
import { postRefusal, speedLeastMs } from './board';
import { cleanSpeedrunLink, isSpeedrunEligible } from './speedrun';

const SEED = 5;
const STILL = hands();
const READY = hands({ ready: () => true });
const SKIP = hands({ skip: () => true });

function buildRules(search: string, arrival: boolean): RunRules {
	const data = cityRulesData(search, { seed: SEED, lowPower: false, arrival });
	return buildCityRules(data, code, {
		sim: citySim(search, SEED, { lowPower: false, graze: data.graze })
	});
}

function stepMs(run: Run, rules: RunRules, ms: number, input: RunInput = STILL): Run {
	const ticks = Math.ceil(ms / STEP_MS);
	let cur = run;
	for (let i = 0; i < ticks && !cur.death.mia; i++) cur = stepRun(cur, input, rules).run;
	return cur;
}

/** Kills every engaged foe in Macross City (lead + escorts). */
function killCityFoes(run: Run, rules: RunRules): Run {
	let cur = run;
	const foes = [cur.lead, ...(cur.waves?.escorts ?? [])];
	for (const foe of foes) {
		if (foe && engaged(foe) && foe.id !== undefined) {
			cur = applyHit(cur, { victim: { kind: 'foe', id: foe.id }, damage: 1000 }, rules).run;
		}
	}
	return cur;
}

/** Kills every standing Invid on Earth. */
function killEarthFoes(run: Run, rules: RunRules): Run {
	let cur = run;
	for (const s of (cur.scouts ?? []).filter(scoutUp)) {
		cur = applyHit(
			cur,
			{ victim: { kind: 'scout', id: s.id }, damage: s.health.max * 4 },
			rules
		).run;
	}
	return cur;
}

function memoryStorage() {
	const kept = new Map<string, string>();
	return {
		getItem: (k: string) => kept.get(k) ?? null,
		setItem: (k: string, v: string) => void kept.set(k, v),
		removeItem: (k: string) => void kept.delete(k)
	};
}

describe('full-game speedrun clock across Macross City and Earth (#3750)', () => {
	it('plays a finished run across the change from Macross City to Earth: time is both parts added, pauses, opening and victory wait add nothing, and relay accepts it (#3750, #4358)', () => {
		// 1. Play Macross City from arrival through all 3 waves to Victory.
		const cityRules = buildRules('?biome=city&cityseed=5', true);
		let city = startRun(cityRules, { from: 'arrival', speed: 150, stages: [] });
		// Advance past arrival descent into wave 1 flight.
		for (let t = 0; t < 300 && city.arrival?.phase === 'descent'; t++) {
			city = stepRun(city, STILL, cityRules).run;
		}
		expect(city.arrival?.phase).not.toBe('descent');

		// Clear all 3 Macross City waves (giving each wave ~1.5s of fight so combat pace is realistic).
		for (let wave = 0; wave < WAVES.lineup.length; wave++) {
			// Wait until at least one foe is engaged (skipping any raid cutscene and quiet lulls).
			for (let t = 0; t < 1200; t++) {
				if (city.raid?.scene) {
					city = stepRun(city, SKIP, cityRules).run;
					continue;
				}
				if (city.waves?.phase === 'quiet') {
					city = stepRun(city, READY, cityRules).run;
					continue;
				}
				const foes = [city.lead, ...(city.waves?.escorts ?? [])];
				if (city.waves?.phase === 'fighting' && foes.some(engaged)) break;
				city = stepRun(city, STILL, cityRules).run;
			}
			// Fight briefly and clear all foes of this wave as they become engaged.
			city = stepMs(city, cityRules, 1500);
			for (let t = 0; t < 600 && city.waves?.phase === 'fighting'; t++) {
				city = killCityFoes(city, cityRules);
				city = stepRun(city, STILL, cityRules).run;
			}
			expect(city.waves!.index).toBe(wave);
			if (wave < WAVES.lineup.length - 1) expect(city.waves!.phase).toBe('quiet');
		}
		expect(city.waves!.phase).toBe('won');

		// Advance until the Victory stamp lands and holds the clock.
		for (let t = 0; t < 300 && !canGoAgain(city.waves, cityRules.waves); t++) {
			city = stepRun(city, STILL, cityRules).run;
		}
		expect(victorious(city.waves, cityRules.waves)).toBe(true);
		const cityCarried = carriedOf(city);
		expect(cityCarried.kills).toBe(7);
		expect(cityCarried.ms).toBeGreaterThan(10_000);

		// Waiting on Macross City's Victory screen / ESC menu pause adds nothing to the clock.
		const cityWaited = stepMs(city, cityRules, 3_000);
		expect(carriedOf(cityWaited).ms).toBe(cityCarried.ms);

		// 2. Carry across the reload into Earth via sessionStorage.
		const store = memoryStorage();
		const marked = { ...cityCarried, speedrun: true as const };
		expect(isCarried(marked)).toBe(true);
		expect(isCarried({ ...cityCarried, speedrun: 'yes' })).toBe(false);
		expect(markContinue(store, marked)).toBe(true);
		const continued = consumeContinue(store)!;
		expect(continued).toEqual(marked);

		// 3. Boot Earth via continueSearch (into the opening behind the mesa).
		const earthRules = buildRules(`${continueSearch('?toearth=on')}&cityseed=5`, false);
		let earth = startRun(earthRules, {
			from: 'deck',
			speed: 0,
			stages: [],
			carried: continued
		});
		expect(earth.opening).toBeDefined();

		// Spend time in Earth's opening (yard + landing): adds nothing to the run's time.
		earth = stepMs(earth, earthRules, 3_000);
		expect(earth.clock).toBeGreaterThan(2_500);
		earth = applyAct(earth, earthRules, { kind: 'skipOpening' });
		expect(earth.opening).toBeUndefined();
		const earthStartClock = earth.clock;

		// Move pilot out of harm's way on foot so Invid don't kill the pilot during test steps.
		earth = placePilot(earth, earthRules, { x: 0, y: 0, z: 560 }, 0);

		// Clear all 8 Earth waves: a moment of fight in each, and the time an honest run
		// takes spent in the first lull, where there is nobody to step.
		for (let wave = 0; wave < EARTH_WAVES; wave++) {
			if (earth.waves!.phase === 'quiet') {
				if (wave === 1) earth = stepMs(earth, earthRules, 40_000);
				earth = stepMs(earth, earthRules, 100, READY);
			}
			expect(earth.waves!.phase).toBe('fighting');
			earth = stepMs(earth, earthRules, 250);
			earth = killEarthFoes(earth, earthRules);
			// What was shot down out of the sky falls first: the big ones from high up.
			for (let t = 0; t < 900 && earth.waves!.phase === 'fighting'; t++)
				earth = stepRun(earth, STILL, earthRules).run;
		}
		expect(earth.waves!.phase).toBe('won');
		const earthTownMs = earth.waves!.wonAt! - earthStartClock;
		expect(earthTownMs).toBeGreaterThan(5_500);

		// Waiting on Earth's Victory screen or menus adds nothing to the final time.
		const earthAtOnce = wonOver(earth)!;
		const earthWaited = stepMs(earth, earthRules, 3_000);
		const earthLater = wonOver(earthWaited)!;
		expect(earthLater).toEqual(earthAtOnce);

		// Total time is city + Earth town added together (within 1 tick rounding).
		expect(earthAtOnce.ms).toBeCloseTo(cityCarried.ms + earthTownMs, 3);
		expect(earthAtOnce.kills).toBe(7 + 74);
		expect(earthAtOnce.scouts).toBe(64);
		expect(earthAtOnce.wave).toBe(EARTH_WAVES);

		// And the relay accepts this honest run on the Fastest runs board.
		expect(speedLeastMs('speed8')).toBeGreaterThan(0);
		expect(
			postRefusal(
				{
					name: 'Rick',
					kills: earthAtOnce.kills,
					scouts: earthAtOnce.scouts,
					worth: earthAtOnce.worth,
					ms: earthAtOnce.ms,
					wave: earthAtOnce.wave,
					build: '#3750'
				},
				'speed8'
			)
		).toBeNull();
	}, 25_000);
});

describe('speedrun eligibility (#3750)', () => {
	it('allows only a normal single-player finish with clean link words, and disqualifies direct Earth, staged waves, debug/sim switches, endless, death, quit and multiplayer (#3750)', () => {
		// Clean links: empty, Earth toggle, player graphics/control prefs, custom relay URL.
		for (const ok of [
			'',
			'?toearth=on',
			'?pitch=invert&wheel=normal&touch=drag',
			'?shadows=off&cityshadows=off&bloom=off&cityfilm=off&shafts=off',
			'?toearth=on&scores=http://localhost:4188/scores&fps=on'
		]) {
			expect(cleanSpeedrunLink(ok), ok).toBe(true);
		}

		// Disqualified links: direct biome, staged wave, debug, or sim switches.
		for (const bad of [
			'?biome=earth&at=chase',
			'?biome=earth&at=opening',
			'?biome=city&at=chase',
			'?wave=2',
			'?wave=won',
			'?wave=endless',
			'?intro=0',
			'?cityseed=5',
			'?waves=off',
			'?raids=off',
			'?death=off',
			'?harm=off',
			'?shield=off',
			'?gravity=off',
			'?bigger=waves',
			'?shotkills=20',
			'?shotspeed=210000',
			'?aiedit=on',
			'?world=coop-1',
			'?perf=1'
		]) {
			expect(cleanSpeedrunLink(bad), bad).toBe(false);
		}

		const base = {
			fromNormalStart: true,
			search: '?toearth=on',
			multiplayer: false,
			why: 'won' as const,
			endless: false,
			wave: EARTH_WAVES
		};
		expect(isSpeedrunEligible(base)).toBe(true);
		expect(isSpeedrunEligible({ ...base, fromNormalStart: false })).toBe(false);
		expect(isSpeedrunEligible({ ...base, search: '?biome=earth&at=chase' })).toBe(false);
		expect(isSpeedrunEligible({ ...base, search: '?wave=3&toearth=on' })).toBe(false);
		expect(isSpeedrunEligible({ ...base, search: '?waves=off&toearth=on' })).toBe(false);
		expect(isSpeedrunEligible({ ...base, multiplayer: true })).toBe(false);
		expect(isSpeedrunEligible({ ...base, why: 'mia' })).toBe(false);
		expect(isSpeedrunEligible({ ...base, why: 'quit' })).toBe(false);
		expect(isSpeedrunEligible({ ...base, endless: true })).toBe(false);
		expect(isSpeedrunEligible({ ...base, wave: 2 })).toBe(false);
	});

	it('counts a run when wave eight is beaten, and no longer at the third (#4358)', () => {
		const at = (wave: number) =>
			isSpeedrunEligible({
				fromNormalStart: true,
				search: '?toearth=on',
				multiplayer: false,
				why: 'won',
				endless: false,
				wave
			});
		expect(Array.from({ length: 10 }, (_, k) => k + 1).filter(at)).toEqual([8]);
	});

	it('keeps a finished run that has a looks-or-sound-only Experimental switch on, and refuses one that changes the rules (#4234)', () => {
		const finished = (search: string) =>
			isSpeedrunEligible({
				fromNormalStart: true,
				search,
				multiplayer: false,
				why: 'won',
				endless: false,
				wave: EARTH_WAVES
			});
		// Every word of every entry in the menu, stored beside Earth as a player has it.
		const words = EXPERIMENTS.flatMap((e) =>
			e.options.flatMap((o) =>
				o.value === null ? [] : [{ param: e.param, value: o.value, tag: e.tag }]
			)
		);
		for (const { param, value, tag } of words) {
			const search = experimentSearch('', { toearth: 'on', [param]: value });
			expect(cleanSpeedrunLink(search), search).toBe(tag === 'view');
			expect(finished(search), search).toBe(tag === 'view');
		}

		// The same whatever the menu holds today.
		const entry = { on: 'on', label: '', about: '', issue: 4234 };
		const registry = [
			toggle({ ...entry, param: 'looks', tag: 'view' }),
			toggle({ ...entry, param: 'rules', tag: 'sim' })
		];
		expect(cleanSpeedrunLink('?looks=on', registry)).toBe(true);
		expect(cleanSpeedrunLink('?rules=on', registry)).toBe(false);
		expect(cleanSpeedrunLink('?looks=on&rules=on', registry)).toBe(false);
	});

	it('keeps a clean Earth run without a wreck on the Fastest runs board, and disqualifies one that starts with a wreck (#4343)', () => {
		const earthRules = buildRules('?biome=earth&at=opening&scout=off', false);
		const base = {
			fromNormalStart: true,
			search: '?toearth=on',
			multiplayer: false,
			why: 'won' as const,
			endless: false,
			wave: EARTH_WAVES
		};
		const first = startRun(earthRules, { from: 'deck', speed: 0, stages: [] });
		expect(hasWreck(first, earthRules)).toBe(false);
		expect(isSpeedrunEligible({ ...base, hasWreck: hasWreck(first, earthRules) })).toBe(true);

		const withScrap = startRun(earthRules, {
			from: 'deck',
			speed: 0,
			stages: [],
			wreck: { x: -60, z: 0, heading: 1, scrap: 7 }
		});
		expect(hasWreck(withScrap, earthRules)).toBe(true);
		expect(isSpeedrunEligible({ ...base, hasWreck: hasWreck(withScrap, earthRules) })).toBe(false);

		const emptyWreck = startRun(earthRules, {
			from: 'deck',
			speed: 0,
			stages: [],
			wreck: { x: -60, z: 0, heading: 1, scrap: 0 }
		});
		expect(hasWreck(emptyWreck, earthRules)).toBe(true);
		expect(isSpeedrunEligible({ ...base, hasWreck: hasWreck(emptyWreck, earthRules) })).toBe(false);

		expect(isSpeedrunEligible({ ...base, hasWreck: false })).toBe(true);
		expect(isSpeedrunEligible({ ...base, hasWreck: true })).toBe(false);
	});
});
