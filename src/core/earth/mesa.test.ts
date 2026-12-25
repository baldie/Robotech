// The way into the Earth town (#2905): the yard, the mesa, its tunnel and the
// rocks that shut it, played through `stepRun` as the game plays them.
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { boxFaces } from '../collision/cuts';
import { rayBox, type Box } from '../collision/proxy';
import { STEP_MS } from '../loop';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { outwards } from './land';
import {
	atYard,
	boulders,
	boulderUp,
	FALL_MS,
	fromMesa,
	inMesa,
	MESA_AT,
	MESA_TALL,
	mesaRocks,
	passage,
	ROCKFALL,
	TUNNEL,
	tunnelAt,
	tunnelWall,
	YARD_MOUTH,
	YARD_PLAN
} from './mesa';
import { STORM, weather, stormTurn } from './storm';
import { begin, stick, whereabouts, wrap } from './storm.checks';

function rulesFor(more: string): RunRules {
	const search = `?biome=earth&cityseed=5&scout=off${more}`;
	const data = cityRulesData(search, { seed: 5, lowPower: false, arrival: false });
	return buildCityRules(data, code, {
		sim: citySim(search, 5, { lowPower: false, graze: data.graze })
	});
}
const yard = rulesFor('&at=yard');
const town = rulesFor('');

const afoot = (r: RunRules, x: number, z: number, yaw: number) =>
	placePilot(begin(r), r, { x, y: 0, z }, yaw);
function mounted(r: RunRules): Run {
	const run = begin(r);
	const bike = r.drive!.cars.find((c) => c.cls === 'cyclone')!;
	const on = stepRun(placePilot(run, r, { x: bike.x, y: bike.y, z: bike.z - 0.9 }, 0), use, r).run;
	expect(on.drive?.cls).toBe('cyclone');
	return on;
}
function play(run: Run, ticks: number, input: RunInput, r: RunRules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}
const last = (run: Run, ticks: number, input: RunInput, r: RunRules) =>
	play(run, ticks, input, r).at(-1)!.run;

/** Along the tunnel's middle from (its own x) `from` to `to`, by the bend's corners. */
const WAY = TUNNEL.line;
/** Rides `run` to each of `spots` in turn (the mesa's own frame, whichever it is in), easing off for the bend. */
function rideTo(run: Run, spots: readonly { x: number; z: number }[], r: RunRules) {
	const steps: RunStep[] = [];
	for (const spot of spots)
		for (let t = 0; t < 1500; t++) {
			const at = whereabouts(run);
			const own = inMesa(atYard(at.x, at.z) ? 'yard' : 'town', at.x, at.z);
			const [dx, dz] = [spot.x - own.x, spot.z - own.z];
			if (Math.hypot(dx, dz) < 3) break;
			const off = wrap(Math.atan2(dx, dz) - at.facing);
			const { vx, vz } = run.drive ?? { vx: 0, vz: 0 };
			const quick = Math.hypot(vx, vz) > 12 && own.x < -20;
			steps.push(stepRun(run, stick(quick ? 0 : 1, Math.max(-1, Math.min(1, off * 3))), r));
			run = steps.at(-1)!.run;
		}
	return { run, steps };
}
/** Walks `run` straight to each of `spots` in turn (the mesa's own frame, whichever it is in). */
function walkTo(run: Run, spots: readonly { x: number; z: number }[], r: RunRules) {
	const steps: RunStep[] = [];
	for (const spot of spots) {
		let far = Infinity;
		for (let t = 0; t < 1500 && far > 0.5; t++) {
			const { x, z } = run.foot!.position;
			const own = inMesa(atYard(x, z) ? 'yard' : 'town', x, z);
			far = Math.hypot(spot.x - own.x, spot.z - own.z);
			const yaw = Math.atan2(spot.x - own.x, spot.z - own.z);
			steps.push(stepRun({ ...run, foot: { ...run.foot!, yaw, facing: yaw } }, stick(1), r));
			run = steps.at(-1)!.run;
		}
		expect(far, `walked to ${spot.x}, ${spot.z}`).toBeLessThanOrEqual(0.5);
	}
	return { run, steps };
}
const OUT = { x: 60, z: 0 };

