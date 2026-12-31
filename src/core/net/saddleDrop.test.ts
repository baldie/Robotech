// Jump into the saddle (#4263, Experimental): a fall from a storey up that ends on the
// parked Cyclone ends in its saddle, with nothing pressed and nothing offered.
import { describe, expect, it } from 'vitest';
import { createInteriors } from '../city/interior';
import { box } from '../collision/proxy';
import { DRIVE, parkCar, pickSaddleDrop, SADDLE_DROP, type MovedCar } from '../drive';
import { rulesOf, STILL } from '../earth/armourSkid.checks';
import { homeWindows } from '../earth/homeInterior';
import { homesOf } from '../earth/homes.checks';
import { townOf } from '../earth/scout.checks';
import { EXPERIMENTS } from '../experiments';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { hands, use } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { driveOffer, stepRun, type Run, type RunRules, type RunStep } from '../run';
import { startRun } from './start';

const SEED = 5;
const ON = rulesOf(SEED, '&saddlejump=on');
const OFF = rulesOf(SEED);
/** Open flat ground past the town's end, the Cyclone's nose to +z. */
const AT = { x: 270, z: 0 };

const begin = (rules: RunRules): Run => ({
	...startRun(rules, { from: 'deck', speed: 0, stages: [] }),
	scouts: [],
	tank: { level: 10, max: 10 }
});
const bikeIn = (run: Run) => run.cars![0]!;
const parked = (run: Run, more: Partial<MovedCar>): Run => ({
	...run,
	cars: [{ ...bikeIn(run), x: AT.x, y: 0, z: AT.z, heading: 0, ...more }]
});

interface Fall {
	/** To its right and ahead of its middle (m), and up from the ground. */
	right?: number;
	ahead?: number;
	up?: number;
	bike?: Partial<MovedCar>;
	pilot?: Partial<onFoot.Pilot>;
}
/** Let go of in the air by the parked Cyclone. */
function above(
	rules: RunRules,
	{ right = 0, ahead = 0, up = 4, bike = {}, pilot = {} }: Fall
): Run {
	const at = { x: AT.x + right, y: up, z: AT.z + ahead };
	const run = placePilot(parked(begin(rules), bike), rules, at, 1);
	const foot = { ...run.foot!, grounded: false, fallFrom: up, ...pilot };
	return { ...run, foot, footBefore: foot };
}
/** Hands off till they are down, one way or the other, and `more` ticks. */
function lands(run: Run, rules: RunRules, more = 0): RunStep[] {
	const out: RunStep[] = [];
	for (let t = 0, left = more; t < 200 && left >= 0; t++) {
		out.push(stepRun(run, STILL, rules));
		run = out.at(-1)!.run;
		if (run.drive || run.foot!.grounded) left--;
	}
	return out;
}
const rides = (rules: RunRules, fall: Fall = {}) =>
	!!lands(above(rules, fall), rules).at(-1)!.run.drive;

