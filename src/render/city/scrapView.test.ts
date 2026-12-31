// Scrap as it is drawn (#3438).
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import type { ItemRef } from '../../core/city/kits';
import type { ScrapShown } from '../../core/earth/scrapStep';
import type { KitItems } from './kitView';
import { createScrapView, SHINE, shineAt } from './scrapView';

const EYE = { x: 0, y: 1.6, z: 5 };
const car = (place: number, shines = true): ScrapShown => ({
	place,
	shines,
	part: { kind: 'car', x: place, y: 0.7, z: 0, yaw: 0, floor: 0 }
});

describe('the shine (#3438)', () => {
	it('crosses each part once every few seconds, neighbours out of step', () => {
		const lit = Array.from({ length: SHINE.everyMs / 10 }, (_, k) => shineAt(3, k * 10));
		expect(lit.filter((k) => k !== null)).toHaveLength(SHINE.crossMs / 10);
		expect(shineAt(3, 50)).toBe(shineAt(3, 50 + SHINE.everyMs));
		const starts = [0, 1, 2].map(
			(n) => (SHINE.everyMs - ((n * 1373) % SHINE.everyMs)) % SHINE.everyMs
		);
		expect(new Set(starts).size).toBe(3);
	});

	it('is on the part while there is one, and an emptied one has only its hole', () => {
		const scene = new Scene(new NullEngine());
		const view = createScrapView(scene);
		const on = () =>
			scene.meshes
				.filter((m) => m.isEnabled())
				.map((m) => m.name)
				.sort();
		view.frame([], [], 0, EYE);
		expect(on()).toEqual([]);
		view.frame([car(0)], [], SHINE.crossMs / 2, EYE);
		expect(on()).toEqual(['Scrap: engine', 'Scrap: hole', 'Scrap: shine']);
		view.frame([car(0)], [], SHINE.crossMs + 1, EYE);
		expect(on()).toEqual(['Scrap: engine', 'Scrap: hole']);
		view.frame([car(0, false)], [], SHINE.crossMs / 2, EYE);
		expect(on()).toEqual(['Scrap: hole']);
		view.dispose();
		expect(scene.meshes).toEqual([]);
	});

	it('is all there is of the last run’s Cyclone, whose own view draws it (#4018)', () => {
		const scene = new Scene(new NullEngine());
		const view = createScrapView(scene);
		const wreck: ScrapShown = { ...car(0), part: { ...car(0).part, kind: 'cyclone', up: true } };
		const on = () => scene.meshes.filter((m) => m.isEnabled()).map((m) => m.name);
		view.frame([wreck], [], SHINE.crossMs / 2, EYE);
		expect(on()).toEqual(['Scrap: shine']);
		view.frame([{ ...wreck, shines: false }], [], SHINE.crossMs / 2, EYE);
		expect(on()).toEqual([]);
		view.dispose();
	});

	it('draws the baked salvage kit shell and removable good part, hiding the good part when emptied (#3444)', () => {
		const scene = new Scene(new NullEngine());
		const stub = (ref: ItemRef) => {
			const mesh = CreateBox(ref, { size: 0.5 }, scene);
			mesh.setEnabled(false);
			return [ref, { parts: [{ mesh, map: null as never }], triangles: 12 }] as const;
		};
		const kit: KitItems = new Map([
			stub('salvage/car-hood'),
			stub('salvage/engine-block'),
			stub('salvage/server-blades'),
			stub('salvage/alpha-core')
		]);
		const view = createScrapView(scene, kit);
		const on = () =>
			scene.meshes
				.filter((m) => m.isEnabled())
				.map((m) => m.name)
				.sort();
		// Car shining: raised hood + engine block + shine band.
		view.frame([car(0, true)], [], SHINE.crossMs / 2, EYE);
		expect(on()).toEqual([
			'Scrap: salvage/car-hood',
			'Scrap: salvage/engine-block',
			'Scrap: shine'
		]);
		// Car emptied: raised hood remains, engine block is gone!
		view.frame([car(0, false)], [], SHINE.crossMs / 2, EYE);
		expect(on()).toEqual(['Scrap: salvage/car-hood']);
		// Standalone prop (server rack): blades shown while shining, gone when emptied.
		const srv = (shines: boolean): ScrapShown => ({
			place: 1,
			shines,
			part: { kind: 'server', x: 0, y: 1.15, z: 0, yaw: 0, floor: 0 }
		});
		view.frame([srv(true)], [], SHINE.crossMs + 1, EYE);
		expect(on()).toEqual(['Scrap: salvage/server-blades']);
		view.frame([srv(false)], [], SHINE.crossMs + 1, EYE);
		expect(on()).toEqual([]);
		view.dispose();
	});

	it('draws the near side of every kit part, wound as kitView winds them (#3444)', () => {
		const scene = new Scene(new NullEngine());
		// kitView's items wind the other way from Babylon's own boxes, their normals still outward.
		const wound = (ref: ItemRef) => {
			const mesh = CreateBox(ref, { size: 0.5 }, scene);
			const turned = [...mesh.getIndices()!];
			for (let i = 0; i < turned.length; i += 3)
				[turned[i + 1], turned[i + 2]] = [turned[i + 2]!, turned[i + 1]!];
			mesh.setIndices(turned);
			mesh.setEnabled(false);
			return [ref, { parts: [{ mesh, map: null as never }], triangles: 12 }] as const;
		};
		const view = createScrapView(
			scene,
			new Map([wound('salvage/car-hood'), wound('salvage/engine-block')])
		);
		/** The faces whose outside the material would cull. */
		const culled = (mesh: AbstractMesh) => {
			const m = mesh.material!;
			if (!m.backFaceCulling) return 0;
			const [P, N, I] = [
				mesh.getVerticesData('position')!,
				mesh.getVerticesData('normal')!,
				mesh.getIndices()!
			];
			const at = (from: ArrayLike<number>, i: number) => Vector3.FromArray(from, i * 3);
			let n = 0;
			for (let i = 0; i < I.length; i += 3) {
				const a = at(P, I[i]!);
				const over = at(P, I[i + 1]!)
					.subtract(a)
					.cross(at(P, I[i + 2]!).subtract(a));
				// In Babylon's left-handed frame a front face's cross product points in.
				if (over.dot(at(N, I[i]!)) > 0) n++;
			}
			return n;
		};
		const drawn = scene.meshes.filter((m) => m.name.startsWith('Scrap: ') && m.material);
		expect(drawn.map((m) => m.name)).toContain('Scrap: salvage/engine-block');
		expect(drawn.filter((m) => culled(m) > 0).map((m) => m.name)).toEqual([]);
		view.dispose();
	});
});
