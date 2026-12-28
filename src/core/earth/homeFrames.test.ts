import { describe, expect, it } from 'vitest';
import type { Pane } from '../city/glass';
import { citySim } from '../city/simCity';
import type { Vec3 } from '../math';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { traceBeam } from '../onfoot/blaster';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/stepWorld.checks';
import { stepRun, type Run } from '../run';
import { homesOf } from './homes.checks';

// The side of a home's opening is wall (#3532): a shot at a slant that clips it, in
// at the front of the doorway or broken window but not clear of its far side, stops there.
const SEARCH = '?biome=earth&cityseed=5';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const sim = citySim(SEARCH, 5, { lowPower: false, graze: data.graze });
const rules = buildCityRules(data, code, { sim });
const base: Run = { ...startRun(rules, { from: 'deck', speed: 0, stages: [] }), scouts: [] };
const { world } = rules.foot!;
const windows = rules.windows!;
const broken = new Set(base.broken);

/** The homes' outer walls (m), from the opening's plane in. */
const THICK = 0.35;
const homes = homesOf(sim.layout.buildings).map((h) => h.b.lot);
const atHome = (p: Pane) =>
	homes.some((l) => p.x > l.x0 - 1 && p.x < l.x1 + 1 && p.z > l.z0 - 1 && p.z < l.z1 + 1);
const DOORS = windows.doors!;
const WINDOWS = windows.all.filter((p) => p.open && atHome(p));

/** `u` along `p` from its middle and `v` in past its plane (m), and back. */
const spot = (p: Pane, u: number, v: number, y: number): Vec3 => ({
	x: p.x + p.along[0] * u - p.out[0] * v,
	y,
	z: p.z + p.along[1] * u - p.out[1] * v
});
const seen = (p: Pane, at: Vec3) => ({
	u: (at.x - p.x) * p.along[0] + (at.z - p.z) * p.along[1],
	v: -((at.x - p.x) * p.out[0] + (at.z - p.z) * p.out[1])
});

/** Where a level round ends (`u`, `v`) that comes in at `slant` (rad) and is `u` along the opening when `v` in. */
function round(p: Pane, u: number, v: number, slant: number) {
	const dir = {
		x: p.along[0] * Math.sin(slant) - p.out[0] * Math.cos(slant),
		y: 0,
		z: p.along[1] * Math.sin(slant) - p.out[1] * Math.cos(slant)
	};
	// From just outside: no porch post or hedge in its way.
	const from = spot(p, u - Math.tan(slant) * (v + 0.3), -0.3, p.y);
	return seen(p, traceBeam(from, dir, 40, world, windows, broken, []).at);
}

describe('the frames of the Earth town homes’ openings (#3532)', () => {
	it.each([
		['doorway', DOORS, 30],
		['broken window', WINDOWS, 100]
	] as const)('stop a slanting round on the side of a %s', (_, openings, least) => {
		expect(openings.length).toBeGreaterThan(least);
		const wrong = openings.flatMap((p) =>
			[1, -1].flatMap((side) =>
				[30, 45, 60].flatMap((deg) => {
					const slant = (side * deg * Math.PI) / 180;
					const edge = (side * p.width) / 2;
					// Halfway through the wall it is at the frame's side.
					const { u, v } = round(p, edge, THICK / 2, slant);
					const on = Math.abs(u - edge) < 0.02 && Math.abs(v - THICK / 2) < 0.02;
					return on ? [] : [`${p.id} ${side * deg}: ${u.toFixed(2)} ${v.toFixed(2)}`];
				})
			)
		);
		expect(wrong).toEqual([]);
	});

	it.each([
		['doorway', DOORS],
		['broken window', WINDOWS]
	] as const)('let one clear of the frame of a %s in', (_, openings) => {
		const stopped = openings.flatMap((p) =>
			[-45, -20, 20, 45].flatMap((deg) => {
				// Somewhere across it: a room's wall may end right behind one place.
				const at = [-0.2, 0, 0.2].map((f) =>
					round(p, f * p.width, THICK / 2, (deg * Math.PI) / 180)
				);
				return at.some(({ v }) => v > THICK + 0.1) ? [] : [`${p.id} ${deg}`];
			})
		);
		expect(stopped).toEqual([]);
	});

	it('stop the hand blaster’s round, fired from beside the doorway', () => {
		let into = 0;
		const wrong = DOORS.flatMap((p) =>
			[1, -1].flatMap((side) => {
				const at = spot(p, -side * 1.5, -1.5, 0);
				// The look, swept across the far side of the frame.
				return Array.from({ length: 12 }, (_, i) => 0.1 + i * 0.05).flatMap((short) => {
					const aim = spot(p, side * (p.width / 2 - short), 0, 0);
					const run = placePilot(base, rules, at, Math.atan2(aim.x - at.x, aim.z - at.z));
					const step = stepRun({ ...run, scouts: [] }, hands({ shoot: () => true }), rules);
					const end = seen(p, step.blaster!.shot!.to);
					if (end.v < THICK + 0.02) return [];
					into++;
					// Its line, from the pilot's own middle: in the clear where it leaves the wall?
					const o = seen(p, step.run.foot!.position);
					const u = o.u + ((end.u - o.u) * (THICK - o.v)) / (end.v - o.v);
					return Math.abs(u) < p.width / 2 + 0.01
						? []
						: [`${p.id} ${side} ${short.toFixed(2)}: ${u.toFixed(2)}`];
				});
			})
		);
		expect(wrong).toEqual([]);
		expect(into).toBeGreaterThan(100);
	});
});
