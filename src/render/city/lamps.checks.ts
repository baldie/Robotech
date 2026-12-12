// The street-lamp checks that make whole cities (#386), shared by two test files
// (#472): lamps.test.ts runs them on seed 29, the heaviest desktop city, in
// ci:fast; lamps.sweep.test.ts on every seed and power mode, in `npm test`,
// `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { dressCity, shellLayout } from '../../core/city/dressing';
import { isTreeItem, itemTriangles, LAMP_ITEM } from '../../core/city/kits';
import { groundAt, macrossCity } from '../../core/city/levels';
import { groundTop } from '../../core/city/ground';
import type { CityLayout } from '../../core/city/layout';
import { buildCity, triangleCounts } from './build';

/** Where a lamp of the layout's stands: on the paving over its ground (#971 S6), or where it is (a roof). */
const standY = (layout: CityLayout, s: { x: number; y: number; z: number }) =>
	s.y === groundAt(layout, s.x, s.z) ? groundTop(layout, s.x, s.z) : s.y;

const total = (g: ReturnType<typeof buildCity>) =>
	Object.values(triangleCounts(g)).reduce((a, b) => a + b, 0);

/** A city a seed, made once: a layout takes a second or more. */
const made = new Map<number, CityLayout>();
const city = (seed: number) => {
	if (!made.has(seed)) made.set(seed, macrossCity(seed));
	return made.get(seed)!;
};

export interface LampChecks {
	/** The cities whose lamps are placed and compared with the shell's. */
	seeds: readonly number[];
	/** The cities, and power modes, whose triangle budget is held with every lamp in reach. */
	budgets: readonly (readonly [seed: number, lowPower: boolean])[];
}

/** Registers the lamp tests over `seeds` and `budgets`. */
export function lampChecks({ seeds, budgets }: LampChecks) {
	it('stand where the shell has them, heading and size alike; every other one on low power', () => {
		const bad: string[] = [];
		for (const seed of seeds)
			for (const lowPower of [false, true]) {
				const layout = city(seed);
				const lamps = layout.props.filter((p) => p.kind === 'lamp');
				const shellKept = lowPower ? lamps.filter((_, i) => i % 2 === 0) : lamps;
				const placed = dressCity(layout, { lowPower }).filter((p) => p.item === LAMP_ITEM);
				if (placed.length !== shellKept.length) bad.push(`${seed}/${lowPower}: count`);
				placed.forEach((p, i) => {
					const s = shellKept[i]!;
					if (
						p.x !== s.x ||
						p.y !== standY(layout, s) ||
						p.z !== s.z ||
						p.yaw !== s.yaw ||
						p.scale !== s.size
					)
						bad.push(`${seed}/${lowPower}: lamp ${i} differs`);
				});
			}
		expect(bad).toEqual([]);
	});

	it('the shell never bakes one, and placing them moves no other prop', () => {
		const bad: string[] = [];
		for (const seed of seeds) {
			const layout = city(seed);
			if (shellLayout(layout).props.some((p) => p.kind === 'lamp'))
				bad.push(`${seed}: shell kept a lamp`);
			const all = dressCity(layout, { lowPower: false });
			const lampsAt = all.findIndex((p) => p.item === LAMP_ITEM);
			// The lamps come after everything else, then the planters' trees: nothing before them moved.
			if (all.slice(lampsAt).some((p) => p.item !== LAMP_ITEM && !isTreeItem(p.item)))
				bad.push(`${seed}: something placed after the lamps`);
		}
		expect(bad).toEqual([]);
	});

	it('the city stays under 450k / 300k with them, and costs no more than the baked ones', () => {
		const rows: string[] = [];
		const bad: string[] = [];
		for (const [seed, lowPower] of budgets) {
			const layout = city(seed);
			const shell = total(buildCity(shellLayout(layout), { lowPower }));
			// The shell as it was before #412 (and #386 off): its lamps baked in.
			const baked = total(
				buildCity(
					{
						...layout,
						props: [...shellLayout(layout).props, ...layout.props.filter((p) => p.kind === 'lamp')]
					},
					{ lowPower }
				)
			);
			// Every lamp in reach at once: the most the instances can ever add.
			const lamps = dressCity(layout, { lowPower }).filter((p) => p.item === LAMP_ITEM);
			const worst = shell + lamps.length * itemTriangles(LAMP_ITEM);
			rows.push(
				`${seed} ${lowPower ? 'low' : 'desk'}: baked ${baked} -> ${shell} + ${lamps.length} lamps = ${worst}`
			);
			if (worst > baked) bad.push(`${rows.at(-1)} grew`);
			if (worst >= (lowPower ? 300_000 : 450_000)) bad.push(`${rows.at(-1)} over the line`);
		}
		expect(bad).toEqual([]);
		console.info(rows.join('\n'));
	});
}
