/**
 * The street's breakables in the run (#2425; multiplayer spec section 10,
 * phase 4a item 3): what hits a car, a pole, a tree or a crate is read off the
 * step, on the tick, and what it did is the run's own plain record.
 */
import { describe, expect, it } from 'vitest';
import type { BodyEvent } from '../body/events';
import { propsOnHatch, type HatchSite } from '../beacon/hatch';
import type { Drive, MovedCar } from '../drive';
import { CAR_FUSE } from '../drive/fuse';
import { rulesOf, SCRIPTS } from '../golden.checks';
import { FOE_LOOKS } from '../foes/pods';
import type { Hurled } from '../guardian/carry';
import type { Shot } from '../gun/gun';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { startRun } from '../net/start';
import { throughJson, jsonUnsafe } from '../net/json.checks';
import type { Run, RunRules, RunStep } from '../run';
import { breakKindOf } from './breakables';
import { isTransformerPole } from './blackout';
import { CAR_BLAST } from './carBlast';
import type { Placement } from './dressing';
import { itemSize } from './kits';
import { StreetSim, type Street } from './street';

const brawl = SCRIPTS.find((s) => s.name === 'city brawl')!;
const rules = rulesOf(brawl);
/** The rules' street: where every prop stands, by id. */
const sim = rules.street as StreetSim;
const props = sim.placements;
const start: Run = startRun(rules, { from: 'chase', speed: 150, stages: [] });

const idOf = (p: Placement) => props.indexOf(p);
const cars = props.filter((p) => breakKindOf(p.item) === 'car' && p.y === 0 && !p.tip);
/** A car with no other prop within `m`, so a hit on it is a hit on it alone. */
const alone = (kind: string, m = 6, skip: readonly Placement[] = []): Placement =>
	props.find(
		(p) =>
			breakKindOf(p.item) === kind &&
			!p.tip &&
			!p.still &&
			!skip.includes(p) &&
			p.y < 0.5 &&
			!props.some((q) => q !== p && breakKindOf(q.item) && Math.hypot(q.x - p.x, q.z - p.z) < m)
	)!;

/** The run with its craft at `at`, high over the street unless a test says. */
const placed = (run: Run, at: Vec3, speed = run.craft.speed): Run => ({
	...run,
	craft: { ...run.craft, position: at, speed }
});
const HIGH = { x: 0, y: 150, z: 0 };
const flying = placed(start, HIGH);

/** One step of the street: `said` as the rest of the step would, the clock on. */
function stepped(
	was: Run,
	said: Partial<RunStep> = {},
	run: Run = was,
	r: RunRules = rules
): RunStep {
	const now = { ...run, clock: was.clock + STEP_MS };
	return r.street!.step(was, { contact: null, hit: null, ...said, run: now }, r);
}

/** `ms` more of the clock with nothing said: every step's word, and the run after. */
function on(run: Run, ms: number): { run: Run; said: NonNullable<RunStep['street']>[] } {
	const said: NonNullable<RunStep['street']>[] = [];
	for (let t = 0; t < ms; t += STEP_MS) {
		const step = stepped(run);
		run = step.run;
		if (step.street) said.push(step.street);
	}
	return { run, said };
}

const down = (run: Run, p: Placement) => run.street?.breaks.down[idOf(p)];
const downs = (run: Run) => Object.keys(run.street?.breaks.down ?? {}).length;
const mid = (p: Placement): Vec3 => ({ x: p.x, y: p.y + 0.7, z: p.z });
/** A round through `p`, landing `travelMs` on. */
const round = (p: Placement, travelMs = 0): NonNullable<RunStep['gun']> => ({
	from: { x: p.x + 9, y: p.y + 9, z: p.z },
	shots: [{ to: { x: p.x - 0.7, y: p.y, z: p.z }, travelMs, lands: 'world' }],
	events: []
});

