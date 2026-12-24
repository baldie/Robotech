import { describe, expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import { AVENUE_MEDIAN_TOP, groundSlabs, KERB, LAWN, MEDIAN_TOP } from '../city/ground';
import { groundAt, macrossCity } from '../city/levels';
import { groundSurface } from '../city/surface';
import { STEP_MS } from '../loop';
import { footCamera, type FootView } from './camera';
import { createPilot, PILOT, STAND_STILL, stepPilot, type Pilot } from './pilot';
import { walkTo } from './walk';
import { createFootWorld } from './world';

/**
 * The pilot on foot stands on the city's raised ground (#592): the sidewalks
 * up at the kerb, the parks' lawns over them or over their terrace, and the
 * avenue's planted median (the boulevard's is level with the road, #2840), as render/city/build draws them, never on the
 * road plane under them, knee-deep in the grass.
 */
const layout = macrossCity(1);
const world = createFootWorld(layout, cityProxies(layout));
const slabs = groundSlabs(layout);
const parks = slabs.filter((s) => s.kind === 'park');
const median = slabs.find((s) => s.kind === 'median' && !s.turned)!;
const avenue = slabs.find((s) => s.turned && s.turned.hz > 20)!.turned!;

/** Stands still at (x, z), dropped from `y`, until it settles. */
function settle(x: number, y: number, z: number): Pilot {
	let p = createPilot({ x, y, z }, 0);
	p = { ...p, grounded: false };
	for (let i = 0; i < 180; i++) {
		const at = p.position;
		const boxes = world.near(at.x, at.z, 2.5, at.y - 3, at.y + PILOT.height + 3);
		p = stepPilot(p, STAND_STILL, STEP_MS, PILOT, boxes).pilot;
	}
	return p;
}

describe('on foot, on the raised ground (#592)', () => {
	it('stands on a street-level park’s lawn, not on the road under it', () => {
		const park = parks.find((s) => s.y0 === KERB)!;
		const p = settle((park.x0 + park.x1) / 2, 2, (park.z0 + park.z1) / 2);
		expect(p.grounded).toBe(true);
		expect(p.position.y).toBeCloseTo(KERB + LAWN, 3);
	});

	it('stands on a terrace park’s lawn, not on the deck under it', () => {
		const park = parks.find((s) => s.y0 > 1)!;
		const deck = groundAt(layout, (park.x0 + park.x1) / 2, (park.z0 + park.z1) / 2);
		const p = settle((park.x0 + park.x1) / 2, deck + 2, (park.z0 + park.z1) / 2);
		expect(p.position.y).toBeCloseTo(deck + LAWN, 3);
	});

	it('runs from the road up the kerb onto the sidewalk, then up onto the lawn', () => {
		const park = parks.find((s) => s.y0 === KERB)!;
		const x = (park.x0 + park.x1) / 2;
		// The street along the park's south side: its middle, then the sidewalk, then the lawn.
		const street = layout.streets
			.filter((s) => s.axis === 'x' && s.at < park.z0)
			.sort((a, b) => b.at - a.at)[0]!;
		const start = createPilot({ x, y: 0, z: street.at }, 0);
		const kerb = street.at + street.width / 2 + 1;
		const onKerb = walkTo(start, [{ x, z: kerb, within: 0.3 }], world, PILOT, { seconds: 10 });
		expect(onKerb.reached).toBe(1);
		expect(onKerb.pilot.position.y).toBeCloseTo(KERB, 3);
		const lawn = walkTo(onKerb.pilot, [{ x, z: park.z0 + 4 }], world, PILOT, { seconds: 10 });
		expect(lawn.reached).toBe(1);
		expect(lawn.pilot.position.y).toBeCloseTo(KERB + LAWN, 3);
		// Footsteps on the grass (#416) still hear it.
		expect(groundSurface(layout, lawn.pilot.position)).toBe('grass');
	});

	it('runs across the boulevard’s median on the level (#2840)', () => {
		const x = (median.x0 + median.x1) / 2;
		const start = createPilot({ x, y: 0, z: median.z0 - 6 }, 0);
		const mid = (median.z0 + median.z1) / 2;
		const on = walkTo(start, [{ x, z: mid }], world, PILOT, { seconds: 10 });
		expect(on.reached).toBe(1);
		expect(on.pilot.position.y).toBeCloseTo(MEDIAN_TOP, 3);
		expect(groundSurface(layout, on.pilot.position)).toBe('grass');
		const off = walkTo(on.pilot, [{ x, z: median.z1 + 6 }], world, PILOT, { seconds: 10 });
		expect(off.reached).toBe(1);
		expect(off.pilot.position.y).toBeCloseTo(0, 3);
		expect(off.lowest).toBeGreaterThanOrEqual(-1e-9);
	});

	it('runs from the road onto the avenue’s median, across it and down the other side', () => {
		// Across its heading: (cos, -sin) of its yaw. A little along it from its middle, clear of a tree.
		const at = (o: number) => ({
			x: avenue.x + Math.cos(avenue.yaw) * o + Math.sin(avenue.yaw) * 6,
			z: avenue.z - Math.sin(avenue.yaw) * o + Math.cos(avenue.yaw) * 6
		});
		const start = createPilot({ ...at(-avenue.hx - 6), y: 0 }, 0);
		const on = walkTo(start, [at(0)], world, PILOT, { seconds: 10 });
		expect(on.reached).toBe(1);
		expect(on.pilot.position.y).toBeCloseTo(AVENUE_MEDIAN_TOP, 3);
		expect(groundSurface(layout, on.pilot.position)).toBe('grass');
		const off = walkTo(on.pilot, [at(avenue.hx + 6)], world, PILOT, { seconds: 10 });
		expect(off.reached).toBe(1);
		expect(off.pilot.position.y).toBeCloseTo(0, 3);
	});

	it('eases the camera up the kerb and onto the lawn rather than jolting it', () => {
		const park = parks.find((s) => s.y0 === KERB)!;
		const x = (park.x0 + park.x1) / 2;
		let p = createPilot({ x, y: 0, z: park.z0 - 12 }, 0);
		let view: FootView | null = null;
		let worst = 0;
		for (let i = 0; i < 240 && p.position.z < park.z0 + 4; i++) {
			const at = p.position;
			const boxes = world.near(at.x, at.z, 4, at.y - 2, at.y + 5);
			const next = footCamera(p, view, STEP_MS, PILOT, boxes);
			if (view) worst = Math.max(worst, Math.abs(next.eye.y - view.eye.y));
			view = next;
			p = stepPilot(p, { ...STAND_STILL, forward: 1 }, STEP_MS, PILOT, boxes).pilot;
		}
		expect(p.position.y).toBeCloseTo(KERB + LAWN, 3);
		// Under a tenth of a metre a frame: eased, never the step's whole height at once.
		expect(worst).toBeLessThan(0.1);
	});
});
