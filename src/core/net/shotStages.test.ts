// `npm run shot`'s moments in core (#1315): `?shotfoes=` and `?shotpilot=`
// staged on a real city's run, then stepped by `stepRun` with recorded input:
// the beacon marks the pods and its volley flies at them, the same run twice.
import { describe, expect, it } from 'vitest';
import { TIERS } from '../combat/damage';
import { beaconPose } from '../beacon/pose';
import { allFoes } from '../body/foes';
import { placeFoes, shotFoes, shotGrab, streetSpots, SHOT_FOES_RING } from '../body/placeFoes';
import { headingOf } from '../onfoot/shape';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { liftNow, stepRun, useOffer, type Run, type RunInput, type RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { cityRulesData, type GuardianCode } from '.';
import {
	isRunStart,
	SHOT_KILLS_MAX,
	SHOT_WRECKS_MAX,
	shotCarSide,
	shotHull,
	shotKills,
	shotWrecks,
	startRun
} from './start';
import { DEATH } from '../death/death';
import { podTicks } from '../economy/economy';
import { gunBar, METERS } from '../meters/meters';
import { driveCues } from '../audio/drive';
import { SHOT_HOLES_MAX, shotHoles } from '../waves/raid';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const SEARCH = '?cityseed=5&death=off';
/**
 * A page's rules, built fresh: each new run draws the next of the rules'
 * supply and raid seeds (a retry gets new ones), so a page opened anew, as
 * every shot is, starts the stream over.
 */
const fresh = (): RunRules =>
	buildCityRules(cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: true }), code);
const rules = fresh();

/** The recorded input: hands off, the same every step. */
const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};

function volleyRun(rules: RunRules): Run[] {
	const start = {
		from: 'chase' as const,
		speed: 150,
		stages: [
			{ kind: 'beacon' as const, pose: 'strike' as const, fireIn: 600, shot: 'hatch' as const },
			{ kind: 'foes' as const, count: 3 }
		]
	};
	expect(isRunStart(start)).toBe(true);
	let run = startRun(rules, start);
	const out = [run];
	for (let i = 0; i < 90; i++) {
		run = stepRun(run, still, rules).run;
		out.push(run);
	}
	return out;
}

