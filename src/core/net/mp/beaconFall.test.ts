/**
 * A planted beacon coming down with its building in a shared world (#3139):
 * the step that moves the world moves it, for everybody. A page's own step
 * leaves it as it was told, so the fall is no change of that player's and costs
 * the page no step run again.
 */
import { describe, expect, it } from 'vitest';
import { createBeacon } from '../../beacon/beacon';
import { pileLieAt, RUIN, rubbleShape } from '../../city/ruin';
import type { Vec3 } from '../../math';
import { STAND_STILL } from '../../onfoot';
import { BLOCK, BLOWS, outside, standing } from '../../players/felled.checks';
import { calm, sim } from '../../players/stepWorld.checks';
import type { Run, RunStep } from '../../run';
import { record } from './script.checks';
import { createWorldHarness } from './worldHarness';

const part = sim.layout.buildings[BLOCK]!.parts[0]!;
/** On its roof, a few metres in from a corner. */
const spot: Vec3 = { x: part.x0 + 3, y: part.y1, z: part.z0 + 3 };
const lies = pileLieAt(rubbleShape(sim.layout, BLOCK), spot.x, spot.z)!;

/** Until it has settled, and the pages have heard so. */
const TICKS = Math.ceil((RUIN.rumbleS + RUIN.sinkS + 1) * 60);

/** Two players on the street, the block struck its last blow, a spent beacon on its roof or none. */
function fall(beacon: boolean) {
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
	const h = createWorldHarness({
		starts: [start, start],
		rules: calm,
		clock: 'host',
		pipe: { delay: 50 },
		script: (_, tick) => record(tick, { foot: STAND_STILL }),
		watch: (i, _, { run }) => heights[i]!.push(run.beacon?.planted?.at.y ?? NaN)
	});
	h.run(TICKS);
	return { h, heights, replayed: h.clients.map((c) => c.drift.replayed) };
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
});
