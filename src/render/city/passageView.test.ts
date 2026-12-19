/**
 * The passage drawn without z-fighting (#1773, #2025's review): no two faces
 * of the passage, or of it and the hall's floor, lie in one plane over the
 * same ground. Before, the top step of every flight lay half over its landing
 * with the same top, step 0's bottom met the lower landing's, and a 5 cm strip
 * of the exit's floor lay on the hall's.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { BUNKER } from '../../core/city/bunker';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { citySim } from '../../core/city/simCity';
import type { SpacyPassage } from '../../core/city/spacyPassage';
import { createLift } from '../../core/spacy/lift';
import { FIGHT_GAP } from '../coplanar';
import { coplanarOverlaps } from './coplanar';
import { CITY_LOOK } from './looks';
import { passageModel, passageShown, stepBlocks } from './passageView';
import { createSpacyHangarView, floorModel } from './spacyHangarView';
import type { Geometry } from './supplyView';

const SEEDS = [1, 5] as const;

function hangars() {
	return SEEDS.flatMap((seed) => {
		const { layout } = citySim(`?cityseed=${seed}`, seed, {
			lowPower: false,
			graze: defaultGrazeTuning
		});
		return (layout.spacyHangars ?? []).flatMap((h) => {
			const p = (h as { passage?: SpacyPassage | null }).passage ?? null;
			return p ? [{ seed, layout, h, p }] : [];
		});
	});
}

const all = hangars();

function soup(gs: Geometry[]) {
	const positions: number[] = [];
	for (const g of gs) positions.push(...g.positions);
	const indices = Array.from({ length: positions.length / 3 }, (_, i) => i);
	return { positions, indices };
}

describe('the passage drawn, no face fighting another (#1773)', () => {
	it('has hangars with passages to check', () => {
		expect(all.length).toBeGreaterThan(1);
	});

	it('no step top lies on a landing top within its footprint', () => {
		const bad: string[] = [];
		for (const { seed, h, p } of all)
			for (const f of p.flights)
				for (const b of stepBlocks(f)) {
					const top = b.c[1] + b.h[1];
					for (const l of p.landings) {
						const over =
							Math.min(b.c[0] + b.h[0], l.x1) - Math.max(b.c[0] - b.h[0], l.x0) > 1e-4 &&
							Math.min(b.c[2] + b.h[2], l.z1) - Math.max(b.c[2] - b.h[2], l.z0) > 1e-4;
						if (over && Math.abs(top - l.y1) < FIGHT_GAP)
							bad.push(`seed ${seed} depot ${h.building}: step top ${top.toFixed(2)}`);
					}
				}
		expect(bad).toEqual([]);
	});

	it(
		'finds no coplanar overlap in the passage and the hall floor, every hangar on cities 1 and 5',
		{ timeout: 120_000 },
		() => {
			const bad: string[] = [];
			for (const { seed, layout, h, p } of all) {
				const { positions, indices } = soup([passageModel(layout, h, p), floorModel(h, [1, 1, 1])]);
				for (const o of coplanarOverlaps(positions, indices))
					bad.push(
						`seed ${seed} depot ${h.building}: ${o.area.toFixed(2)} m² at ${o.at.map((x) => x.toFixed(2)).join(',')}`
					);
			}
			expect(bad).toEqual([]);
		}
	);
});

describe('the passage door shows from the depot entrance and stairs (#2109)', () => {
	it('keeps the passage visible from the doorway, landing, and entrance stairs, off above the blockhouse', () => {
		for (const { layout, h, p } of all) {
			const b = layout.buildings[h.building]!.bunker!;
			const f = b.flight;
			const doorMid = { x: (b.door.a[0] + b.door.b[0]) / 2, z: (b.door.a[1] + b.door.b[1]) / 2 };
			const stairEye = (k: number) => ({
				x: f.to[0] + (f.from[0] - f.to[0]) * k,
				y: f.y1 + (f.y0 - f.y1) * k + 1.6,
				z: f.to[1] + (f.from[1] - f.to[1]) * k
			});
			expect(
				passageShown(p, h.ground, { ...doorMid, y: b.floor + 1.8 }),
				`depot ${h.building} at street door`
			).toBe(true);
			expect(passageShown(p, h.ground, stairEye(0)), `depot ${h.building} at stair head`).toBe(
				true
			);
			expect(passageShown(p, h.ground, stairEye(0.35)), `depot ${h.building} on stairs`).toBe(true);
			expect(passageShown(p, h.ground, stairEye(1)), `depot ${h.building} at stair foot`).toBe(
				true
			);
			expect(
				passageShown(p, h.ground, { ...doorMid, y: h.ground + BUNKER.houseHeight + 1 }),
				`depot ${h.building} over blockhouse`
			).toBe(false);
		}
	});

	it('enables the passage door mesh when viewing from the top of the entrance stairs', () => {
		const { layout, h } = all[0]!;
		const b = layout.buildings[h.building]!.bunker!;
		const engine = new NullEngine();
		const scene = new Scene(engine);
		const view = createSpacyHangarView(scene, h, CITY_LOOK, { models: false, layout });
		try {
			const eye = { x: b.flight.to[0], y: b.floor + 1.8, z: b.flight.to[1] };
			view.frame(createLift(), eye);
			expect(scene.getMeshByName('Hangar: passage door')!.isEnabled()).toBe(true);
			expect(scene.getMeshByName('Hangar: passage')!.isEnabled()).toBe(true);
			expect(scene.getMeshByName('Hangar: passage lamps')!.isEnabled()).toBe(true);
		} finally {
			view.dispose();
			scene.dispose();
			engine.dispose();
		}
	});
});