describe('the shot stages (#1315)', () => {
	it('reads ?shotfoes= as 1 to 6, else none', () => {
		expect(shotFoes('')).toBe(0);
		expect(shotFoes('?shotfoes=3')).toBe(3);
		expect(shotFoes('?shotfoes=40')).toBe(6);
		expect(shotFoes('?shotfoes=-2')).toBe(0);
	});

	it('picks street middles on the ring, apart, the same every time', () => {
		const world = { xs: [0, 100], zs: [50] };
		const spots = streetSpots(world, { x: 40, z: 10 }, 4);
		expect(spots).toHaveLength(4);
		expect(streetSpots(world, { x: 40, z: 10 }, 4)).toEqual(spots);
		for (const s of spots) {
			expect(world.xs.includes(s.x) || world.zs.includes(s.z)).toBe(true);
			const d = Math.hypot(s.x - 40, s.z - 10);
			expect(d).toBeGreaterThanOrEqual(SHOT_FOES_RING.near);
			expect(d).toBeLessThanOrEqual(SHOT_FOES_RING.far);
		}
		for (const a of spots)
			for (const b of spots)
				if (a !== b)
					expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(SHOT_FOES_RING.apart);
	});

	it("stands pods on the street round the planted beacon, on their feet, in place of the pose's own", () => {
		const planted = beaconPose(
			startRun(rules, { from: 'chase', speed: 150, stages: [] }),
			rules,
			'strike'
		)!;
		// The pose stands its own two pods (#1282); `?shotfoes=3` stands three in their place.
		expect(allFoes(planted).filter((f) => f !== null)).toHaveLength(2);
		const run = placeFoes(planted, rules, 3);
		const foes = allFoes(run).filter((f) => f !== null);
		expect(foes).toHaveLength(3);
		const at = run.beacon!.planted!.at;
		for (const f of foes) {
			expect(f!.walker?.grounded).toBe(true);
			expect(Math.hypot(f!.position.x - at.x, f!.position.z - at.z)).toBeLessThanOrEqual(
				SHOT_FOES_RING.far + 1
			);
		}
		// Without the roam's rules there is nowhere to stand them.
		expect(placeFoes(planted, { ...rules, roam: null }, 3)).toBe(planted);
	});

	it('steps to the volley on the marked: stepRun marks the pods and fires on them, the same run twice', () => {
		const a = volleyRun(fresh());
		// The pose marks its own two pods (#1282); from the first step stepRun marks all three.
		expect(a[1]!.beacon?.marked.length).toBe(3);
		const fired = a.find((r) => (r.beacon?.strike?.rounds.length ?? 0) > 0);
		expect(fired).toBeDefined();
		const b = volleyRun(fresh());
		expect(JSON.stringify(b[b.length - 1])).toBe(JSON.stringify(a[a.length - 1]));
	});

	it('stages the pilot at a spot, parked out of the machine', () => {
		const start = {
			from: 'chase' as const,
			speed: 150,
			stages: [{ kind: 'pilot' as const, at: { x: 10, y: 0.3, z: 20 }, yaw: 1 }]
		};
		expect(isRunStart(start)).toBe(true);
		const run = startRun(rules, start);
		expect(run.foot?.position).toEqual({ x: 10, y: 0.3, z: 20 });
		expect(run.foot?.yaw).toBe(1);
		expect(run.craft.speed).toBe(0);
		expect(isRunStart({ ...start, stages: [{ kind: 'pilot', at: { x: 1 }, yaw: 0 }] })).toBe(false);
		expect(isRunStart({ ...start, stages: [{ kind: 'foes', count: 1.5 }] })).toBe(false);
	});

	it('seats the pilot in the nearest car, and a dying one dies on its first step (#810)', () => {
		const driving = buildCityRules(
			cityRulesData(`${SEARCH}`, { seed: 5, lowPower: false, arrival: true }),
			code
		);
		const start = {
			from: 'chase' as const,
			speed: 150,
			stages: [{ kind: 'drive' as const, dying: true }]
		};
		expect(isRunStart(start)).toBe(true);
		const run = startRun(driving, start);
		expect(run.drive).toMatchObject({ health: 0, dead: false });
		const step = stepRun(run, still, driving);
		expect(step.drive?.step?.died).toBe(true);
		expect(step.run.drive?.dead).toBe(true);
		// With the kill switch (`?drive=off`, #1385) there is no car to sit in.
		const walking = buildCityRules(
			cityRulesData(`${SEARCH}&drive=off`, { seed: 5, lowPower: false, arrival: true }),
			code
		);
		expect(startRun(walking, start).drive ?? null).toBeNull();
		expect(isRunStart({ ...start, stages: [{ kind: 'drive' }] })).toBe(false);
	});

	it('leaves the cars round the craft hurt or dead for ?shotwrecks= (#1497)', () => {
		expect(shotWrecks('?shotwrecks=6')).toBe(6);
		expect(shotWrecks('?shotwrecks=99')).toBe(SHOT_WRECKS_MAX);
		expect(shotWrecks('?shotwrecks=x')).toBe(0);
		expect(shotWrecks('')).toBe(0);
		const driving = buildCityRules(
			cityRulesData(`${SEARCH}`, { seed: 5, lowPower: false, arrival: true }),
			code
		);
		const start = {
			from: 'chase' as const,
			speed: 150,
			stages: [{ kind: 'wrecks' as const, count: 3 }]
		};
		expect(isRunStart(start)).toBe(true);
		const cars = startRun(driving, start).cars ?? [];
		expect(cars).toHaveLength(3);
		expect(cars.map((c) => c.dead)).toEqual([true, false, false]);
		expect(cars[1]!.health).toBe(1);
		expect(isRunStart({ ...start, stages: [{ kind: 'wrecks', count: 1.5 }] })).toBe(false);
	});

	it('seats the pilot in a car one hit in, or on its last hit (#1497)', () => {
		const driving = buildCityRules(
			cityRulesData(`${SEARCH}`, { seed: 5, lowPower: false, arrival: true }),
			code
		);
		const at = (hurt: 'one' | 'last') => {
			const start = {
				from: 'chase' as const,
				speed: 150,
				stages: [{ kind: 'drive' as const, dying: false, hurt }]
			};
			expect(isRunStart(start)).toBe(true);
			return startRun(driving, start).drive!;
		};
		const full = driving.drive!.tuning.classes[at('one').cls].health;
		expect(at('one')).toMatchObject({ health: full - 1, dead: false });
		expect(at('last')).toMatchObject({ health: 1, dead: false });
		expect(
			isRunStart({
				from: 'chase',
				speed: 0,
				stages: [{ kind: 'drive', dying: false, hurt: 'two' }]
			})
		).toBe(false);
	});
});

