import { describe, expect, it } from 'vitest';
import { Breakables, breakKindOf, progress, writeBroken } from '../../core/city/breakables';
import { dressCity } from '../../core/city/dressing';
import {
	itemSize,
	itemTriangles,
	LAMP_HEAD,
	LAMP_ITEM,
	PROCEDURAL_ITEMS
} from '../../core/city/kits';
import { isLampItem, LAMP_ITEMS } from '../../core/city/streetProps';
import { macrossCity } from '../../core/city/levels';
import { lampGeometry, lampHeadGeometry } from './build';
import { lampChecks } from './lamps.checks';

describe('street lamps as instances (#386)', () => {
	it('the item is the shell lamp: its triangles and size are the constants core holds', () => {
		const g = lampGeometry();
		const bad: string[] = [];
		if (g.triangleCount !== PROCEDURAL_ITEMS[LAMP_ITEM].triangles)
			bad.push(`tris ${g.triangleCount}`);
		const lo = [Infinity, Infinity, Infinity],
			hi = [-Infinity, -Infinity, -Infinity];
		for (let i = 0; i < g.positions.length; i++) {
			lo[i % 3] = Math.min(lo[i % 3]!, g.positions[i]!);
			hi[i % 3] = Math.max(hi[i % 3]!, g.positions[i]!);
		}
		const size = itemSize(LAMP_ITEM);
		for (let k = 0; k < 3; k++)
			if (Math.abs(hi[k]! - lo[k]! - size[k]!) > 0.01) bad.push(`axis ${k}: ${hi[k]! - lo[k]!}`);
		expect(bad).toEqual([]);
		expect(itemTriangles(LAMP_ITEM)).toBe(g.triangleCount);
		expect(breakKindOf(LAMP_ITEM)).toBe('pole');
	});

	it("a pack lamp's farthest copy is the T-lamp's head, its triangles and size as core holds (#1045)", () => {
		const g = lampHeadGeometry();
		expect(g.triangleCount).toBe(PROCEDURAL_ITEMS[LAMP_HEAD].triangles);
		const lo = [Infinity, Infinity, Infinity],
			hi = [-Infinity, -Infinity, -Infinity];
		for (let i = 0; i < g.positions.length; i++) {
			lo[i % 3] = Math.min(lo[i % 3]!, g.positions[i]!);
			hi[i % 3] = Math.max(hi[i % 3]!, g.positions[i]!);
		}
		const size = itemSize(LAMP_HEAD);
		for (let k = 0; k < 3; k++) expect(hi[k]! - lo[k]!, `axis ${k}`).toBeCloseTo(size[k]!, 2);
	});

	it('every lamp of every pack breaks as a pole and stands as tall as the T-lamp (#1045)', () => {
		for (const item of LAMP_ITEMS) {
			expect(breakKindOf(item), item).toBe('pole');
			// The utility pole is taller: it carries its lamp on a 10.5 m pole.
			if (item !== 'jsprops/pole') expect(itemSize(item)[1], item).toBeCloseTo(7.5, 2);
		}
	});

	// Seed 29, the heaviest desktop city: its line is the tightest. Every seed and
	// power mode is in lamps.sweep.test.ts, which `npm run ci` and CI run (#472).
	lampChecks({ seeds: [29], budgets: [[29, false]] });

	it('topple away from the hit, the head and its arm with them', () => {
		const layout = macrossCity(5);
		const lamp = dressCity(layout, { lowPower: false }).find((p) => isLampItem(p.item))!;
		const b = new Breakables([lamp], { lowPower: false });
		const hit = { x: lamp.x - 3, y: lamp.y, z: lamp.z };
		expect(b.hit('stomp', hit, 0)).toBe(1);
		const s = b.stateOf(lamp)!;
		const m = new Float32Array(16);
		const bad: string[] = [];
		expect(writeBroken(m, 0, lamp, s, s.at + s.durMs * 1.2)).toBe(true);
		// Where the lamp's head (local 0, 7.2, 0) went, relative to its foot.
		const head = [0 * m[0]! + 7.2 * m[4]! + 0 * m[8]!, 7.2 * m[5]!, 7.2 * m[6]!];
		const away = (lamp.x - hit.x) * (m[4]! * 7.2) + (lamp.z - hit.z) * (m[6]! * 7.2);
		if (away <= 0) bad.push('fell toward the hit');
		// Down to about 45 degrees and leaning (#387): well below its 7.2 m, well above the ground.
		if (head[1]! > 6 || head[1]! < 3) bad.push(`head ${head[1]} up`);
		expect(progress(s, s.at + s.durMs)).toBeGreaterThanOrEqual(1);
		expect(bad).toEqual([]);
	});
});
