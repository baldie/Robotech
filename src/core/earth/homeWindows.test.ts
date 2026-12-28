import { describe, expect, it } from 'vitest';
import { createInteriors, type Span } from '../city/interior';
import { citySim } from '../city/simCity';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { traceBeam } from '../onfoot/blaster';
import { SHOULDER } from '../onfoot/camera';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput } from '../run';
import { DECOY } from './decoy';
import { homeWindows, type HomePane } from './homeInterior';
import { HOME_IDS } from './homePlans';
import { homesOf, type Home } from './homes.checks';

// The homes of the Earth town's middle (#2912): their broken windows are ways
// through, as a generated house's are (#3493), and their boarded ones are wall.
// Any town has every kind of home, once.
const SEARCH = '?biome=earth&cityseed=5';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const homes = homesOf(sim.layout.buildings);
const insides = createInteriors(sim.layout, homes.length);
const base: Run = { ...startRun(rules, { from: 'deck', speed: 0, stages: [] }), scouts: [] };

/** A window of a home, and the floor under it (m), the street's for one on the ground floor. */
interface Window extends HomePane {
	readonly floor: number;
	readonly level: number;
}
const floorsOf = (h: Home) => insides.interiorFor(h.building).floors;
const brokenOf = (h: Home): Window[] =>
	homeWindows(h.b, h.id).map((p) => {
		const f = floorsOf(h)
			.filter((q) => q.y < p.y0)
			.at(-1)!;
		return { ...p, floor: f.y, level: f.level };
	});
/** Its walls' openings that are neither a doorway nor open to the eye. */
const boardedOf = (h: Home): Window[] =>
	floorsOf(h).flatMap((f) =>
		f.perimeter.flatMap((w) => {
			const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
			const on = (u: number) =>
				[w.a[0] + ((w.b[0] - w.a[0]) * u) / l, w.a[1] + ((w.b[1] - w.a[1]) * u) / l] as const;
			const same = (s: Span) => (q: Span) => Math.abs(q.u0 - s.u0) < 1e-6 && q.y1 === s.y1;
			return w.holes
				.filter((s) => ![...w.glass, ...w.doors].some(same(s)))
				.map(({ u0, u1, y0, y1 }) => {
					const [a, b] = [on(u0), on(u1)];
					return { a, b, out: w.out, y0, y1, floor: f.y, level: f.level };
				});
		})
	);

const middle = (p: HomePane) => ({
	x: (p.a[0] + p.b[0]) / 2,
	y: (p.y0 + p.y1) / 2,
	z: (p.a[1] + p.b[1]) / 2
});
/** 1: from outside, going in. -1: from inside, going out. */
type Side = 1 | -1;
/** How far past the window's glass (m) `at` is, for somebody who came from `side`. */
const past = (p: HomePane, side: Side, at: { readonly x: number; readonly z: number }) => {
	const m = middle(p);
	return -((at.x - m.x) * p.out[0] + (at.z - m.z) * p.out[1]) * side;
};
/** The pilot `off` metres from the window, facing it, `left` of straight before it, their aim `up` from its middle. */
function before(p: Window, side: Side, off: number, left: number, up = 0): Run {
	const [ox, oz] = [p.out[0] * side, p.out[1] * side];
	const m = middle(p);
	const y = side === 1 ? 0 : p.floor;
	const at = { x: m.x + ox * off + oz * left, y, z: m.z + oz * off - ox * left };
	const run = placePilot(base, rules, at, Math.atan2(-ox, -oz));
	const pitch = Math.atan2(m.y + up - y - (onFoot.PILOT.height - 0.12 + SHOULDER.up), off);
	return { ...run, scouts: [], foot: { ...run.foot!, pitch } };
}
/**
 * Where across a window, in widths from its middle, one is fired at. A room's
 * wall ends right behind the middle of a bungalow's: a round there stops on it
 * (#3532), and one to either side goes on into the room.
 */
const ACROSS = [0, 0.25] as const;
/**
 * Whether the hand blaster's round gets through, fired from before the window
 * at its middle, or beside it (ACROSS). The reticle is over the right shoulder, less so where a wall
 * behind them tucks the camera in: where a round lands beside or under the
 * middle they shift that much and fire again, as anybody would.
 */
const shoots = (p: Window, side: Side): boolean =>
	ACROSS.flatMap((k) => [side === 1 ? 2.5 : 2, 1.2].map((off) => [k, off] as const)).some(
		([k, off]) => {
			const c = middle(p);
			const m = { ...c, x: c.x + (p.b[0] - p.a[0]) * k, z: c.z + (p.b[1] - p.a[1]) * k };
			let left: number = SHOULDER.right;
			let up = 0;
			for (let n = 0; n < 12; n++) {
				const { from, to } = stepRun(
					before(p, side, off, left, up),
					hands({ shoot: () => true }),
					rules
				).blaster!.shot!;
				// Where it met the wall, or went through it: the wall is 0.35 m thick, its outer face on the window's plane.
				const [was, now] = [past(p, side, from), past(p, side, to)];
				const k = now > 0.5 ? -was / (now - was) : 1;
				const met = (axis: 'x' | 'y' | 'z') => from[axis] + (to[axis] - from[axis]) * k - m[axis];
				const beside = met('x') * p.out[1] - met('z') * p.out[0];
				const width = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]);
				// Through this one, never the next along.
				const aside = beside + ((p.b[0] - p.a[0]) * p.out[1] - (p.b[1] - p.a[1]) * p.out[0]) * k;
				if (now > 0.5 && Math.abs(aside) < width / 2) return true;
				left -= beside * side * 0.6;
				up -= met('y') * 0.6;
			}
			return false;
		}
	);

