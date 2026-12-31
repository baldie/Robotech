// Dust, smoke, flocks and losses as evidence (#4056): what each producer says of one step,
// and what it does not. Played through the whole town in tools/invid/swarm/colony.scenes.test.ts.
import { describe, expect, it } from 'vitest';
import type { Armour, Drive, MovedCar } from '../../drive';
import { DUST_TRAILS, dustSpec } from '../../smoke/dustTrails';
import type { Run, RunRules, RunStep } from '../../run';
import { begin, rulesFor } from '../flowers.checks';
import { RINGS } from '../land';
import { scoutAt, type Scout } from '../scout';
import { aftermath, SMOKE } from './aftermath';
import { LIMITS, type ColonyRun, type Fact } from './evidence';
import { NO_COLONY, sealTick } from './ledger';
import { flocksUp, LIFE, losses } from './life';
import type { Producer } from './producers';
import { cycloneDust, DUST } from './trails';

const rules: RunRules = rulesFor();
const start: Run = { ...begin(rules), scouts: [] };
const SAND = RINGS.spine + RINGS.sand[1] + 20;
const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;

/** What `producer` says of a step from `was` to `now`, with `more` told of it. */
function said(
	producer: Producer,
	now: Partial<Run>,
	more: Partial<RunStep> = {},
	was: Partial<Run> = {}
): readonly Fact[] {
	const before = { ...start, ...was };
	const step: RunStep = { run: { ...start, ...now }, contact: null, hit: null, ...more };
	return producer({ was: before, step, rules, tick: (before.colony?.tick ?? 0) + 1 });
}
const ridden = (over: Partial<Drive> = {}): Partial<Run> => ({
	drive: {
		...{ id: bike.id, cls: 'cyclone', dead: false, health: 3, seat: 'driver' },
		...{ x: SAND, y: 0, z: 0, heading: 0, vx: 0, vz: 40, vy: 0 },
		...over
	} as Drive
});
const loose = (over: Partial<MovedCar> = {}): Partial<Run> => ({
	drive: null,
	cars: [
		{
			...{ id: bike.id, x: SAND, y: 0, z: 0, heading: 0, health: 3, dead: false },
			...{ vx: 0, vz: 40, loose: 'running' as const },
			...over
		}
	]
});
/** The ledger with `v` m/s ridden along the sand for `ticks`, `now` making the run of each. */
function along(v: number, ticks: number, now = ridden, colony: ColonyRun = NO_COLONY) {
	for (let t = 0; t < ticks; t++) {
		const at = { z: (v * t) / 60, vz: v };
		colony = sealTick(colony, said(cycloneDust, now(at), {}, { colony }));
	}
	return colony;
}

