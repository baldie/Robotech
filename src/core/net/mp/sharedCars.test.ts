// A car one player drives, on the others' pages (#2489): two pages in one room,
// each stepping its own run of the same real city by `stepRun`, as main.ts does.
// The observer's own run holds the car where the driver has it, so it is drawn
// there, gone from where the city parked it, and left where they got out.
import { beforeAll, describe, expect, it } from 'vitest';
import { stepGuardian } from '../../guardian/guardian';
import { gunAim } from '../../guardian/view';
import * as onFoot from '../../onfoot';
import type { FootIntent } from '../../onfoot';
import { driveOffer, type Run, type RunInput, type RunRules } from '../../run';
import { STEP_MS } from '../../loop';
import { buildCityRules } from '../cityRules';
import { cityRulesData, createLoopback, createNetClient, type GuardianCode } from '../index';
import { createHarness } from './harness';
import { drawnCars, type CarWorld } from './cars';
import { createMpClient } from './client';
import type { RoomDown, RoomUp } from './messages';
import { seatPose } from './seat';
import { createSimTransport, type SimOptions } from './sim';
import type { StartStage } from '../start';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
let rules: RunRules;
let kit: NonNullable<RunRules['drive']>;
beforeAll(() => {
	const built = buildCityRules(
		cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true }),
		code
	);
	// Nothing hunts them: these are about the car.
	rules = { ...built, death: null, waves: null, raid: null } as unknown as RunRules;
	kit = rules.drive!;
}, 60_000);

type Hands = { readonly foot?: Partial<FootIntent>; readonly use?: boolean };

/** One player's page: its own run through its own local server, stepped once a client tick. */
class Page {
	readonly net = createNetClient(createLoopback());
	run: Run;
	hands: (run: Run, tick: number) => Hands = () => ({});
	constructor(stages: readonly StartStage[]) {
		this.run = this.net.start({ from: 'chase', speed: 150, stages }, rules);
	}
	get world(): CarWorld {
		return { drive: this.run.drive, cars: this.run.cars, stock: kit.cars };
	}
	step(client: ReturnType<typeof createMpClient>, tick: number) {
		const act = client.carsAct(this.world);
		if (act) this.run = this.net.act(this.run, act, rules);
		const { foot = {}, use = false } = this.hands(this.run, tick);
		const input: RunInput = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
			foot: () => ({ ...onFoot.STAND_STILL, ...foot }),
			exit: () => use
		};
		this.run = this.net.step(this.run, input, rules).run;
		return { record: this.net.record!, pose: seatPose(this.run, tick, kit.cars), cars: this.world };
	}
}

/** The car's place in a page's own run: driven, or as its moved cars hold it. */
const carIn = (run: Run, id: number) =>
	run.drive?.id === id ? run.drive : run.cars?.find((c) => c.id === id);
const apart = (a: { x: number; z: number } | undefined, b: { x: number; z: number } | undefined) =>
	a && b ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;

/** Up the street, a turn, then the brake until it stands. */
const jaunt =
	(from: number) =>
	(run: Run, tick: number): Hands => {
		const t = tick - from;
		if (!run.drive || t < 0) return {};
		if (t < 60) return { foot: { forward: 1 } };
		if (t < 110) return { foot: { forward: 0.6, right: 0.8 } };
		const v = kit.code.forwardSpeed(run.drive);
		return v > 0.4 ? { foot: { forward: -1 } } : {};
	};

/** Walks to the driver's door and presses the Use there (#1333: from the other side the car never starts). */
const board =
	(id: number) =>
	(run: Run): Hands => {
		const car = carIn(run, id);
		if (run.drive || !run.foot || !car) return {};
		const { position: p, yaw } = run.foot;
		const out = kit.cars[id]!.hw + 0.9;
		const door = {
			x: car.x - Math.cos(car.heading) * out,
			z: car.z + Math.sin(car.heading) * out
		};
		if (apart(p, door) < 0.5 && driveOffer(run, rules) === 'in') return { use: true };
		const want = Math.atan2(door.x - p.x, door.z - p.z) - yaw;
		const turn = Math.atan2(Math.sin(want), Math.cos(want));
		return { foot: { turn, forward: Math.abs(turn) < 0.3 ? 1 : 0 } };
	};

