/**
 * A planted beacon coming down with its building in a shared world (#3139):
 * the step that moves the world moves it, for everybody. A page's own step
 * is no change of that player's and costs the page no step run again, but has it
 * on the roof as the page draws that, at its own clock (#3169).
 */
import { describe, expect, it } from 'vitest';
import { createBeacon } from '../../beacon/beacon';
import { pileLieAt, RUIN, rubbleShape } from '../../city/ruin';
import { roofOrGroundUnder } from '../../city/surface';
import type { Vec3 } from '../../math';
import { STAND_STILL } from '../../onfoot';
import { BLOCK, BLOWS, outside, standing } from '../../players/felled.checks';
import { calm, sim } from '../../players/stepWorld.checks';
import type { Run, RunStep } from '../../run';
import type { View } from '../view';
import { record } from './script.checks';
import { createWorldHarness } from './worldHarness';

const part = sim.layout.buildings[BLOCK]!.parts[0]!;
/** On its roof, a few metres in from a corner. */
const spot: Vec3 = { x: part.x0 + 3, y: part.y1, z: part.z0 + 3 };
const lies = pileLieAt(rubbleShape(sim.layout, BLOCK), spot.x, spot.z)!;

/** Until it has settled, and the pages have heard so. */
const TICKS = Math.ceil((RUIN.rumbleS + RUIN.sinkS + 1) * 60);

/** The roof or the pile under `spot` where a page draws it: by the fall it has, at its own clock. */
function roofOf({ ruins, clock }: View): number {
	return roofOrGroundUnder(sim.layout, spot, (id) => {
		const fallAt = ruins?.buildings.hurt[id]?.fallAt;
		return fallAt === undefined ? null : clock / 1000 - fallAt;
	});
}

/** Two players on the street, the block struck its last blow, a spent beacon on its roof or none. */
function fall(beacon: boolean, delay = 50) {
	const street = standing(outside);
	const planted = { clock: street.clock, building: BLOCK, at: spot };
	const run = {
		...street,
		lead: null,
		waves: null,
		...(beacon ? { beacon: { ...createBeacon(), phase: 'spent', planted } } : {})
	} as Run;
	const blow = { contact: null, hit: null, ...BLOWS.foe, run } as RunStep;
	const start = calm.ruins!.step(run, blow, calm).run;
	const heights: number[][] = [[], []];
	const roofs: number[][] = [[], []];
	const h = createWorldHarness({
		starts: [start, start],
		rules: calm,
		clock: 'host',
		pipe: { delay },
		script: (_, tick) => record(tick, { foot: STAND_STILL }),
		watch: (i, _, { run }) => {
			heights[i]!.push(run.beacon?.planted?.at.y ?? NaN);
			roofs[i]!.push(roofOf(run));
		}
	});
	h.run(TICKS);
	return { h, heights, roofs, replayed: h.clients.map((c) => c.drift.replayed) };
}

describe('a planted beacon comes down with its building in a shared world (#3139)', () => {
	it('down to the rubble on every page, and no page runs a step again for it', () => {
		const { h, heights, replayed } = fall(true);
		expect(h.world.ruins!.buildings.hurt[BLOCK]!.fallAt, 'it came down').toBeDefined();
		expect(h.world.beacon!.planted!.at.y).toBeCloseTo(lies, 6);
		for (const ys of heights) {
			expect(ys[0]).toBe(spot.y);
			expect(ys.at(-1)).toBeCloseTo(lies, 6);
			// On its way down, not only there and then here.
			expect(ys.filter((y) => y < spot.y - 1 && y > lies + 1).length).toBeGreaterThan(20);
		}
		// What the same fall costs with no beacon on the roof.
		expect(replayed).toEqual(fall(false).replayed);
	});

	it.each([25, 100])('on the sinking roof as each page has it, every tick, %i ms away', (delay) => {
		const { heights, roofs } = fall(true, delay);
		heights.forEach((ys, i) => {
			const under = roofs[i]!;
			expect(under.filter((y) => y < spot.y - 1 && y > lies + 1).length).toBeGreaterThan(20);
			expect(Math.max(...ys.map((y, k) => Math.abs(y - under[k]!)))).toBeLessThan(1e-6);
		});
	});
});
