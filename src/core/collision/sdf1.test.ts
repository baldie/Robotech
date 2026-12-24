import { describe, expect, it } from 'vitest';
import { pushOut, sweep } from './proxy';
import { sdf1Proxies } from './sdf1';
import { hullProxies } from './sdf1b';
import { defaultGrazeTuning } from './graze';
import { NEW_SDF1_LAYOUT } from '../mission/breach';
import { buildPath } from '../mission/path';
import { add, cross, dot, scale, sub } from '../math';
import { SDF1_SCALE, SPAWN_POSITION, shipLength, shipPoint } from '../sdf1';

const r = defaultGrazeTuning.radius;
/** A canon-size probe point, where it lands on the scaled ship. */
const at = (x: number, y: number, z: number) => shipPoint({ x, y, z });

describe('SDF-1 proxies', () => {
	it('sit inside the measured hull envelope, scaled with the ship', () => {
		// Rendered model bounds at canon size: x -653..-47, y -605..605, z -245..245.
		const lo = at(-653.5, -605.5, -245.5);
		const hi = at(-46.5, 605.5, 245.5);
		for (const proxy of sdf1Proxies) {
			const { center: c, half: h } = proxy;
			expect(c.x - h.x).toBeGreaterThanOrEqual(lo.x);
			expect(c.x + h.x).toBeLessThanOrEqual(hi.x);
			expect(c.y - h.y).toBeGreaterThanOrEqual(lo.y);
			expect(c.y + h.y).toBeLessThanOrEqual(hi.y);
			expect(c.z - h.z).toBeGreaterThanOrEqual(lo.z);
			expect(c.z + h.z).toBeLessThanOrEqual(hi.z);
		}
	});

	it('leave the spawn and the opening fly-by clear', () => {
		expect(pushOut(sdf1Proxies, SPAWN_POSITION, r)).toBeNull();
		const passed = sweep(
			sdf1Proxies,
			SPAWN_POSITION,
			{ ...SPAWN_POSITION, z: -SPAWN_POSITION.z },
			r
		);
		expect(passed.normal).toBeNull();
	});

	it('stop a straight run through the ship centre', () => {
		const hit = sweep(sdf1Proxies, at(-500, 0, -1150), at(-500, 0, 0), r);
		expect(hit.normal).not.toBeNull();
		expect(hit.position.z).toBeLessThan(at(0, 0, -200).z);
	});

	it('catch the cannon booms, the legs and both arms', () => {
		const probes = [
			at(-600, 400, 77),
			at(-600, 400, -79),
			at(-490, -500, -107),
			at(-490, -500, 105),
			at(-150, -150, -164),
			at(-150, -150, 167)
		];
		for (const probe of probes) expect(pushOut(sdf1Proxies, probe, r)).not.toBeNull();
	});
});

describe('the SDF-1 at its breach (#589)', () => {
	const { sealed, open } = hullProxies();
	const { breach: SDF1_BREACH, wayIn: SDF1_WAY_IN } = NEW_SDF1_LAYOUT;
	// A point in the breach's frame: `out` along its normal, `v` up, `u` across.
	const { center: c, normal: n, up, halfWidth: w, halfHeight: h } = SDF1_BREACH;
	const side = cross(n, up);
	const frame = (out: number, v = 0, u = 0) =>
		add(add(add(c, scale(n, out)), scale(up, v)), scale(side, u));
	const corners = [
		[0, 0],
		[-h, -w],
		[h, w],
		[-h, w],
		[h, -w]
	] as const;

	it('leave the breach window open so the craft can fly into the portal', () => {
		// The run-in, straight out along the normal to the end of the way in's turn (#391).
		const runIn = dot(sub(SDF1_WAY_IN.at(-1)!, c), n);
		expect(runIn).toBeGreaterThan(shipLength(60));
		for (const [v, u] of corners) {
			const result = sweep(open, frame(runIn, v, u), frame(-20, v, u), r);
			expect(result.normal).toBeNull();
			expect(pushOut(open, frame(0, v, u), r)).toBeNull();
		}
		// Just outside the window the hull is still solid.
		// (Below it: the new ship's window stands just under its carrier's deck.)
		for (const [v, u] of [
			[-h - shipLength(15), 0],
			[0, w + shipLength(15)],
			[0, -w - shipLength(15)]
		] as const) {
			const into = sweep(open, frame(shipLength(30), v, u), frame(-shipLength(20), v, u), r);
			expect(into.normal).not.toBeNull();
		}
	});

	it('leave the whole way in clear, from the mouth in front of the ship to the portal', () => {
		const route = [...SDF1_WAY_IN, c];
		for (let i = 1; i < route.length; i++) {
			const result = sweep(open, route[i - 1]!, route[i]!, r);
			expect(result.normal).toBeNull();
		}
		// And with room to spare: a sphere four times the craft's fits down it.
		const path = buildPath([...route, frame(-shipLength(60))], 24);
		const far = path.samples.filter((p) => dot(sub(p, c), n) > 0);
		for (const p of far) expect(pushOut(open, p, r * 4)).toBeNull();
	});

	it('keep the breach shut until it opens, so the hull is solid before the entry phase', () => {
		for (const [v, u] of corners.slice(0, 3)) {
			const result = sweep(sealed, frame(shipLength(66), v, u), frame(-20, v, u), r);
			expect(result.normal).not.toBeNull();
			// Stopped short of the portal plane, not into the visible hull.
			expect(dot(sub(result.position, c), n)).toBeGreaterThan(0);
		}
	});

	it('fills the hull box the mission uses', () => {
		const { hull } = NEW_SDF1_LAYOUT;
		const min = { x: Infinity, y: Infinity, z: Infinity };
		const max = { x: -Infinity, y: -Infinity, z: -Infinity };
		for (const { center: c, half: h } of sealed) {
			for (const a of ['x', 'y', 'z'] as const) {
				min[a] = Math.min(min[a], c[a] - h[a]);
				max[a] = Math.max(max[a], c[a] + h[a]);
			}
		}
		for (const a of ['x', 'y', 'z'] as const) {
			expect(Math.abs(min[a] - hull.min[a])).toBeLessThan(SDF1_SCALE * 1.5);
			expect(Math.abs(max[a] - hull.max[a])).toBeLessThan(SDF1_SCALE * 1.5);
		}
	});

	it('leaves the spawn clear', () => {
		expect(pushOut(sealed, SPAWN_POSITION, r)).toBeNull();
	});
});