describe('the dust a Cyclone leaves (#4056)', () => {
	it('is where the back wheel is, on dry ground alone, and no more than a picture of it would show', () => {
		const [dust, ...more] = said(cycloneDust, ridden());
		expect(more).toEqual([]);
		expect(dust).toMatchObject({ source: 'trail', life: DUST.life });
		expect(Object.keys(dust!.channels)).toEqual(['sight']);
		expect(dust!.at.z).toBeLessThan(0);
		// As long in the air as the picture has it.
		expect(DUST.life).toBe(dustSpec('cyclone', 1).life[1] * 60);
	});

	it('is none stopped, at a walk, in the air, dead, folded into armour, on the green, on a street or in a car', () => {
		const none: Partial<Drive>[] = [
			{ vz: 0 },
			{ vz: DUST_TRAILS.speed.cyclone[0] },
			{ air: true },
			{ dead: true },
			{ y: 3 },
			{ armour: { k: 1, up: true } as unknown as Armour },
			{ x: 60, z: 60 },
			{ x: 0, z: 0 },
			{ cls: 'car' }
		];
		for (const over of none)
			expect(said(cycloneDust, ridden(over)), JSON.stringify(over)).toEqual([]);
	});

	it('is stronger the faster it goes, wider when it slides, and raised by the boots of one that skids', () => {
		const strength = (over: Partial<Drive>) =>
			said(cycloneDust, ridden(over))[0]!.channels.sight!.strength;
		expect(strength({ vz: 40 })).toBeGreaterThan(strength({ vz: 15 }));
		const slide = { side: 1, left: 1 } as const;
		const [wide] = said(cycloneDust, ridden({ vz: 15, slide }));
		expect(wide!.channels.sight!.strength).toBeGreaterThan(strength({ vz: 15 }));
		expect(wide!.radius).toBeGreaterThan(said(cycloneDust, ridden({ vz: 15 }))[0]!.radius!);
		// Its wheel gripping again, it is a ride like any.
		expect(said(cycloneDust, ridden({ vz: 15, slide: { ...slide, grips: true } }))).toEqual(
			said(cycloneDust, ridden({ vz: 15 }))
		);
		const armour = { k: 1, up: true, skid: {} } as unknown as Armour;
		expect(said(cycloneDust, ridden({ armour }))[0]!.at).toMatchObject({ x: SAND, z: 0 });
	});

	it('is there of one rolling on with nobody on it, its engine off or running, until it stops', () => {
		expect(said(cycloneDust, loose())).toHaveLength(1);
		expect(said(cycloneDust, loose({ loose: 'off' }))).toHaveLength(1);
		expect(said(cycloneDust, loose({ vy: -1 }))).toEqual([]);
		expect(said(cycloneDust, loose({ dead: true }))).toEqual([]);
		// Stopped, whoever left it.
		const parked = { id: bike.id, x: SAND, y: 0, z: 0, heading: 0, health: 3, dead: false };
		expect(said(cycloneDust, { drive: null, cars: [parked] })).toEqual([]);
		// Shoved is not rolling loose.
		expect(said(cycloneDust, { drive: null, cars: [{ ...parked, vz: 40 }] })).toEqual([]);
	});

	it('is patches that stay where they were, few enough however fast and long it rides, and gone in time', () => {
		for (const v of [12, 30, 50, 60]) {
			const run = along(v, 900);
			expect(run.patches.length, `${v} m/s`).toBeLessThanOrEqual(DUST.most);
			expect(run.dropped).toEqual({});
		}
		expect(DUST.most).toBeLessThan(LIMITS.patches);
		const run = along(50, 300);
		expect(run.patches.length).toBeGreaterThan(5);
		const spots = run.patches.map((p) => p.cue.at.z);
		spots.slice(1).forEach((z, k) => expect(z - spots[k]!).toBeGreaterThanOrEqual(DUST.apart - 1));
		// Nothing more raised: they stand where they stood, and go, the first first.
		let after = run;
		for (let t = 0; t < DUST.life; t++) {
			after = sealTick(after, []);
			for (const p of after.patches) expect(spots).toContain(p.cue.at.z);
		}
		expect(sealTick(after, []).patches).toEqual([]);
	});

	it('is no more than that of two at once either', () => {
		let colony = NO_COLONY;
		for (let t = 0; t < 600; t++) {
			const z = t * 0.8;
			const { cars } = loose({ id: bike.id, x: SAND + 60, z, vz: 48 });
			const { drive } = ridden({ id: -1, z, vz: 48 });
			colony = sealTick(colony, said(cycloneDust, { cars: cars!, drive: drive! }, {}, { colony }));
			expect(colony.patches.length).toBeLessThanOrEqual(DUST.most);
		}
		expect(colony.dropped).toEqual({});
	});

	it('is one episode round and round on one spot', () => {
		let colony = NO_COLONY;
		let fresh = 0;
		for (let t = 0; t < 600; t++) {
			const a = t / 20;
			const at = { x: SAND + 6 * Math.sin(a), z: 6 * Math.cos(a), vx: 20, vz: 0 };
			colony = sealTick(colony, said(cycloneDust, ridden(at), {}, { colony }));
			fresh += colony.sealed.length;
		}
		expect(fresh).toBe(1);
		expect(colony.patches).toHaveLength(1);
	});
});

describe('the smoke a blast leaves (#4056)', () => {
	const at = { x: 10, y: 1, z: 20 };
	it('hangs where it went off, longest over a house, each blast its own', () => {
		const more = {
			mines: { blew: [at, { ...at, x: 30 }] },
			carBlasts: [{ id: 7, at }],
			street: { blasts: [{ id: 8, at }] },
			armour: { bursts: [{ at, onTarget: false }] },
			ruins: { events: [{ kind: 'fall', building: 2 }] }
		} as unknown as Partial<RunStep>;
		const facts = said(aftermath, {}, more);
		expect(facts.map((f) => f.key.split(':')[0])).toEqual([
			...['mine', 'mine', 'car', 'car', 'burst', 'house']
		]);
		expect(new Set(facts.map((f) => f.key)).size).toBe(facts.length);
		expect(facts.every((f) => f.source === 'trail' && !f.danger)).toBe(true);
		// The bang itself is not told here: that is #4057's, under the same key.
		expect(facts.every((f) => Object.keys(f.channels).join() === 'sight')).toBe(true);
		const [mine, , car, , , house] = facts;
		expect([mine!.life, car!.life, house!.life]).toEqual([
			...[SMOKE.burst.life, SMOKE.car.life, SMOKE.house.life]
		]);
		expect(house!.life).toBeGreaterThan(car!.life!);
		// Over the roof it had, where no wall of its own hides it.
		const { parts } = rules.scouts!.world.layout.buildings[2]!;
		expect(house!.at.y).toBeGreaterThan(Math.max(...parts.map((p) => p.y1)));
	});

	it('is one occurrence with the bang once that is told, by its key', () => {
		const facts = said(aftermath, {}, { mines: { blew: [at] } });
		const bang: Fact = {
			...{ source: 'blast', key: facts[0]!.key, at, danger: true },
			channels: { sound: { strength: 1, reach: 150 } }
		};
		const { sealed, patches } = sealTick(NO_COLONY, [...facts, bang]);
		expect(sealed).toHaveLength(1);
		expect(Object.keys(sealed[0]!.cue.channels)).toEqual(['sight', 'sound']);
		expect(patches).toHaveLength(1);
	});

	it('is none of a mine set, a house only hurt, or a shot', () => {
		const more = {
			mines: { planted: true, armed: [at] },
			ruins: { events: [{ kind: 'rumble', building: 2 }] },
			blaster: { shot: { from: at, to: at, travelMs: 1, lands: 'world' } }
		} as unknown as Partial<RunStep>;
		expect(said(aftermath, {}, more)).toEqual([]);
	});
});