describe('the street breaks in the step (#2425)', () => {
	it('a fighter run through a parked car knocks it over and slows on the same step, no act sent', () => {
		const car = alone('car');
		const from = placed(start, { ...mid(car), y: 2, x: car.x - 12 }, 120);
		const to = placed(start, { ...mid(car), y: 2, x: car.x + 1 }, 120);
		const step = stepped(from, {}, to);
		expect(down(step.run, car)?.kind).toBe('car');
		expect(step.run.craft.speed).toBeLessThan(120);
		expect(step.street?.lost).toBeCloseTo(120 - step.run.craft.speed);
		expect(step.street?.broke).toEqual([{ id: idOf(car), kind: 'car' }]);
	});

	it('a round from the gun stops on a standing tree; enough of them and it falls burning', () => {
		const tree = alone('tree', 3);
		const h = itemSize(tree.item)[1] * tree.scale;
		const from = { x: tree.x - 20, y: tree.y + h / 2, z: tree.z };
		const past = { x: tree.x + 20, y: tree.y + h / 2, z: tree.z };
		const shot: Shot = { to: past, travelMs: 40, lands: 'world' };
		let run = flying;
		const first = stepped(run, { gun: { from, shots: [shot], events: [] } });
		expect(first.gun?.shots[0]).toMatchObject({ lands: 'world', tree: true });
		expect(first.gun!.shots[0]!.to.x).toBeLessThan(tree.x + 1);
		expect(first.run.street?.breaks.wounds[idOf(tree)]).toBe(1);
		run = first.run;
		for (let i = 0; i < 12; i++)
			run = stepped(run, { gun: { from, shots: [shot], events: [] } }).run;
		expect(down(run, tree)).toMatchObject({ kind: 'tree', burning: true });
		// The gun's line starts at the eye, metres behind the machine (gun/gun Aim): the round
		// itself leaves the muzzle, so a tree between the two stops nothing.
		const muzzle = { ...past, x: tree.x + 5 };
		const clear = stepped(flying, { gun: { from, muzzle, shots: [shot], events: [] } });
		expect(clear.run.street?.breaks.wounds[idOf(tree)]).toBeUndefined();
	});

	it('a car under the gun rings, dents, burns on its fuse and blows, and its box leaves the world', () => {
		const car = alone('car', 9);
		let run = flying;
		const said: NonNullable<RunStep['street']>[] = [];
		for (let i = 0; i < CAR_BLAST.hp * 8; i++) {
			const step = stepped(run, { gun: round(car) });
			run = step.run;
			if (step.street) said.push(step.street);
		}
		expect(said[0]?.rang).toEqual([idOf(car)]);
		expect(said[0]?.sparks).toHaveLength(1);
		expect(down(run, car)?.kind).toBe('car');
		// Beside the city's own, on fire since the run began (#2486).
		const lit = sim.start.damage.fuses.map((f) => f.key);
		expect(run.street?.damage.fuses.map((f) => f.key)).toEqual([...lit, idOf(car)]);
		expect(run.street?.breaks.gone[idOf(car)]).toBeUndefined();
		const after = on(run, CAR_FUSE.ms + 100);
		expect(after.said.flatMap((s) => s.blasts ?? []).map((b) => b.id)).toEqual([...lit, idOf(car)]);
		expect(after.run.street?.breaks.gone[idOf(car)]).toBe('blown');
		// The world every ray and contact reads is where the run is: gone with it, back without it.
		sim.stand(after.run.street, after.run.clock);
		expect(sim.breaks.goneBy(car)).toBe('blown');
		sim.stand(undefined, 0);
		expect(sim.breaks.goneBy(car)).toBeUndefined();
	});

	it('everything that hits the street hits it from the step: feet, fire, blasts, slams, a car', () => {
		const pole = alone('pole', 4);
		const at = { x: pole.x + 0.5, y: 1, z: pole.z };
		const land = {
			kind: 'land',
			at: { ...at, y: FOE_LOOKS.regult.stand ?? 0 },
			speed: 30,
			weight: 1,
			who: { foe: 1, model: 'regult' }
		} as unknown as BodyEvent;
		const causes: Record<string, [Partial<RunStep>, Run?]> = {
			slam: [
				{ contact: { point: at, impactSpeed: 60 } as unknown as NonNullable<RunStep['contact']> }
			],
			burner: [{}, { ...placed(start, at), boost: true }],
			missile: [
				{
					missiles: {
						launched: 0,
						salvo: false,
						load: 'swarm' as never,
						bursts: [{ at, onTarget: false } as never],
						events: []
					}
				}
			],
			'a driven car': [{ drive: { step: { smashed: [{ at, strength: 1 }] } as never } }],
			'a moved car’s blast': [{ carBlasts: [{ id: 0, at }] }],
			'a foe’s landing': [{ events: [land] }],
			'a foe’s round': [
				{
					intruderFire: {
						shots: [{ kind: 'pulse', from: HIGH, to: at, travelMs: 0, lands: 'world' } as never],
						blasts: []
					}
				}
			],
			'a foe’s shell': [{ intruderFire: { shots: [], blasts: [at] } }],
			'the Destroid’s round': [{ beacon: { landed: [at] } as never }],
			'the machine’s foot': [
				{ guardian: { footfall: true, landed: null } },
				{
					...placed(start, { ...at, y: 5 }),
					mode: { ...start.mode!, form: 'guardian', progress: 1 }
				}
			]
		};
		const missed = Object.entries(causes)
			.filter(([, [said, run = flying]]) => !down(stepped(run, said).run, pole))
			.map(([name]) => name);
		expect(missed).toEqual([]);
	});

	it('a foe’s pulse round that missed into open air (lands: none) does not knock down a pole at its endpoint (#3637)', () => {
		const pole = alone('pole', 4);
		const at = { x: pole.x + 0.5, y: 1, z: pole.z };
		const step = stepped(flying, {
			intruderFire: {
				shots: [{ kind: 'pulse', from: HIGH, to: at, travelMs: 0, lands: 'none' } as never],
				blasts: []
			}
		});
		expect(down(step.run, pole)).toBeUndefined();
	});

	it('a felled utility pole pops its transformer once and cuts its street’s power for the run', () => {
		const pole = props.find((p) => isTransformerPole(p.item))!;
		expect(pole).toBeTruthy();
		const hit = stepped(flying, { intruderFire: { shots: [], blasts: [mid(pole)] } });
		const after = on(hit.run, 1000);
		const pops = [hit.street, ...after.said].flatMap((s) => s?.pops ?? []);
		expect(pops.filter((id) => id === idOf(pole))).toHaveLength(1);
		expect(after.run.street?.trips.map((t) => t.pole)).toContain(idOf(pole));
	});

	it('everything on the strike’s hatch is taken off the street, silently, once', () => {
		const car = cars.find((c) => Math.abs(c.x) < 400)!;
		const site: HatchSite = { at: { x: car.x, y: 0, z: car.z }, yaw: 0 };
		const on = propsOnHatch(props, site);
		expect(on.length).toBeGreaterThan(0);
		const struck = {
			...flying,
			beacon: {
				...flying.beacon!,
				phase: 'planted',
				planted: { clock: 5, building: 0, at: HIGH },
				strike: { from: site.at, post: site.at, cut: { at: 900, yaw: 0, turn: 0 } }
			}
		} as unknown as Run;
		const step = stepped(struck);
		expect(on.map((p) => step.run.street?.breaks.gone[idOf(p)])).toEqual(on.map(() => 'cleared'));
		expect(step.street).toBeUndefined();
		// The same strike asks nothing more of the street.
		expect(stepped(step.run).run.street).toBe(step.run.street);
	});

	it('a car the player moved is off the street: the drive’s rules find it gone from its spot', () => {
		const kit = rules.drive!;
		const parked = kit.cars.find((c) => kit.condition(c.id) === 'whole')!;
		const moved = { ...flying, cars: [{ ...parked, health: 1, dead: false }] } as unknown as Run;
		const step = stepped(moved);
		sim.stand(step.run.street, step.run.clock);
		expect(kit.condition(parked.id)).toBe('gone');
		sim.stand(undefined, 0);
		expect(kit.condition(parked.id)).toBe('whole');
	});
});

