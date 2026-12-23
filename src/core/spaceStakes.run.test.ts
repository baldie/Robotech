import { describe, expect, it } from 'vitest';
import { DEATH } from './death/death';
import { stepGuardian } from './guardian/guardian';
import { gunAim } from './guardian/view';
import { add, length, scale, sub, type Vec3 } from './math';
import { baseMeters, METERS } from './meters/meters';
import { MISSILE } from './missile/missile';
import { lookRotation } from './mission/sequencer';
import { NEW_SDF1_LAYOUT } from './mission/breach';
import { buildCityRules } from './net/cityRules';
import { buildSpaceRules, cityRulesData, spaceRulesData } from './net/rules';
import { handoffStart, isRunStart, startRun } from './net/start';
import * as onFoot from './onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules, type RunStep } from './run';

// The space chase's stakes (#2611, David on #2607): the city's own crash and
// ammo rules, what is left carried into the city, and an intruder that never fires.

const code = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const space = (search = '') => buildSpaceRules(spaceRulesData(`?intro=0${search}`), code);
const SECOND = 60;

/** Nose from `from` at `to`. */
const facing = (from: Vec3, to: Vec3) => {
	const d = sub(to, from);
	return lookRotation(scale(d, 1 / length(d)));
};

interface Hands {
	fire?: (t: number) => boolean;
	missile?: (t: number) => boolean;
	boost?: boolean;
}

function hands({ fire, missile, boost = false }: Hands = {}): RunInput {
	let f = 0;
	let m = 0;
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 1, boost }),
		fire: () => fire?.(f++) ?? false,
		missile: () => missile?.(m++) ?? false
	};
}

function play(
	run: Run,
	input: RunInput,
	ticks: number,
	rules: RunRules,
	each?: (s: RunStep) => void
) {
	for (let i = 0; i < ticks; i++) {
		const step = stepRun(run, input, rules);
		each?.(step);
		run = step.run;
	}
	return run;
}

/** Straight at the sealed hull beside the breach, from 150 m out, on the burner. */
function atTheHull(rules: RunRules): Run {
	const { center, normal } = NEW_SDF1_LAYOUT.breach;
	const craft = {
		position: add(center, scale(normal, 150)),
		orientation: lookRotation(scale(normal, -1)),
		speed: 200
	};
	return { ...createRun(rules, 'deck'), craft, craftBefore: craft };
}

/** Flown into the hull again and again: nosed back at it each time, until it is lost. */
function crash(rules: RunRules, seconds = 20) {
	let run = atTheHull(rules);
	const { center } = NEW_SDF1_LAYOUT.breach;
	const input = hands({ boost: true });
	const hullHits: { shieldDown: boolean }[] = [];
	let mias = 0;
	for (let i = 0; i < seconds * SECOND; i++) {
		if (!run.death.mia) {
			const orientation = facing(run.craft.position, center);
			run = { ...run, craft: { ...run.craft, orientation } };
		}
		const step = stepRun(run, input, rules);
		if (step.death?.hull) hullHits.push({ shieldDown: !!step.hit?.down });
		if (step.death?.mia) mias++;
		run = step.run;
	}
	return { run, hullHits, mias };
}

describe('crashing in the space chase (#2611)', () => {
	it('ends the run by the city’s rules: the shield first, then three hull hits', () => {
		const rules = space();
		const { run, hullHits, mias } = crash(rules);
		expect(run.death.mia).toMatchObject({ afoot: false });
		expect(mias).toBe(1);
		expect(hullHits).toHaveLength(DEATH.hullHits);
		expect(hullHits.every((h) => h.shieldDown)).toBe(true);
		// Held on the blow, as in the city.
		const held = play(run, hands({ boost: true }), SECOND, rules);
		expect(held.craft).toEqual(run.craft);
	});

	it('survives one hard crash on a full shield', () => {
		let first: RunStep | null = null;
		const rules = space();
		play(atTheHull(rules), hands({ boost: true }), 2 * SECOND, rules, (s) => {
			if (!first && s.hit) first = s;
		});
		expect(first).not.toBeNull();
		expect(first!.run.death).toEqual({ hits: 0, hitAt: null, mia: null });
	});

	it('never dies with ?death=off', () => {
		expect(crash(space('&death=off')).run.death.mia).toBeNull();
	});

	it('starts again from the deck, whole and at base bars', () => {
		const rules = space();
		const again = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		expect(again.death.hits).toBe(0);
		expect(again.meters).toEqual(baseMeters(METERS));
	});
});