/** A page at the wheel of the car nearest the start, and one on foot beside where it is parked. */
function session(pipes: SimOptions = { delay: 40 }) {
	const a = new Page([{ kind: 'drive', dying: false }]);
	const id = a.run.drive!.id;
	const parked = kit.cars[id]!;
	const side = parked.hw + 1.2;
	const b = new Page([
		{
			kind: 'pilot',
			at: {
				x: parked.x - Math.cos(parked.heading) * side,
				y: parked.y,
				z: parked.z + Math.sin(parked.heading) * side
			},
			yaw: parked.heading
		}
	]);
	const pages = [a, b] as const;
	const h = createHarness({
		players: 2,
		clock: 'host',
		seed: 3,
		pipes,
		script: (i, tick) => pages[i]!.step(h.clients[i]!, tick)
	});
	const run = (ticks: number, each?: () => void) => {
		for (let i = 0; i < ticks; i++) {
			h.run(STEP_MS);
			each?.();
		}
	};
	/** Where page `i` draws the car now: every copy of it. */
	const drawn = (i: 0 | 1) =>
		(drawnCars(pages[i].run.cars, h.clients[i]!.remotes(h.clock.now), kit.cars) ?? []).filter(
			(c) => c.id === id
		);
	return { h, a, b, id, parked, run, drawn };
}

/** Drives, gets out, and hands back both pages: the first two criteria, whoever drives. */
function driveAndLeave(s: ReturnType<typeof session>, driver: Page, watcher: Page, seen: 0 | 1) {
	const from = s.h.ticks;
	driver.hands = jaunt(from);
	watcher.hands = () => ({});
	const start = { ...driver.run.drive! };
	const trail: { x: number; z: number }[] = [];
	let worst = 0;
	let copies = 0;
	s.run(330, () => {
		trail.push({ x: driver.run.drive!.x, z: driver.run.drive!.z });
		const cars = s.drawn(seen);
		if (trail.length < 30) return;
		copies = Math.max(copies, cars.length);
		// Drawn on the driver's own path, a few ticks back.
		const recent = trail.slice(-24);
		worst = Math.max(worst, Math.min(...recent.map((p) => apart(p, cars[0]))));
	});
	return { start, worst, copies, stopped: driver.run.drive! };
}

