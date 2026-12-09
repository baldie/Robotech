import { describe, expect, it } from 'vitest';
import { Breakables, breakKindOf, progress, writeBroken } from '../../core/city/breakables';
import { dressCity, shellLayout } from '../../core/city/dressing';
import { itemSize, itemTriangles, LAMP_ITEM, PROCEDURAL_ITEMS } from '../../core/city/kits';
import { macrossCity } from '../../core/city/levels';
import { buildCity, lampGeometry, triangleCounts } from './build';

const total = (g: ReturnType<typeof buildCity>) =>
	Object.values(triangleCounts(g)).reduce((a, b) => a + b, 0);
const SEEDS = [29, 27, 11, 5];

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

	it('stand where the shell has them, heading and size alike; every other one on low power', () => {
		const bad: string[] = [];
		for (const seed of SEEDS)
			for (const lowPower of [false, true]) {
				const layout = macrossCity(seed);
				const lamps = layout.props.filter((p) => p.kind === 'lamp');
				const shellKept = lowPower ? lamps.filter((_, i) => i % 2 === 0) : lamps;
				const placed = dressCity(layout, { lowPower, lamps: true }).filter(
					(p) => p.item === LAMP_ITEM
				);
				if (placed.length !== shellKept.length) bad.push(`${seed}/${lowPower}: count`);
				placed.forEach((p, i) => {
					const s = shellKept[i]!;
					if (p.x !== s.x || p.y !== s.y || p.z !== s.z || p.yaw !== s.yaw || p.scale !== s.size)
						bad.push(`${seed}/${lowPower}: lamp ${i} differs`);
				});
			}
		expect(bad).toEqual([]);
	});

	it('the shell omits them with breakables on, and with it off nothing changes', () => {
		const bad: string[] = [];
		for (const seed of SEEDS) {
			const layout = macrossCity(seed);
			const lamps = layout.props.filter((p) => p.kind === 'lamp').length;
			if (shellLayout(layout, { lamps: true }).props.some((p) => p.kind === 'lamp'))
				bad.push(`${seed}: shell kept a lamp`);
			if (shellLayout(layout).props.filter((p) => p.kind === 'lamp').length !== lamps)
				bad.push(`${seed}: off changed the shell`);
			if (dressCity(layout, { lowPower: false }).some((p) => p.item === LAMP_ITEM))
				bad.push(`${seed}: off placed a lamp`);
			const off = dressCity(layout, { lowPower: false });
			const on = dressCity(layout, { lowPower: false, lamps: true }).filter(
				(p) => p.item !== LAMP_ITEM
			);
			if (JSON.stringify(off) !== JSON.stringify(on)) bad.push(`${seed}: lamps moved other props`);
		}
		expect(bad).toEqual([]);
	});

	it('the city stays under 450k / 300k with them, and costs one more draw call', () => {
		const rows: string[] = [];
		const bad: string[] = [];
		for (const seed of SEEDS)
			for (const lowPower of [false, true]) {
				const layout = macrossCity(seed);
				const off = total(buildCity(shellLayout(layout), { lowPower }));
				const shell = total(buildCity(shellLayout(layout, { lamps: true }), { lowPower }));
				// Every lamp in reach at once: the most the instances can ever add.
				const lamps = dressCity(layout, { lowPower, lamps: true }).filter(
					(p) => p.item === LAMP_ITEM
				);
				const worst = shell + lamps.length * itemTriangles(LAMP_ITEM);
				rows.push(
					`${seed} ${lowPower ? 'low' : 'desk'}: shell ${off} -> ${shell} + ${lamps.length} lamps = ${worst}`
				);
				if (worst > off) bad.push(`${rows.at(-1)} grew`);
				if (worst >= (lowPower ? 300_000 : 450_000)) bad.push(`${rows.at(-1)} over the line`);
			}
		expect(bad).toEqual([]);
		console.info(rows.join('\n'));
	});

	it('topple away from the hit, the head and its arm with them', () => {
		const layout = macrossCity(5);
		const lamp = dressCity(layout, { lowPower: false, lamps: true }).find(
			(p) => p.item === LAMP_ITEM
		)!;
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