describe('a car the player moved and left is run over as a parked one is (#2879)', () => {
	const kit = rules.drive!;
	/** A whole car standing alone: as the drive counts it, and its prop. */
	const prop = alone('car', 12);
	const parked = kit.cars.find((c) => c.x === prop.x && c.z === prop.z && c.y === prop.y)!;
	const HEALTH = kit.tuning.classes[parked.cls].health;
	/** Somewhere no prop stands within 12 m: where it was driven to and left. */
	const spot = (() => {
		for (let x = -300; x < 300; x += 7)
			for (let z = -300; z < 300; z += 7)
				if (!props.some((q) => Math.hypot(q.x - x, q.z - z) < 12)) return { x, z };
		throw new Error('no clear spot');
	})();
	const left = (over: Partial<MovedCar> = {}): MovedCar => ({
		id: parked.id,
		...spot,
		y: prop.y,
		heading: prop.yaw,
		health: HEALTH,
		dead: false,
		...over
	});
	const withCars = (run: Run, ...cars: MovedCar[]): Run => ({ ...run, cars });
	const carOf = (run: Run) => run.cars!.find((c) => c.id === parked.id)!;
	/** The fighter from 12 m short of `p` to a metre past its middle, `up` m over the road. */
	const pass = (p: { x: number; z: number }, up = 2): [Run, Run] => [
		placed(start, { x: p.x - 12, y: prop.y + up, z: p.z }, 120),
		placed(start, { x: p.x + 1, y: prop.y + up, z: p.z }, 120)
	];
	const over = (car: MovedCar, up?: number) => {
		const [from, to] = pass(car, up);
		return stepped(withCars(from, car), {}, withCars(to, car));
	};
	/** A foe coming down hard beside `p`. */
	const landing = (p: { x: number; z: number }) => ({
		kind: 'land',
		at: { x: p.x + 2, y: prop.y + (FOE_LOOKS.regult.stand ?? 0), z: p.z },
		speed: 30,
		weight: 1,
		who: { foe: 1, model: 'regult' }
	});

	it('the fighter dents it where it was left, and loses what the parked one costs', () => {
		const [from, to] = pass(prop);
		const cost = stepped(from, {}, to).street!.lost!;
		expect(cost).toBeGreaterThan(0);
		const step = over(left());
		expect(carOf(step.run)).toEqual(left({ dead: true }));
		expect(step.street?.lost).toBeCloseTo(cost, 9);
		expect(step.run.craft.speed).toBeCloseTo(120 - cost, 9);
		// Heard where it stands now, not where the city parked it.
		expect(step.street?.crushed).toEqual([
			{ id: parked.id, at: { x: spot.x, y: prop.y, z: spot.z } }
		]);
		expect(jsonUnsafe(step.street, 'street')).toEqual([]);
	});

	it('a walking pod dents it, and so does one coming down beside it', () => {
		const walker = (p: { x: number; z: number }) =>
			({
				...start.lead!,
				before: { x: p.x - 6, y: prop.y + 13, z: p.z },
				position: { x: p.x, y: prop.y + 13, z: p.z },
				role: 'tactical',
				drop: undefined,
				walker: { stand: 13, grounded: true, stride: 0, hopMs: 0 }
			}) as unknown as Run['lead'];
		const walked = withCars({ ...flying, lead: walker(spot) }, left());
		expect(carOf(stepped(walked).run)).toEqual(left({ dead: true }));
		const said = { events: [landing(spot) as unknown as BodyEvent] };
		expect(carOf(stepped(withCars(flying, left()), said).run)).toEqual(left({ dead: true }));
	});

	it('the machine’s own footfall beside it dents it, and one far off does not', () => {
		const feet = { guardian: { footfall: true, landed: null } };
		const stood = (x: number) =>
			withCars(
				{
					...placed(start, { x, y: prop.y + 5, z: spot.z }),
					mode: { ...start.mode!, form: 'guardian', progress: 1 }
				},
				left()
			);
		expect(carOf(stepped(stood(spot.x + 3.2), feet).run).dead).toBe(true);
		expect(carOf(stepped(stood(spot.x + 11), feet).run).dead).toBe(false);
	});

	it('keeps all else of its record: its health, its skid, its door', () => {
		const car = left({ health: 1, vx: 3, vz: 0, spin: 0.2, doorOpen: true });
		expect(carOf(over(car).run)).toEqual({ ...car, dead: true });
	});

	it('costs once: dented already, it slows nothing, and its record is the same one', () => {
		for (const car of [left({ dead: true }), left({ dead: true, blown: true })]) {
			const step = over(car);
			expect(step.street?.lost).toBeUndefined();
			expect(step.street?.crushed).toBeUndefined();
			expect(carOf(step.run)).toBe(car);
		}
	});

	it('is missed by a fighter over it, and by one through the spot the city parked it on', () => {
		expect(carOf(over(left(), 14).run).dead).toBe(false);
		const [from, to] = pass(prop);
		const step = stepped(withCars(from, left()), {}, withCars(to, left()));
		// The step it was moved on: gone from there already, so nothing stands in the way.
		expect(step.street?.lost).toBeUndefined();
		expect(carOf(step.run).dead).toBe(false);
	});

	it('leaves alone the car in a Battloid’s hands, one in the air, one somebody is in', () => {
		const [from, to] = pass(spot);
		const held = { car: parked.id, ms: 0, armed: true };
		const cases: Record<string, Run> = {
			carried: { ...withCars(to, left()), mode: { ...start.mode!, carry: held } },
			hurled: { ...withCars(to, left()), hurled: [{ car: parked.id } as Hurled] },
			'another player’s': withCars(to, left({ drivenBy: 'ben' })),
			'its own driver’s': { ...withCars(to, left()), drive: { id: parked.id } as Drive }
		};
		const crushed = Object.entries(cases)
			.filter(([, run]) => carOf(stepped(withCars(from, left()), {}, run).run).dead)
			.map(([name]) => name);
		expect(crushed).toEqual([]);
	});
});