describe('ammo in the space chase (#2611)', () => {
	const gap = Math.ceil((MISSILE.reloadMs + 1000) / (1000 / SECOND));

	it('counts the missiles: the base salvos, then an empty press', () => {
		const rules = space();
		let salvos = 0;
		let empty = 0;
		const presses = METERS.missiles.base + 2;
		const run = play(
			createRun(rules, 'deck'),
			hands({ missile: (t) => t % gap === 0 }),
			presses * gap,
			rules,
			(s) => {
				if (s.missiles?.salvo) salvos++;
				if (s.missiles?.empty) empty++;
			}
		);
		expect(salvos).toBe(METERS.missiles.base);
		expect(empty).toBe(2);
		expect(run.meters!.missiles.level).toBe(0);
	});

	for (const form of ['fighter', 'guardian', 'battloid'] as const)
		it(`drains the gun, locks it when it runs out, and refills it: ${form}`, () => {
			const rules = space();
			const start = createRun(rules, 'deck');
			const stood = form !== 'fighter';
			const run: Run = {
				...start,
				mode: {
					...start.mode!,
					form,
					progress: stood ? 1 : 0,
					stand: form === 'battloid' ? 1 : 0
				}
			};
			let rounds = 0;
			const cues: string[] = [];
			const out = play(run, hands({ fire: () => true }), 8 * SECOND, rules, (s) => {
				if (!cues.length) rounds += s.gun?.shots.length ?? 0;
				if (s.gun?.cue) cues.push(s.gun.cue);
			});
			expect(cues[0]).toBe('overheat');
			expect(rounds).toBe(METERS.gun.base * METERS.gun.roundsPerTick);
			const rested = play(out, hands(), 5 * SECOND, rules);
			expect(rested.meters!.gun.level).toBe(METERS.gun.base);
			expect(rested.meters!.gunLocked).toBe(false);
		});

	it('is endless with ?meters=off, as before', () => {
		const rules = space('&meters=off');
		let rounds = 0;
		const run = play(
			createRun(rules, 'deck'),
			hands({ fire: () => true }),
			8 * SECOND,
			rules,
			(s) => {
				rounds += s.gun?.shots.length ?? 0;
			}
		);
		expect(run.meters).toBeNull();
		expect(rounds).toBeGreaterThan(METERS.gun.base * METERS.gun.roundsPerTick);
	});
});

describe('ammo carried into the city (#2611)', () => {
	const city = buildCityRules(
		cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true, supplySeed: 1 }),
		code
	);

	it('starts the city with what the chase left', () => {
		const rules = space();
		const spent = play(
			createRun(rules, 'deck'),
			hands({ missile: (t) => t === 5, fire: (t) => t >= 60 }),
			2 * SECOND,
			rules
		);
		expect(spent.meters).not.toBeNull();
		expect(spent.meters!.missiles.level).toBe(METERS.missiles.base - 1);
		expect(spent.meters!.gun.level).toBeLessThan(METERS.gun.base);
		const start = handoffStart(spent);
		// It crosses the wire to the server as it is.
		expect(isRunStart(JSON.parse(JSON.stringify(start)))).toBe(true);
		const arrived = startRun(city, start);
		expect(arrived.meters).toEqual(spent.meters);
		expect(arrived.craft.speed).toBeGreaterThan(0);
	});

	it('gives a pilot who fired everything a way on: the gun refills, crates lie about', () => {
		const chase = createRun(space(), 'deck');
		expect(chase.meters).not.toBeNull();
		const dry: Run = {
			...chase,
			meters: {
				...chase.meters!,
				missiles: { ...chase.meters!.missiles, level: 0 },
				gun: { ...chase.meters!.gun, level: 0 },
				gunIdleMs: 0,
				gunLocked: true
			}
		};
		const arrived = startRun(city, handoffStart(dry));
		expect(arrived.meters!.missiles.level).toBe(0);
		expect(arrived.supplies!.filter((s) => s.kind === 'missiles').length).toBeGreaterThan(0);
		// Past the way in, where the gun is the player's again.
		const later = play(arrived, hands(), 15 * SECOND, city);
		expect(later.meters!.gun.level).toBe(METERS.gun.base);
	});

	it('a retry in the city is at base bars, as before', () => {
		const again = startRun(city, { from: 'arrival', speed: 150, stages: [] });
		expect(again.meters).toEqual(baseMeters(METERS));
	});

	it('refuses bars that are not bars', () => {
		const start = handoffStart(createRun(space(), 'deck'));
		const meters = start.meters!;
		const bad = [
			{ ...meters, bay: 'nukes' },
			{ ...meters, gunIdleMs: 'soon' },
			{ ...meters, missiles: { level: 9, max: 3 } },
			{ ...meters, gun: { level: -1, max: 10 } },
			{ ...meters, gunLocked: 1 },
			null
		];
		for (const m of bad) expect(isRunStart({ ...start, meters: m })).toBe(false);
	});
});

describe('the intruder in the space chase (#2611, David: it does not shoot)', () => {
	it('never fires, from contact to the breach', () => {
		const rules = space();
		let run = createRun(rules, 'deck');
		const input = hands();
		const phases = new Set<string>();
		let shots = 0;
		for (let i = 0; i < 120 * SECOND && run.mission.phase !== 'ended'; i++) {
			// Flown after it, wide of the hull and of it: nothing but its fire could hurt.
			const foe = run.mission.intruder?.position;
			if (foe) {
				const position = add(foe, { x: 0, y: 200, z: 300 });
				run = { ...run, craft: { ...run.craft, position, orientation: facing(position, foe) } };
			}
			const step = stepRun(run, input, rules);
			run = step.run;
			phases.add(run.mission.phase);
			shots += (step.intruderFire?.shots.length ?? 0) + (step.intruderFire?.blasts.length ?? 0);
		}
		expect(phases).toContain('contact');
		expect(phases).toContain('chase');
		expect(phases).toContain('entry');
		expect(shots).toBe(0);
	});
});