describe('the seat the pilot gets in on (#1333)', () => {
	const driving = buildCityRules(
		cityRulesData(`${SEARCH}`, { seed: 5, lowPower: false, arrival: true }),
		code
	);
	const kit = driving.drive!;
	// A car left with its driver's door open (#1044), on the street.
	const car = kit.cars.find((c) => c.doorOpen && kit.condition(c.id) === 'whole')!;
	const press = (gas: boolean): RunInput => {
		let pressed = false;
		return {
			...still,
			exit: () => {
				if (pressed) return false;
				pressed = true;
				return true;
			},
			foot: () => ({ ...onFoot.STAND_STILL, forward: gas ? 1 : 0 })
		};
	};
	/** Beside the car's side, `side` across its right (cos, -sin): -1 its left. */
	const beside = (side: number) => {
		const out = car.hw + 0.6;
		const start = {
			from: 'chase' as const,
			speed: 150,
			stages: [
				{
					kind: 'pilot' as const,
					at: {
						x: car.x + Math.cos(car.heading) * side * out,
						y: car.y,
						z: car.z - Math.sin(car.heading) * side * out
					},
					yaw: car.heading
				}
			]
		};
		let run = startRun(driving, start);
		// Settle the pilot onto the street before the press.
		for (let i = 0; i < 10; i++) run = stepRun(run, still, driving).run;
		return run;
	};
	const getIn = (side: number) => {
		const run = beside(side);
		const step = stepRun(run, press(false), driving);
		// Then the stick held forward for two seconds.
		let after = step.run;
		const gas = { ...still, foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) };
		for (let i = 0; i < 120; i++) after = stepRun(after, gas, driving).run;
		return { step, after };
	};

	it('has an open-doored car to try', () => {
		expect(car).toBeTruthy();
		expect(kit.code.DRIVER_SIDE).toBe(-1);
	});

	it("from the driver's side: the driver's seat, the key turned, and it drives", () => {
		const { step, after } = getIn(kit.code.DRIVER_SIDE);
		expect(step.drive?.in).toMatchObject({ runs: true, seat: 'driver' });
		expect(step.run.drive).toMatchObject({ id: car.id, seat: 'driver' });
		expect(kit.code.engineOn(step.run.drive!)).toBe(true);
		const moved = Math.hypot(after.drive!.x - car.x, after.drive!.z - car.z);
		expect(moved).toBeGreaterThan(5);
	});

	it("from the passenger's side: the passenger's seat, no ignition, and it never drives", () => {
		const { step, after } = getIn(-kit.code.DRIVER_SIDE);
		expect(step.drive?.in).toMatchObject({ seat: 'passenger' });
		expect(step.run.drive).toMatchObject({ id: car.id, seat: 'passenger' });
		expect(kit.code.engineOn(step.run.drive!)).toBe(false);
		// No key turned: the door's slam and nothing else, neither the ignition nor its failing.
		const heard = driveCues(step.drive!, 0).cues.map((c) => c.clip);
		expect(heard).toEqual(['car_door_slam']);
		// The stick held: the car stays where it was parked, and never revs.
		expect(Math.hypot(after.drive!.x - car.x, after.drive!.z - car.z)).toBeLessThan(0.05);
	});

	it('shuts the open door behind them, on either side, and it stays shut once left', () => {
		for (const side of [-1, 1]) {
			const { step } = getIn(side);
			expect(step.drive?.in?.shut).toBe(true);
			expect(step.run.drive?.doorOpen).toBe(false);
			// Out again: parked with its door shut.
			const out = stepRun(step.run, press(false), driving);
			expect(out.drive?.out).toBe(true);
			expect(out.run.cars?.find((c) => c.id === car.id)?.doorOpen).toBe(false);
		}
		// A car whose door was already shut says nothing of shutting it.
		const closed = kit.cars.find((c) => !c.doorOpen && kit.condition(c.id) === 'whole')!;
		expect(kit.code.boardCar({ car: closed, runs: true }, []).doorOpen).toBe(false);
	});
});