describe('a flock going up (#4056)', () => {
	const kit = rules.birds!;
	const perch = kit.at[0]!;
	const clock = 100_000;
	const down = { clock, birds: [{ at: 0 }] };
	const gone = { clock, birds: [{ at: 5, from: 0, upAt: clock }] };
	const bang = { mines: { blew: [{ x: perch.x + 20, y: 0, z: perch.z }] } };
	const world = rules.scouts!.world;
	const under: Scout = {
		...scoutAt(world, { x: 0, z: 0 }, 0),
		position: { x: perch.x, y: 0, z: perch.z }
	};

	it('is seen over the perch it left, once, and says nothing of what sent it up', () => {
		const [up, ...more] = said(flocksUp, gone, bang, down);
		expect(more).toEqual([]);
		expect(up).toEqual({
			...{ source: 'life', key: 'flock:0' },
			...{ at: { x: perch.x, y: perch.y + LIFE.flock.up, z: perch.z }, radius: LIFE.flock.radius },
			...{ channels: { sight: LIFE.flock.sight }, life: LIFE.flock.life }
		});
		// The next step it is up still, and another bang is nothing to it.
		expect(said(flocksUp, gone, bang, gone)).toEqual([]);
	});

	it('is nothing new until it has sat undisturbed for a while', () => {
		const at = (ago: number) => ({ clock, birds: [{ at: 0, from: 3, upAt: clock - ago }] });
		expect(said(flocksUp, gone, bang, at(LIFE.flock.quietMs - 1))).toEqual([]);
		expect(said(flocksUp, gone, bang, at(LIFE.flock.quietMs))).toHaveLength(1);
	});

	it('is not told of when only an Invid coming near sent it up: they see each other move already', () => {
		const scouts = [under];
		expect(said(flocksUp, { ...gone, scouts }, {}, { ...down, scouts })).toEqual([]);
		// Something else as well: told.
		expect(said(flocksUp, { ...gone, scouts }, bang, { ...down, scouts })).toHaveLength(1);
		// A blast is one whoever set it off, and a car blows once.
		const at = { x: perch.x + 20, y: 0, z: perch.z };
		const car = { carBlasts: [{ id: 7, at, who: 'enforcer' as const }] };
		expect(said(flocksUp, { ...gone, scouts }, car, { ...down, scouts })).toHaveLength(1);
	});
});

describe('one of theirs going down (#4056)', () => {
	const world = rules.scouts!.world;
	const up = scoutAt(world, { x: 0, z: 0 }, 0, 4);
	const dead: Scout = { ...up, health: { ...up.health, left: 0 }, fell: true };

	it('is seen where it fell, as it falls, and never again', () => {
		const [fall, ...more] = said(losses, { scouts: [dead] }, {}, { scouts: [up] });
		expect(more).toEqual([]);
		expect(fall).toMatchObject({ source: 'life', key: 'fell:4', life: LIFE.loss.life });
		expect(Object.keys(fall!.channels)).toEqual(['sight']);
		expect(fall!.at.y).toBeGreaterThan(up.position.y);
		expect(said(losses, { scouts: [dead] }, {}, { scouts: [dead] })).toEqual([]);
	});

	it('is nothing of one hurt, gone from the list, just come, or under the ground', () => {
		const hurt: Scout = { ...up, health: { ...up.health, left: 1 } };
		expect(said(losses, { scouts: [hurt] }, {}, { scouts: [up] })).toEqual([]);
		expect(said(losses, { scouts: [] }, {}, { scouts: [up] })).toEqual([]);
		expect(said(losses, { scouts: [dead] }, {}, { scouts: [] })).toEqual([]);
		const deep = { kind: 'shockTrooper', trooper: { sunk: 99 } } as unknown as Partial<Scout>;
		expect(
			said(losses, { scouts: [{ ...dead, ...deep }] }, {}, { scouts: [{ ...up, ...deep }] })
		).toEqual([]);
	});
});