describe('the mesa on the way into the Earth town (#2905)', () => {
	it('is ridden through from the yard, out onto the sand facing the town, and the way back is shut', () => {
		const start = mounted(yard);
		expect(atYard(start.drive!.x, start.drive!.z)).toBe(true);
		const { run, steps } = rideTo(start, [...WAY, OUT], yard);
		const moved = steps.filter((s) => s.storm);
		expect(moved, 'one swap, in the bend').toHaveLength(1);
		const at = whereabouts(run);
		expect(run.drive?.cls).toBe('cyclone');
		expect(Math.hypot(at.x - MESA_AT.town.x - OUT.x, at.z)).toBeLessThan(4);
		expect(Math.abs(wrap(at.facing - Math.PI / 2))).toBeLessThan(0.3);
		const on = play(run, Math.ceil(ROCKFALL.waitMs / STEP_MS) + 60, hands(), yard);
		expect([...steps, ...on].filter((s) => s.rocks)).toHaveLength(1);
		// And back in: neither on foot nor flat out on the Cyclone, from any part of the mouth.
		const shut = on.at(-1)!.run;
		for (const z of [-3.6, -1.8, 0, 1.8, 3.6]) {
			const p = fromMesa('town', 14, z);
			const walker = { ...shut, drive: null } as unknown as Run;
			const foot = placePilot(walker, yard, { ...p, y: 0 }, -Math.PI / 2);
			const walked = whereabouts(last(foot, 500, stick(1, 0, true), yard));
			expect(inMesa('town', walked.x, walked.z).x, `on foot at ${z}`).toBeGreaterThan(-3);
			const bike = { ...shut.drive!, ...p, heading: -Math.PI / 2, vx: -50, vz: 0 };
			const rode = whereabouts(last({ ...shut, drive: bike }, 120, stick(1, 0, true), yard));
			expect(inMesa('town', rode.x, rode.z).x, `riding at ${z}`).toBeGreaterThan(-3);
		}
	});

	it('moves them in the bend exactly as they were, but there', () => {
		const from = fromMesa('yard', TUNNEL.swap - 0.1, -20);
		const base = mounted(yard);
		const run = {
			...base,
			drive: {
				...base.drive!,
				...from,
				heading: 0.6,
				vx: 14 * Math.sin(0.6),
				vz: 14 * Math.cos(0.6)
			}
		};
		const step = stepRun(run, stick(1), yard);
		const d = step.run.drive!;
		const own = inMesa('town', d.x, d.z);
		expect(step.storm?.yaw).toBe(0);
		expect(own.x - TUNNEL.swap).toBeGreaterThan(0);
		expect(Math.hypot(own.x - TUNNEL.swap + 0.1, own.z + 20)).toBeLessThan(0.5);
		expect(Math.hypot(d.vx, d.vz)).toBeGreaterThan(13);
		expect(d.heading).toBeCloseTo(0.6, 1);
		// And back the other way, while it stands open.
		const back = passage(fromMesa('town', TUNNEL.swap - 1, -20))!;
		expect(tunnelAt(back.x, back.z)).toBe('yard');
	});

	it('shows neither end of the tunnel from where they are moved, nor from anywhere a chase eye is then', () => {
		const walls = [tunnelWall(1), tunnelWall(-1)];
		type P = { x: number; z: number };
		const turn = (p: P, q: P, r: P) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
		const cross = (a: P, b: P, c: P, d: P) =>
			turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
		const clear = (a: P, b: P) =>
			!walls.some((w) => w.slice(1).some((q, i) => cross(a, b, w[i]!, q)));
		const across = (wall: readonly P[], x: number) => {
			const i = wall.findIndex((p, k) => k > 0 && x <= p.x) - 1;
			const [a, b] = [wall[i]!, wall[i + 1]!];
			return a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x);
		};
		const [yardEnd, , , townEnd] = TUNNEL.line;
		const seen = (x: number, end: P, inward: number) => {
			let n = 0;
			for (let z = across(walls[1]!, x) + 0.3; z < across(walls[0]!, x) - 0.3; z += 0.5)
				for (let k = -4.4; k <= 4.4; k += 0.4)
					if (clear({ x, z }, { x: end.x + inward, z: end.z + k })) n++;
			return n;
		};
		// Where they are moved: neither, whichever way they look.
		expect(seen(TUNNEL.swap, yardEnd, 0.1)).toBe(0);
		expect(seen(TUNNEL.swap, townEnd, -0.1)).toBe(0);
		// The eye behind them, on its way out: never the town's before they are there.
		for (let x = TUNNEL.swap - 8; x <= TUNNEL.swap; x += 1) expect(seen(x, townEnd, -0.1)).toBe(0);
		// ...and on its way in, never the yard's.
		for (let x = TUNNEL.swap; x <= TUNNEL.swap + 8; x += 1) expect(seen(x, yardEnd, 0.1)).toBe(0);
	});

	it('has the Cyclone beside whoever gets off it, wherever in the bend, and Use gets them back on (#3122)', () => {
		const base = mounted(yard);
		const { id } = base.drive!;
		const lost: string[] = [];
		let across = 0;
		for (const side of ['yard', 'town'] as const)
			for (const off of [0.05, 0.3, 0.5, 1, 3, 8])
				for (const heading of [0.54, 0.54 + Math.PI, 0.54 + Math.PI / 2, 0.54 - Math.PI / 2]) {
					// On the tunnel's middle line, `off` short of where the one gives way to the other.
					const x = TUNNEL.swap + (side === 'yard' ? -off : off);
					const p = fromMesa(side, x, -20 + ((x - TUNNEL.swap) * 40) / 24);
					const still = { ...base.drive!, ...p, heading, vx: 0, vz: 0 };
					const what = `${side} ${off} m short, heading ${heading.toFixed(2)}`;
					const step = stepRun({ ...base, drive: still }, use, yard);
					expect(step.run.drive, `off it: ${what}`).toBeFalsy();
					if (step.storm) across++;
					const { x: px, z: pz } = step.run.foot!.position;
					const bike = step.run.cars!.find((c) => c.id === id)!;
					const beside = Math.hypot(bike.x - px, bike.z - pz) < 2.5;
					const settled = stepRun(step.run, hands(), yard).run;
					if (!beside || stepRun(settled, use, yard).run.drive?.id !== id) lost.push(what);
				}
		expect(across, 'some were set down past the line').toBeGreaterThan(0);
		expect(lost, 'the Cyclone left in the other tunnel').toEqual([]);
	});

	it('swaps a walker once each way past a Cyclone parked in the bend, which stays where it was to them (#3122)', () => {
		const base = mounted(yard);
		const { id } = base.drive!;
		const parkedAt = (x: number, more: object = {}): Run => {
			const p = fromMesa('yard', x, -20 + ((x - TUNNEL.swap) * 40) / 24);
			const off = stepRun({ ...base, drive: { ...base.drive!, ...p, vx: 0, vz: 0 } }, use, yard);
			const cars = off.run.cars!.map((c) => (c.id === id ? { ...c, ...more } : c));
			return { ...off.run, cars };
		};
		const bikeOf = (r: Run) => r.cars!.find((c) => c.id === id)!;
		const tunnelOf = (r: Run) => tunnelAt(bikeOf(r).x, bikeOf(r).z);
		const start = parkedAt(TUNNEL.swap - 2);
		const own = inMesa('yard', bikeOf(start).x, bikeOf(start).z);
		// Past the Cyclone, 2.2 m to the side of it, and out of the bend.
		const past = { x: -51.9, z: -22.2 };
		const there = walkTo(start, [past, { x: -42, z: -10 }, { x: -20, z: 0 }], yard);
		expect(there.steps.filter((s) => s.storm)).toHaveLength(1);
		expect(tunnelOf(there.run)).toBe('town');
		const now = inMesa('town', bikeOf(there.run).x, bikeOf(there.run).z);
		expect(Math.hypot(now.x - own.x, now.z - own.z)).toBeLessThan(1e-6);
		const back = walkTo(there.run, [{ x: -42, z: -10 }, past, { x: -70, z: -40 }], yard);
		expect(back.steps.filter((s) => s.storm)).toHaveLength(1);
		expect(tunnelOf(back.run)).toBe('yard');
		// One short of the bend stays, and so does one somebody else is on.
		for (const run of [
			parkedAt(TUNNEL.swap - 2, fromMesa('yard', -70, -40)),
			parkedAt(TUNNEL.swap - 2, { drivenBy: 'ben' })
		]) {
			const p = fromMesa('yard', TUNNEL.swap + 0.1, -20);
			const step = stepRun(placePilot(run, yard, { ...p, y: 0 }, 0), hands(), yard);
			expect(step.storm).toBeTruthy();
			expect(tunnelOf(step.run)).toBe('yard');
		}
	});

	it('waits for the Cyclone: walk out without it, and the way stays open', () => {
		const p = fromMesa('town', 40, 0);
		const run = last(afoot(yard, p.x, p.z, Math.PI / 2), 400, hands(), yard);
		expect(run.mesa?.shutAt).toBeNull();
		// It lost, there is nothing to wait for.
		const gone = {
			...run,
			cars: run.cars!.map((c) => ({ ...c, dead: true, blown: true as const }))
		};
		expect(last(gone, 200, hands(), yard).mesa?.shutAt).not.toBeNull();
	});

	it('never drops the rocks on anyone in the mouth', () => {
		const run = mounted(yard);
		const at = (x: number) => ({
			...run,
			drive: { ...run.drive!, ...fromMesa('town', x, 0), heading: Math.PI / 2 }
		});
		for (const x of [-20, -3, 3, ROCKFALL.clear - 1])
			expect(last(at(x), 300, hands(), yard).mesa?.shutAt, `at ${x}`).toBeNull();
		expect(last(at(ROCKFALL.clear + 1), 300, hands(), yard).mesa?.shutAt).not.toBeNull();
	});

	it('is open again on a retry, though the last run shut it', () => {
		const shut = { ...begin(yard), mesa: { outMs: 0, shutAt: 0 } };
		stepRun(shut, hands(), yard);
		const p = fromMesa('town', 6, 0);
		const walked = whereabouts(last(afoot(yard, p.x, p.z, -Math.PI / 2), 240, stick(1), yard));
		expect(inMesa('town', walked.x, walked.z).x).toBeLessThan(-8);
	});

	it('is shut from the start for a run in the town, with no yard behind it', () => {
		const run = begin(town);
		expect(run.mesa?.shutAt, 'shut before the run began').toBeTypeOf('number');
		expect(town.drive!.cars.length).toBeGreaterThan(0);
		const p = fromMesa('town', 14, 0);
		const walked = whereabouts(
			last(afoot(town, p.x, p.z, -Math.PI / 2), 400, stick(1, 0, true), town)
		);
		expect(inMesa('town', walked.x, walked.z).x).toBeGreaterThan(-3);
	});

	it('lets nobody out of the yard but by the tunnel, on foot or riding, a jump and a crate or not', () => {
		const inside = (at: { x: number; z: number }) =>
			at.x > YARD_PLAN.x0 - 0.5 &&
			at.z > YARD_PLAN.z0 - 0.5 &&
			at.z < YARD_PLAN.z1 + 0.5 &&
			at.x < YARD_PLAN.x1 + 6;
		const jump = (t: number) => {
			const press = stick(1, 0, true);
			return t % 40 < 3
				? hands({ ...press, foot: () => ({ ...press.foot!(), jump: true }) })
				: press;
		};
		const middle = { x: YARD_MOUTH.x - 20, z: YARD_MOUTH.z };
		for (let k = 0; k < 16; k++) {
			const yaw = (k / 16) * Math.PI * 2 + 0.1;
			let run = afoot(yard, middle.x, middle.z, yaw);
			for (let t = 0; t < 420; t++) run = stepRun(run, jump(t), yard).run;
			const at = whereabouts(run);
			if (tunnelAt(at.x, at.z) === null) expect(inside(at), `walked ${yaw}`).toBe(true);
			expect(run.foot!.position.y, `climbed at ${yaw}`).toBeLessThan(4);
			const base = mounted(yard);
			const [vx, vz] = [50 * Math.sin(yaw), 50 * Math.cos(yaw)];
			const fast = { ...base, drive: { ...base.drive!, ...middle, heading: yaw, vx, vz } };
			const rode = last(fast, 150, stick(1, 0, true), yard);
			const by = whereabouts(rode);
			if (tunnelAt(by.x, by.z) === null) expect(inside(by), `rode ${yaw}`).toBe(true);
		}
	});

	it('lets nobody into its mouth from the town, on foot or riding', () => {
		const p = fromMesa('town', 14, 0);
		const foot = afoot(town, p.x, p.z, -Math.PI / 2);
		const base = mounted(town);
		const bike = { ...base.drive!, ...p, heading: -Math.PI / 2, vx: -50, vz: 0 };
		for (const run of [foot, { ...base, drive: bike }]) {
			const at = whereabouts(last(run, 400, stick(1, 0, true), town));
			expect(inMesa('town', at.x, at.z).x).toBeGreaterThan(-3);
		}
	});

	it('cannot be climbed from the town side either', () => {
		for (const [x, z, yaw] of [
			[10, 20, -Math.PI / 2],
			[10, -22, -Math.PI / 2],
			[-40, 66, Math.PI],
			[-60, -74, 0]
		] as const) {
			const p = fromMesa('town', x, z);
			let run = afoot(town, p.x, p.z, yaw);
			for (let t = 0; t < 420; t++) {
				const press = stick(1, t % 200 < 100 ? 0.5 : -0.5, true);
				const input =
					t % 40 < 3 ? hands({ ...press, foot: () => ({ ...press.foot!(), jump: true }) }) : press;
				run = stepRun(run, input, town).run;
				expect(run.foot!.position.y).toBeLessThan(4);
			}
			const at = whereabouts(run);
			expect(tunnelAt(at.x, at.z)).toBeNull();
		}
	});

	it('has its rocks fill the mouth: no way through that anything could see or squeeze', () => {
		const rocks = boulders();
		for (let z = -TUNNEL.half + 0.2; z < TUNNEL.half; z += 0.4)
			for (let y = 0.3; y < TUNNEL.tall - 0.1; y += 0.4) {
				const from = { ...fromMesa('town', 20, z), y };
				const hit = rocks.some((b) => rayBox(b.box, from, { x: -1, y: 0, z: 0 }, 60) !== null);
				expect(hit, `open at ${z.toFixed(1)}, ${y.toFixed(1)}`).toBe(true);
			}
		for (const b of rocks) {
			expect(boulderUp(b, 0)).toBeGreaterThan(0);
			expect(boulderUp(b, FALL_MS)).toBe(0);
		}
	});

	it('stands clear of where the storm sets anyone down, its back lost in the dust, and the yard beyond it all', () => {
		for (const { box: b } of mesaRocks('town'))
			for (const p of cornersOf(b))
				expect(outwards(p.x, p.z)).toBeLessThan(STORM.turn - STORM.back);
		const back = Math.max(
			...mesaRocks('town').flatMap(({ box: b }) => cornersOf(b).map((p) => outwards(p.x, p.z)))
		);
		expect(back).toBeGreaterThan(STORM.blind - 3);
		for (const { box: b } of mesaRocks('yard'))
			for (const p of cornersOf(b)) expect(atYard(p.x, p.z), `${p.x} ${p.z}`).toBe(true);
		// The storm neither turns anyone in the yard nor blows in the tunnel.
		expect(stormTurn(YARD_MOUTH, 0)).toBeNull();
		for (const x of [-80, -48, -10]) {
			const own = { x, z: x < -60 ? -40 : x > -36 ? 0 : -20 };
			const [a, b] = [fromMesa('yard', own.x, own.z), fromMesa('town', own.x, own.z)];
			expect(weather(a.x, a.z)).toBe(weather(b.x, b.z));
			expect(weather(b.x, b.z)).toBeLessThan(STORM.from);
		}
		expect(MESA_TALL.cap).toBeLessThan(60);
	});
});

/** A solid's corners, on plan. */
const cornersOf = (b: Box) =>
	boxFaces(b).flatMap((f) => f.ring.map((p) => ({ x: p.x + b.center.x, z: p.z + b.center.z })));