describe('the street is the run’s own record (#2425)', () => {
	/** Seconds of a street under fire: a foe's shells down a row of cars. */
	const script =
		(from: number) =>
		(t: number): Partial<RunStep> =>
			t % 9 === 0
				? { intruderFire: { shots: [], blasts: [mid(cars[(from + t / 9) % cars.length]!)] } }
				: {};
	const play = (run: Run, ticks: number, said: (t: number) => Partial<RunStep>, from = 0) => {
		for (let t = from; t < from + ticks; t++) run = stepped(run, said(t)).run;
		return run;
	};

	it('two runs on one city, stepped in turn, each break as they do alone', () => {
		const alone = [0, 40].map((k) => play(flying, 120, script(k)).street);
		let [a, b] = [flying, flying];
		for (let t = 0; t < 120; t++) {
			a = stepped(a, script(0)(t)).run;
			b = stepped(b, script(40)(t)).run;
		}
		expect(downs(a)).toBeGreaterThan(5);
		expect(a.street).toEqual(alone[0]);
		expect(b.street).toEqual(alone[1]);
		expect(a.street).not.toEqual(b.street);
	});

	it('crosses the wire as JSON, and a run read back from it breaks on the same', () => {
		const half = play(flying, 60, script(0));
		expect(downs(half)).toBeGreaterThan(3);
		expect(jsonUnsafe(half.street, 'street')).toEqual([]);
		const copy: Street = throughJson(half.street!);
		expect(copy).toEqual(half.street);
		const back = play({ ...half, street: copy }, 60, script(0), 60);
		expect(back.street).toEqual(play(half, 60, script(0), 60).street);
	});
});