describe('a car one player drives, on the other page (#2489)', () => {
	it('moves, turns and stops with its driver, with none left where it was parked', () => {
		const s = session();
		const { start, worst, copies, stopped } = driveAndLeave(s, s.a, s.b, 1);
		// It went somewhere, round a corner, and stopped.
		expect(apart(start, stopped)).toBeGreaterThan(6);
		expect(Math.abs(stopped.heading - start.heading)).toBeGreaterThan(0.4);
		expect(Math.hypot(stopped.vx, stopped.vz)).toBeLessThan(0.5);
		expect(copies).toBe(1);
		expect(worst).toBeLessThan(0.6);
		const seen = s.drawn(1)[0]!;
		expect(apart(seen, stopped)).toBeLessThan(0.05);
		expect(seen.heading).toBeCloseTo(stopped.heading, 2);
		// Gone from its old spot in the observer's own run: off the street, and no box there.
		rules.street!.stand(s.b.run.street, s.b.run.clock);
		expect(kit.condition(s.id)).toBe('gone');
		const world = kit.code.carsWorld(rules.foot!.world, kit.cars, s.b.run.cars);
		const boxes = world.near(s.parked.x, s.parked.z, 0.5, s.parked.y + 0.6, s.parked.y + 1);
		const there = [...boxes].filter((b) => apart(b.center, s.parked) < 0.05);
		expect(there).toEqual([]);
	});

	it('is where its driver left it, on both pages, once they are out', () => {
		const s = session();
		driveAndLeave(s, s.a, s.b, 1);
		s.a.hands = (r) => ({ use: !!r.drive });
		s.run(60);
		expect(s.a.run.drive ?? null).toBeNull();
		const mine = carIn(s.a.run, s.id)!;
		const theirs = carIn(s.b.run, s.id);
		expect(apart(mine, theirs)).toBeLessThan(0.002);
		expect(theirs!.heading).toBeCloseTo(mine.heading, 3);
		expect(theirs!.drivenBy).toBeUndefined();
		expect(apart(s.drawn(1)[0], mine)).toBeLessThan(0.002);
		expect(s.drawn(1)).toHaveLength(1);
	});

	it('and the same with the players swapped: the other gets in where it was left, and drives', () => {
		const s = session();
		driveAndLeave(s, s.a, s.b, 1);
		s.a.hands = (r) => ({ use: !!r.drive });
		s.b.hands = board(s.id);
		for (let i = 0; i < 900 && !s.b.run.drive; i++) s.run(1);
		s.run(12);
		expect(s.b.run.drive?.id).toBe(s.id);
		expect(s.a.run.drive ?? null).toBeNull();
		const { start, worst, copies, stopped } = driveAndLeave(s, s.b, s.a, 0);
		expect(apart(start, stopped)).toBeGreaterThan(5);
		expect(copies).toBe(1);
		expect(worst).toBeLessThan(0.6);
		s.b.hands = (r) => ({ use: !!r.drive });
		s.run(60);
		expect(s.b.run.drive ?? null).toBeNull();
		expect(apart(carIn(s.a.run, s.id), carIn(s.b.run, s.id))).toBeLessThan(0.002);
		expect(apart(s.drawn(0)[0], carIn(s.b.run, s.id))).toBeLessThan(0.002);
	});

	it('takes nobody else in while it is driven', () => {
		const s = session();
		s.run(30);
		// Standing right beside it, its driver at rest in it: no offer.
		expect(carIn(s.b.run, s.id)?.drivenBy).toBe(1);
		expect(driveOffer(s.b.run, rules)).toBeNull();
	});

	it('both in on one moment: the first the room hears drives, the other is out on foot', () => {
		const s = session();
		// Before either has heard of the other, the second page is in the same car.
		s.b.run = s.b.net.start(
			{ from: 'chase', speed: 150, stages: [{ kind: 'drive', dying: false }] },
			rules
		);
		expect(s.b.run.drive?.id).toBe(s.id);
		s.run(60);
		const driving = [s.a, s.b].filter((p) => p.run.drive);
		expect(driving).toHaveLength(1);
		const out = driving[0] === s.a ? s.b : s.a;
		expect(out.run.foot).toBeTruthy();
		expect(carIn(out.run, s.id)?.drivenBy).toBeDefined();
	});

	it('stays where it was, driverless, when its driver leaves; and a late joiner sees it there', () => {
		const s = session();
		const { stopped } = driveAndLeave(s, s.a, s.b, 1);
		s.h.clients[0]!.close();
		s.a.hands = () => ({});
		const pipe = createSimTransport<RoomUp, RoomDown>(s.h.clock, { seed: 77 });
		const { room } = s.h;
		pipe.server.onMessage((m) => {
			for (const o of room.receive(99, m)) if (o.to === 99) pipe.server.send(o.message);
		});
		const late = createMpClient(pipe.client, { name: 'Late' });
		const page = new Page([]);
		const snaps = room.tick.bind(room);
		(room as { tick: typeof snaps }).tick = () => {
			const t = snaps();
			for (const o of t.out) if (o.to === 99) pipe.server.send(o.message);
			return t;
		};
		s.run(60);
		page.step(late, 0);
		for (const run of [s.b.run, page.run]) {
			const car = carIn(run, s.id);
			expect(apart(car, stopped)).toBeLessThan(0.05);
			expect(car!.drivenBy).toBeUndefined();
		}
	});

	it('comes to the same place on both pages over a pipe that drops and reorders', () => {
		const s = session({ delay: 80, jitter: 40, drop: 0.2, reorder: true });
		driveAndLeave(s, s.a, s.b, 1);
		s.a.hands = (r) => ({ use: !!r.drive });
		s.run(400);
		expect(s.a.run.drive ?? null).toBeNull();
		expect(apart(carIn(s.a.run, s.id), carIn(s.b.run, s.id))).toBeLessThan(0.002);
	});

	it('a car the driver shoves is shoved on the other page too', () => {
		const s = session();
		// A second car set across the way ahead, by the driver's own run.
		const d = s.a.run.drive!;
		const other = kit.cars.find((c) => c.id !== s.id && c.cls === 'car')!;
		const ahead = 9;
		const put = {
			id: other.id,
			x: d.x + Math.sin(d.heading) * ahead,
			y: d.y,
			z: d.z + Math.cos(d.heading) * ahead,
			heading: d.heading,
			health: 3,
			dead: false
		};
		s.a.run = s.a.net.act(s.a.run, { kind: 'cars', cars: [put] }, rules);
		s.a.hands = (r, t) => (r.drive && t < 90 ? { foot: { forward: 1 } } : {});
		s.run(300);
		const mine = carIn(s.a.run, other.id);
		expect(apart(mine, put)).toBeGreaterThan(0.5);
		expect(apart(mine, carIn(s.b.run, other.id))).toBeLessThan(0.002);
	});
});