const play = (run: Run, ticks: number, input: (t: number) => RunInput): Run[] => {
	const runs: Run[] = [];
	for (let t = 0; t < ticks; t++) runs.push((run = stepRun(run, input(t), rules).run));
	return runs;
};
/** Running at it and jumping: the run once they are through, null if they never are. */
const jumps = (p: Window, side: Side): Run | null =>
	play(before(p, side, 3, 0), 60, (t) =>
		hands({
			foot: () => ({ ...onFoot.STAND_STILL, forward: 1, sprint: true, tilt: 0, jump: t === 5 })
		})
	).find((r) => past(p, side, r.foot!.position) > 0.5) ?? null;

const SIDES = [1, -1] as const;
const ground = (p: Window) => p.level === 0;

describe('the broken windows of the Earth town’s homes (#3493)', () => {
	it('let the hand blaster’s round in and out, at every kind of home, and a boarded one neither', () => {
		expect(homes.map((h) => h.id).sort()).toEqual([...HOME_IDS].sort());
		const wrong: string[] = [];
		const tried = { broken: 0, boarded: 0 };
		for (const h of homes) {
			// Nobody on the street looks level in at an upper window.
			const shots = (ps: Window[]) =>
				ps.flatMap((p, i) =>
					SIDES.filter((s) => s === -1 || ground(p)).map((s) => {
						return { name: `${h.id} ${i} ${s === 1 ? 'in' : 'out'}`, through: shoots(p, s) };
					})
				);
			// Nor from inside is there a line for the camera, against the wall behind, through the
			// slit over a mobile home's bath: the laser below, level with it, does go through.
			const broken = shots(brokenOf(h).filter((p) => p.y1 - p.y0 > 0.7));
			const boarded = shots(boardedOf(h));
			tried.broken += broken.length;
			tried.boarded += boarded.length;
			wrong.push(...broken.filter((s) => !s.through).map((s) => `${s.name}: stopped`));
			wrong.push(...boarded.filter((s) => s.through).map((s) => `${s.name}: through boards`));
		}
		expect(tried.broken).toBeGreaterThan(200);
		expect(tried.boarded).toBeGreaterThan(60);
		expect(wrong).toEqual([]);
	}, 30_000);

	it('let a laser level with them through, both ways, on any floor', () => {
		// A Soldier's (#3424), from the street; and from just inside, back out.
		const beam = (p: Window, side: Side) => {
			const m = middle(p);
			const [ox, oz] = [p.out[0] * side, p.out[1] * side];
			const off = side === 1 ? 2 : 0.6;
			const broken = new Set(base.broken);
			const { world } = rules.foot!;
			const windows = rules.windows ?? null;
			return ACROSS.map((k) => {
				const x = m.x + (p.b[0] - p.a[0]) * k + ox * off;
				const from = { x, y: m.y, z: m.z + (p.b[1] - p.a[1]) * k + oz * off };
				const met = traceBeam(from, { x: -ox, y: 0, z: -oz }, 40, world, windows, broken, []);
				return past(p, side, met.at) > 0.5;
			});
		};
		const ends: string[] = [];
		const wrong = homes.flatMap((h) =>
			SIDES.flatMap((side) => [
				...brokenOf(h).flatMap((p, i) => {
					const [mid, aside] = beam(p, side);
					if (!mid && aside) ends.push(`${h.id} ${i} ${side}`);
					return mid || aside ? [] : [`${h.id} ${i} ${side}: stopped`];
				}),
				...boardedOf(h).flatMap((p, i) =>
					beam(p, side).includes(true) ? [`${h.id} ${i} ${side}: open`] : []
				)
			])
		);
		expect(wrong).toEqual([]);
		// The one window with a room's wall end behind its middle, which stops it there.
		expect(ends.sort()).toEqual(['bungalow-a 1 1', 'bungalow-b 1 1']);
	});

	it('let the pilot jump through at every home, and there is no glass in them to knock out', () => {
		const wrong: string[] = [];
		for (const h of homes) {
			// Some are too high or too small, or have something standing under them: the first that lets them.
			let through: Run | null = null;
			for (const p of brokenOf(h).filter(ground))
				for (const side of SIDES) through ??= jumps(p, side);
			if (!through) wrong.push(`${h.id}: no way through`);
			else if (through.clearedPanes?.length || through.broken !== base.broken)
				wrong.push(`${h.id}: glass`);
			const shut = boardedOf(h).find(ground);
			if (shut && SIDES.some((side) => jumps(shut, side))) wrong.push(`${h.id}: through boards`);
		}
		expect(wrong).toEqual([]);
	}, 60_000);

	it('let a thrown canister in at every home, and a boarded one does not', () => {
		const use = hands({ exit: () => true });
		const HOLD = hands({ exitHeld: () => true });
		const thrown = (p: Window): number => {
			const run = before(p, 1, 1.5, 0);
			const m = middle(p);
			const pitch = Math.atan2(m.y - onFoot.PILOT.height, 1.5) - DECOY.loft;
			const armed: Run = {
				...run,
				foot: { ...run.foot!, pitch },
				cells: { ...run.cells!, belt: 3, whole: 3 }
			};
			const cell = play(armed, 240, (t) => (t ? (t < 60 ? HOLD : hands()) : use)).at(-1)!.cells!
				.thrown?.[0];
			return cell ? past(p, 1, cell.at) : NaN;
		};
		const wrong = homes.flatMap((h) => {
			const shut = boardedOf(h).find(ground);
			return [
				...(brokenOf(h)
					.filter(ground)
					.some((p) => thrown(p) > 0.3)
					? []
					: [`${h.id}: none in`]),
				...(shut && thrown(shut) > 0.3 ? [`${h.id}: through boards`] : [])
			];
		});
		expect(wrong).toEqual([]);
	}, 60_000);
});
