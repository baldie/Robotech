// How an armed Invid fires (#3296): the warning, the pairs, and where each disc is.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import {
	discAt,
	discGun,
	DISCS,
	discsFrom,
	stepDiscGun,
	stepDiscs,
	swell,
	type Disc,
	type DiscGun
} from './invidDiscs';

const LEFT: Vec3 = { x: 1.3, y: 4, z: 1 };
const RIGHT: Vec3 = { x: -1.3, y: 4, z: 1 };
const YOU: Vec3 = { x: 0, y: 1.2, z: 17 };
const open = () => null;

/** Pulls once, then steps for `ms`; `up` says whether it still can fire, by the time (ms). */
function play(ms: number, up: (at: number) => boolean = () => true) {
	let gun: DiscGun = discGun();
	const said: { at: number; pairs: number; swell: number }[] = [];
	for (let n = 1; n * STEP_MS <= ms + 1e-6; n++) {
		const step = stepDiscGun(gun, { pull: n === 1, up: up(n * STEP_MS) }, STEP_MS);
		gun = step.gun;
		said.push({ at: n * STEP_MS, pairs: step.pairs, swell: swell(gun) });
	}
	return { gun, said, shots: said.filter((s) => s.pairs > 0) };
}
const WHOLE = DISCS.warnMs + DISCS.pairs * DISCS.gapMs + 200;

describe('the warning', () => {
	it('is a ball that only grows, whole as the first pair goes and not before', () => {
		const { said, shots } = play(WHOLE);
		const first = shots[0]!.at;
		expect(first).toBeGreaterThanOrEqual(DISCS.warnMs);
		expect(first).toBeLessThan(DISCS.warnMs + STEP_MS);
		const growing = said.filter((s) => s.at < first).map((s) => s.swell);
		expect(growing.length).toBeGreaterThan(30);
		growing.forEach((k, n) => expect(k).toBeGreaterThan(growing[n - 1] ?? 0));
		expect(growing.at(-1)!).toBeLessThanOrEqual(1);
		expect(growing.at(-1)!).toBeGreaterThan(0.95);
	});

	it('leaves time to see it and get out of the way', () => {
		// A second to read it, and at 16 m half a second more for the disc to come.
		expect(DISCS.warnMs).toBeGreaterThanOrEqual(900);
		expect(16 / DISCS.speed).toBeGreaterThan(0.45);
	});

	it('never starts by itself, and a second pull while it fires changes nothing', () => {
		let idle = discGun();
		for (let n = 0; n < 200; n++) {
			const step = stepDiscGun(idle, { pull: false, up: true }, STEP_MS);
			expect(step.pairs).toBe(0);
			idle = step.gun;
		}
		expect(swell(idle)).toBe(0);
		let gun = discGun();
		const at: number[] = [];
		for (let n = 1; n * STEP_MS < WHOLE; n++) {
			const step = stepDiscGun(gun, { pull: n < 40, up: true }, STEP_MS);
			if (step.pairs) at.push(n * STEP_MS);
			gun = step.gun;
		}
		expect(at).toEqual(play(WHOLE).shots.map((s) => s.at));
	});
});

describe('the pairs', () => {
	it('come one after another, evenly, then the ball is out and it can be pulled again', () => {
		const { shots, gun } = play(WHOLE);
		expect(shots.map((s) => s.pairs)).toEqual(Array(DISCS.pairs).fill(1));
		shots.slice(1).forEach((s, n) => {
			expect(Math.abs(s.at - shots[n]!.at - DISCS.gapMs)).toBeLessThanOrEqual(STEP_MS);
		});
		expect(swell(gun)).toBe(0);
		expect(stepDiscGun(gun, { pull: true, up: true }, STEP_MS).gun).not.toEqual(gun);
	});

	it('are all let go by a step longer than the gaps', () => {
		const { gun } = stepDiscGun(discGun(), { pull: true, up: true }, STEP_MS);
		expect(stepDiscGun(gun, { pull: false, up: true }, WHOLE).pairs).toBe(DISCS.pairs);
	});
});

describe('killed or interrupted', () => {
	it('while the ball grows fires nothing, and the ball goes out at once', () => {
		for (const cut of [100, DISCS.warnMs / 2, DISCS.warnMs - STEP_MS]) {
			const { said, shots } = play(WHOLE, (at) => at < cut);
			expect(shots).toEqual([]);
			for (const s of said) if (s.at >= cut) expect(s.swell).toBe(0);
		}
	});

	it('on the very step a pair was due still fires nothing', () => {
		const due = play(WHOLE).shots[0]!.at;
		expect(play(WHOLE, (at) => at < due - 1e-6).shots).toEqual([]);
	});

	it('part way through the burst keeps the pairs it has not let go', () => {
		const second = play(WHOLE).shots[1]!.at;
		expect(play(WHOLE, (at) => at < second - 1e-6).shots).toHaveLength(1);
	});

	it('does not pick up where it left off', () => {
		let { gun } = play(DISCS.warnMs - 100);
		gun = stepDiscGun(gun, { pull: false, up: false }, STEP_MS).gun;
		const again = stepDiscGun(gun, { pull: true, up: true }, STEP_MS);
		expect(swell(again.gun)).toBeLessThan(0.05);
	});
});