describe('jumping into the saddle (#4263)', () => {
	it('is an Experimental switch, off by default, on Earth only', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'saddlejump');
		expect(entry).toMatchObject({ label: 'Jump into the saddle', issue: 4263, kind: 'switch' });
		expect(entry!.options.map((o) => o.value)).toEqual([null, 'on']);
		const words = ['', '?saddlejump=off', '?saddlejump=on'];
		expect(words.map(pickSaddleDrop)).toEqual([false, false, true]);
		expect(DRIVE).not.toHaveProperty('saddleDrop');
		expect(OFF.drive!.tuning).not.toHaveProperty('saddleDrop');
		expect(ON.drive!.tuning).toEqual({ ...OFF.drive!.tuning, saddleDrop: SADDLE_DROP });
	});

	it('ends a fall onto it in the saddle, engine running, nothing pressed and nothing offered', () => {
		const seen = lands(above(ON, {}), ON);
		const end = seen.at(-1)!;
		expect(end.run.drive).toMatchObject({ cls: 'cyclone', seat: 'driver', dead: false });
		expect(end.drive!.in).toMatchObject({ runs: true, seat: 'driver', bike: true });
		expect(end.drive!.in!.fell).toBeGreaterThan(8);
		expect(end.drive!.step!.landed).toBe(end.drive!.in!.fell);
		for (const s of seen.slice(0, -1)) expect(driveOffer(s.run, ON)).toBeNull();
		// Sat on it as anybody who got on it, with nothing left of the fall.
		expect(end.run.foot!.position).toEqual({ x: AT.x, y: 0, z: AT.z });
		expect(end.run.foot).not.toHaveProperty('fallFrom');
		expect(end.run.foot).not.toHaveProperty('reaction');
		expect(end.run.cars).toEqual([]);
		expect(JSON.parse(JSON.stringify(end.run.drive))).toEqual(end.run.drive);
		// ...and it stays theirs, and goes.
		const gas = hands({ foot: () => ({ ...onFoot.STAND_STILL, gas: true }) });
		let run = end.run;
		for (let t = 0; t < 60; t++) run = stepRun(run, gas, ON).run;
		expect(run.drive!.z).toBeGreaterThan(2);
		// Switched off, they stand on it, as ever.
		const off = lands(above(OFF, {}), OFF).at(-1)!.run;
		expect(off.drive ?? null).toBeNull();
		expect(off.foot!.grounded).toBe(true);
	});

	it('takes them on its edge, and lets them down on their feet beside it', () => {
		const [w, l] = [0.25, 1.2];
		for (const s of [-1, 1]) {
			expect(rides(ON, { right: s * (w + 0.25) }), `${s} side`).toBe(true);
			expect(rides(ON, { ahead: s * (l + 0.25) }), `${s} end`).toBe(true);
			for (const fall of [{ right: s * (w + 0.45) }, { ahead: s * (l + 0.45) }]) {
				const { run } = lands(above(ON, fall), ON, 2).at(-1)!;
				expect(run.drive ?? null).toBeNull();
				expect(run.foot!.position.y).toBeCloseTo(0, 1);
				// Getting on from there keeps its button.
				expect(driveOffer(run, ON)).toBe('in');
			}
		}
	});

	it('takes a storey: never a hop over it, or a step off something low', () => {
		expect(rides(ON, { up: 3.6 })).toBe(true);
		expect(rides(ON, { up: 3 })).toBe(false);
		let run = placePilot(parked(begin(ON), {}), ON, { x: AT.x - 1.2, y: 0, z: 0 }, Math.PI / 2);
		let high = 0;
		for (let t = 0; t < 60; t++) {
			const foot = () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, jump: t === 0 });
			run = stepRun(run, hands({ foot }), ON).run;
			high = Math.max(high, run.foot!.position.y);
			expect(run.drive ?? null).toBeNull();
		}
		expect(high).toBeGreaterThan(1);
	});

	it('lets them on with nothing in its tank, and it goes nowhere', () => {
		const dry = { ...above(ON, {}), tank: { level: 0, max: 10 } };
		const end = lands(dry, ON).at(-1)!;
		expect(end.drive?.in).toMatchObject({ bike: true, dry: true });
		expect(end.run.drive!.dry).toBe('boarded');
	});

	it('never takes them through what is over the saddle', () => {
		const roofed = (y: number): RunRules => {
			// Over the seat, and short of where they come down past its front wheel.
			const roof = box({ x: AT.x, y, z: AT.z - 0.4 }, { x: 1, y: 0.03, z: 1.5 });
			const { near } = ON.foot!.world;
			const world = {
				...ON.foot!.world,
				near: (...a: Parameters<typeof near>) => [...near(...a), roof]
			};
			return { ...ON, foot: { ...ON.foot!, world } };
		};
		const fall = { ahead: 1.45, up: 4 };
		expect(rides(ON, fall)).toBe(true);
		expect(rides(roofed(1.95), fall)).toBe(false);
	});

	it('takes nobody onto a wreck, one lying on its side, one moving, or another rider’s', () => {
		expect(rides(ON)).toBe(true);
		const bikes: Partial<MovedCar>[] = [
			{ health: 0, dead: true, blown: true },
			{ tilt: { pitch: 0, roll: 1.4, lift: 0 } },
			{ vx: 0, vz: 9, loose: 'running' },
			{ drivenBy: 'ben' }
		];
		for (const bike of bikes) expect(rides(ON, { bike }), JSON.stringify(bike)).toBe(false);
	});

	it('takes nobody thrown, and saves nobody from a deadly fall', () => {
		expect(rides(ON, { up: 11 })).toBe(true);
		expect(rides(ON, { pilot: { tossed: { how: 'thrown', ms: 0 } } })).toBe(false);
		expect(rides(ON, { pilot: { tumble: {} } })).toBe(false);
		const end = lands(above(ON, { up: 14 }), ON).at(-1)!;
		expect(end.run.drive ?? null).toBeNull();
		expect(end.run.death.mia).not.toBeNull();
	});

	it('goes the very same in a shared world', () => {
		let alone = above(ON, { right: 0.3 });
		let world = joinWorld(createWorld(alone, SOLO), 'ben', begin(ON));
		for (let t = 0; t < 60; t++) {
			alone = stepRun(alone, STILL, ON).run;
			world = stepWorld(world, { [SOLO]: STILL, ben: STILL }, ON).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
			const plain = (r: Run) =>
				JSON.parse(JSON.stringify([r.drive ?? null, r.foot!.position])) as unknown;
			expect(plain(seatOf(world, SOLO)), `tick ${t}`).toEqual(plain(alone));
		}
		expect(alone.drive?.cls).toBe('cyclone');
	});

	it('works out of a real upstairs window, and not with the bike parked further along', () => {
		const { sim } = townOf(SEED);
		const homes = homesOf(sim.layout.buildings);
		const insides = createInteriors(sim.layout, homes.length);
		/** Out of `p` at a run, the bike at `spot`: how it ended, and where they passed its height. */
		const out = (p: ReturnType<typeof homeWindows>[number], floor: number, spot: MovedCar) => {
			const mid = [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2] as const;
			const at = { x: mid[0] - p.out[0] * 2, y: floor, z: mid[1] - p.out[1] * 2 };
			let run = placePilot(begin(ON), ON, at, Math.atan2(p.out[0], p.out[1]));
			run = { ...run, cars: [spot] };
			let passed: { x: number; z: number } | null = null;
			for (let t = 0; t < 150; t++) {
				const foot = () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: t < 20, jump: t === 5 });
				run = stepRun(run, hands({ foot }), ON).run;
				if (run.drive) return { run, passed };
				const { position, grounded } = run.foot!;
				if (!passed && !grounded && position.y < 1.2) passed = position;
				if (passed && grounded) break;
			}
			return { run, passed };
		};
		const far = { ...bikeIn(begin(ON)), x: AT.x, y: 0, z: AT.z };
		let tried = 0;
		// One window of each home will do.
		for (const h of homes)
			for (const p of homeWindows(h.b, h.id)) {
				const floor = insides
					.interiorFor(h.building)
					.floors.filter((f) => f.y < p.y0)
					.at(-1)!;
				if (!floor.level) continue;
				const { passed } = out(p, floor.y, far);
				if (!passed) continue;
				tried++;
				const heading = Math.atan2(p.out[0], p.out[1]);
				const under = { ...far, x: passed.x, z: passed.z, heading };
				expect(out(p, floor.y, under).run.drive?.cls, `${h.id}, under it`).toBe('cyclone');
				const aside = { ...under, x: passed.x + p.out[1] * 1.2, z: passed.z - p.out[0] * 1.2 };
				const down = out(p, floor.y, aside).run;
				expect(down.drive ?? null, `${h.id}, beside it`).toBeNull();
				expect(down.foot!.grounded).toBe(true);
				break;
			}
		expect(tried).toBeGreaterThan(1);
	});

	it('puts a pod they carry down beside the bike, never on it', () => {
		const run = above(ON, {});
		const carries = { ...run, cells: { ...run.cells!, pod: 5 } };
		const end = lands(carries, ON).at(-1)!;
		expect(end.run.drive?.cls).toBe('cyclone');
		expect(end.hand?.dropped).toBe('cell');
		const pod = end.run.hand!.dropped.at(-1)!;
		expect(pod.item.kind).toBe('cell');
		expect(pod.at.y).toBeCloseTo(0, 1);
	});

	it('gets off it with the button, as ever', () => {
		const on = lands(above(ON, {}), ON).at(-1)!.run;
		expect(on.drive?.cls).toBe('cyclone');
		expect(driveOffer(on, ON)).toBe('out');
		const off = stepRun(on, use, ON).run;
		expect(off.drive ?? null).toBeNull();
		expect(bikeIn(off)).toEqual(parkCar(on.drive!, on.clock));
	});
});