describe('?shotholes= (#1398): raid holes already blasted, for a shot of the space behind them', () => {
	it('reads 1 to SHOT_HOLES_MAX, else none', () => {
		expect(shotHoles('?shotholes=2')).toBe(2);
		expect(shotHoles('?shotholes=40')).toBe(SHOT_HOLES_MAX);
		expect(shotHoles('?shotholes=x')).toBe(0);
		expect(shotHoles('')).toBe(0);
	});

	it('blasts the holes the run’s raids would, no foe with them, the same each time', () => {
		const start = {
			from: 'chase' as const,
			speed: 150,
			stages: [{ kind: 'holes' as const, count: 2 }]
		};
		expect(isRunStart(start)).toBe(true);
		const a = startRun(fresh(), start);
		const b = startRun(fresh(), start);
		expect(a.raid?.holes).toHaveLength(2);
		expect(a.raid?.scene ?? null).toBeNull();
		expect(a.raid?.holes).toEqual(b.raid?.holes);
	});
});

describe('?shothull= (#1823)', () => {
	it('reads a count, and stages that many hull hits, never the last', () => {
		expect(shotHull('?shothull=2')).toBe(2);
		expect(shotHull('?shothull=x')).toBe(0);
		expect(shotHull('')).toBe(0);
		const deadly: RunRules = { ...rules, death: DEATH };
		const run = (hits: number) =>
			startRun(deadly, { from: 'chase', speed: 0, stages: [{ kind: 'hull', hits }] });
		expect(run(1).death.hits).toBe(1);
		expect(run(99).death.hits).toBe(DEATH.hullHits - 1);
		expect(run(99).death.mia).toBeNull();
		expect(isRunStart({ from: 'chase', speed: 0, stages: [{ kind: 'hull', hits: 2 }] })).toBe(true);
	});
});

describe('?shotstore= levels (#1981)', () => {
	it('puts bought capacity on the wallet alone: the bar reads it, the machine keeps its base', () => {
		const start = {
			from: 'chase' as const,
			speed: 150,
			stages: [{ kind: 'store' as const, left: 30, dolls: 12, levels: [0, 2, 0, 0] }]
		};
		expect(isRunStart(start)).toBe(true);
		const r = fresh();
		const run = startRun(r, start);
		expect(run.wallet?.levels.capacity).toBe(2);
		expect(run.meters!.gun.max).toBe(METERS.gun.base);
		expect(gunBar(run.meters!, podTicks(run.wallet, r.economy))).toEqual({
			level: METERS.gun.base + 6,
			max: METERS.gun.base + 6
		});
	});
});