describe('a disc', () => {
	const pair = () => discsFrom('t1:0', [LEFT, RIGHT], YOU);

	it('leaves its own barrel, one a barrel, with a name of its own', () => {
		const discs = pair();
		expect(discs.map((d) => discAt(d))).toEqual([LEFT, RIGHT]);
		expect(new Set(discs.map((d) => d.id)).size).toBe(2);
		expect(discs.map((d) => d.side)).toEqual([-discs[1]!.side, -discs[0]!.side]);
		expect(Math.abs(discs[0]!.side)).toBe(1);
		for (const d of discs) expect(Math.hypot(d.dir.x, d.dir.y, d.dir.z)).toBeCloseTo(1, 9);
	});

	it('goes to the target it was given, its pair to either side of it and never crossed before it', () => {
		for (const turned of [0, 1, 2.5, 4]) {
			const at = (v: Vec3): Vec3 => ({
				x: v.x * Math.cos(turned) + v.z * Math.sin(turned),
				y: v.y,
				z: v.z * Math.cos(turned) - v.x * Math.sin(turned)
			});
			const you = at(YOU);
			const discs = discsFrom('t', [at(LEFT), at(RIGHT)], you);
			const passes = discs.map((d) => {
				const far = Math.hypot(you.x - d.from.x, you.y - d.from.y, you.z - d.from.z);
				const p = discAt({ ...d, ageMs: (far / DISCS.speed) * 1000 });
				return Math.hypot(p.x - you.x, p.y - you.y, p.z - you.z);
			});
			// Stood still it is struck: a body is 0.35 m from its middle to its side.
			for (const p of passes) {
				expect(p).toBeLessThan(DISCS.radius + 0.35);
				expect(p).toBeGreaterThan(0.2);
			}
		}
	});

	it('from one barrel goes straight at the target', () => {
		const [d, ...rest] = discsFrom('t', [{ x: 0, y: 1, z: 0 }], { x: 0, y: 1, z: 10 });
		expect(rest).toEqual([]);
		expect(d).toMatchObject({ side: 0, dir: { x: 0, y: 0, z: 1 } });
	});

	it('is where its speed and the sim clock put it, however it is drawn between steps', () => {
		let discs: readonly Disc[] = pair();
		for (let n = 0; n < 30; n++) discs = stepDiscs(discs, open, STEP_MS).discs;
		const [d] = discs;
		const now = discAt(d!);
		const gone = Math.hypot(now.x - LEFT.x, now.y - LEFT.y, now.z - LEFT.z);
		expect(gone).toBeCloseTo((DISCS.speed * 30 * STEP_MS) / 1000, 6);
		const was = discAt(d!, STEP_MS);
		expect(Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z)).toBeCloseTo(
			(DISCS.speed * STEP_MS) / 1000,
			6
		);
		// Never drawn behind its barrel.
		expect(discAt(pair()[0]!, STEP_MS)).toEqual(LEFT);
	});

	it('stops at the first thing in its way, says where, and is gone', () => {
		let discs: readonly Disc[] = pair();
		const landed: { id: string; at: Vec3 }[] = [];
		const ground = (from: Vec3, to: Vec3): Vec3 | null => {
			if (to.y > 0) return null;
			const k = from.y / (from.y - to.y);
			return { x: from.x + (to.x - from.x) * k, y: 0, z: from.z + (to.z - from.z) * k };
		};
		for (let n = 0; n < 240; n++) {
			const step = stepDiscs(discs, ground, STEP_MS);
			discs = step.discs;
			landed.push(...step.landed);
		}
		expect(discs).toEqual([]);
		expect(landed.map((l) => l.id).sort()).toEqual(
			pair()
				.map((d) => d.id)
				.sort()
		);
		for (const l of landed) expect(l.at.y).toBe(0);
	});

	it('with nothing in its way is gone at its reach', () => {
		let discs: readonly Disc[] = pair();
		let steps = 0;
		for (; discs.length && steps < 2000; steps++) discs = stepDiscs(discs, open, STEP_MS).discs;
		expect((steps * STEP_MS * DISCS.speed) / 1000).toBeGreaterThanOrEqual(DISCS.reach - 1e-6);
		expect((steps * STEP_MS * DISCS.speed) / 1000).toBeLessThan(DISCS.reach + 1);
	});

	it('is a plain record, and so is the gun: they go down the wire as they are', () => {
		for (const it of [...pair(), play(500).gun]) expect(JSON.parse(JSON.stringify(it))).toEqual(it);
	});
});
