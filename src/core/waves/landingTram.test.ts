/**
 * A raid foe never touches down through the elevated tram beam (#2060). The
 * beams are kilometres long, so the occluders keep them in `wide`, not the
 * grid; the touchdown check must still see them. Built from the shipped city
 * (`citySim`, the path `buildCityRules` takes), which has the tram.
 */
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { defaultGrazeTuning } from '../collision/graze';
import { rotateVector } from '../math';
import { LAYER } from '../world/layers';
import { landingGround, RAID } from './raid';
import { WAVES } from './waves';

/** A city's occluders, city 1 built once for both its tests (#2713). */
const built = new Map<number, ReturnType<typeof build>>();
const build = (seed: number) =>
	citySim('', seed, { lowPower: false, graze: defaultGrazeTuning }).roam.occluders;
function occludersOf(seed: number) {
	const o = built.get(seed) ?? build(seed);
	built.set(seed, o);
	return o;
}

const top = WAVES.settle + RAID.headroom;

describe('raid touchdown and the tram beam (#2060)', () => {
	it('the spot between the two beams in city 1 is no place to land', () => {
		const o = occludersOf(1);
		expect(landingGround(o, 104, -442, top)).toBeNull();
	});

	for (const seed of [1, 2, 3]) {
		it(`no spot on a wide raised beam is landable, city ${seed}`, () => {
			const o = occludersOf(seed);
			const beams = o.wide
				.map((k) => o.world.boxes[k]!)
				.filter(
					(e) =>
						(e.layers & (LAYER.STRUCTURE | LAYER.DECK)) !== 0 &&
						e.box.center.y - e.box.half.y > 5 &&
						e.box.center.y + e.box.half.y < top
				);
			expect(beams.length).toBeGreaterThan(0);
			const bad: string[] = [];
			for (const e of beams) {
				const b = e.box;
				const long = b.half.x >= b.half.z ? 'x' : 'z';
				const axis = rotateVector(
					b.orientation,
					long === 'x' ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 }
				);
				for (let s = -b.half[long] + 20; s <= b.half[long] - 20; s += 97) {
					const x = b.center.x + axis.x * s;
					const z = b.center.z + axis.z * s;
					if (landingGround(o, x, z, top) !== null) bad.push(`${x.toFixed(0)},${z.toFixed(0)}`);
				}
			}
			expect(bad).toEqual([]);
		});
	}
});