describe('?shotkills= (#1589)', () => {
	it('reads a count, and stages that many grunts down on the waves, for the score', () => {
		expect(shotKills('?shotkills=12')).toBe(12);
		expect(shotKills('?shotkills=x')).toBe(0);
		expect(shotKills('')).toBe(0);
		expect(shotKills('?shotkills=100000')).toBe(SHOT_KILLS_MAX);
		const start = {
			from: 'chase' as const,
			speed: 150,
			stages: [{ kind: 'tally' as const, kills: 12 }]
		};
		expect(isRunStart(start)).toBe(true);
		const run = startRun(fresh(), start);
		expect(run.waves).toMatchObject({ kills: 12, worth: 12 * TIERS.grunt });
	});
});

describe('?shotcarside= (#2356)', () => {
	it('stands a Battloid across the nearest car, so the Use lifts it', () => {
		expect(shotCarSide('?shotcarside=9')).toBe(9);
		expect(shotCarSide('?shotcarside=x')).toBe(0);
		expect(shotCarSide('')).toBe(0);
		const search = '?cityseed=5&death=off&at=backtohull&grapple=on';
		const r = buildCityRules(
			cityRulesData(search, { seed: 5, lowPower: false, arrival: true }),
			code
		);
		const start = {
			from: 'title' as const,
			speed: 0,
			stages: [{ kind: 'carside' as const, ahead: 9 }]
		};
		expect(isRunStart(start)).toBe(true);
		const run = startRun(r, start);
		expect(run.mode?.form).toBe('battloid');
		expect(liftNow(run, r)).not.toBeNull();
		expect(useOffer(run, r)).toBe('lift');
	});
});

describe('?shotgrab= (#2395): one pod in front of the craft, for the grapple’s shots', () => {
	/** The direct-city page the grapple's shots open: no arrival, so no roam brain. */
	const direct = buildCityRules(
		cityRulesData('?cityseed=5&death=off&at=backtohull&grapple=on', {
			seed: 5,
			lowPower: false,
			arrival: false
		}),
		code
	);
	const ahead = (run: Run, n: number) => {
		const foes = allFoes(run).filter((f) => f !== null);
		const c = run.craft.position;
		const h = headingOf(run.craft);
		return foes.map((f) => (f.position.x - c.x) * Math.sin(h) + (f.position.z - c.z) * Math.cos(h))[
			n
		];
	};

	it('reads 1 to 40 m, else none', () => {
		expect(shotGrab('')).toBeNull();
		expect(shotGrab('?shotgrab=12')).toBe(12);
		expect(shotGrab('?shotgrab=0')).toBeNull();
		expect(shotGrab('?shotgrab=90')).toBeNull();
	});

	it('the wire takes the stage, and only a number for `ahead`', () => {
		const start = {
			from: 'title' as const,
			speed: 0,
			stages: [{ kind: 'foes' as const, count: 1, ahead: 12 }]
		};
		expect(isRunStart(start)).toBe(true);
		expect(isRunStart({ ...start, stages: [{ kind: 'foes', count: 1, ahead: 'x' }] })).toBe(false);
		expect(isRunStart({ ...start, stages: [{ kind: 'foes', count: 1, ahead: 900 }] })).toBe(false);
	});

	it('stands one grunt 12 m ahead of a Battloid in the direct city, where no roam brain is', () => {
		expect(direct.roam).toBeNull();
		const run = startRun(direct, {
			from: 'title',
			speed: 0,
			stages: [{ kind: 'foes', count: 1, ahead: 12 }]
		});
		const foes = allFoes(run).filter((f) => f !== null);
		expect(foes).toHaveLength(1);
		expect(ahead(run, 0)).toBeCloseTo(12, 3);
		expect(foes[0]!.health.max).toBe(TIERS.grunt);
		expect(run.lead).toBe(foes[0]);
	});

	it('stands one grunt ahead of the craft on the arrival’s chase pose too', () => {
		const run = placeFoes(startRun(rules, { from: 'chase', speed: 150, stages: [] }), rules, 1, 12);
		expect(allFoes(run).filter((f) => f !== null)).toHaveLength(1);
		expect(ahead(run, 0)).toBeCloseTo(12, 3);
	});
});
