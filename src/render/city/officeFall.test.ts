// What stands in a building of the Earth town, the office's rooftop AC cluster
// (#3444) and all there is in a ruin (#4410), is drawn while the building stands,
// goes as it falls, and is back on a new run.
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { expect, it, vi } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import { ITEM_SIZES, type ItemRef, type KitId } from '../../core/city/kits';
import { NO_TEARS } from '../../core/city/reliefRuin';
import { ALL_STAND, RUIN, type Hurt } from '../../core/city/ruin';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { isRuinId } from '../../core/earth/ruinPlans';
import { CITY_PROPS_SETTLED, type SettledTarget } from '../settle';
import { loadCityBiome } from './biome';
import type { KitItems } from './kitView';

/** A mesh's instance matrices, as it was given them. */
interface Sent {
	readonly _thinInstanceDataStorage: { readonly matrixData: Float32Array };
}

// Every kit item a unit box: what is checked is which are drawn.
vi.mock('./kitView', async (original) => ({
	...(await original<typeof import('./kitView')>()),
	loadKit: (scene: Scene, id: KitId): Promise<KitItems> => {
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const items = (Object.keys(ITEM_SIZES) as ItemRef[]).filter((k) => k.startsWith(`${id}/`));
		return Promise.resolve(
			new Map(
				items.map((key) => {
					const mesh: Mesh = CreateBox(key, { size: 1 }, scene);
					mesh.setEnabled(false);
					return [key, { parts: [{ mesh, map }], triangles: 12 }] as const;
				})
			)
		);
	}
}));

it('draws what stands in a building only while that stands: an office AC (#3444), and all in a ruin (#4410)', async () => {
	delete (globalThis as SettledTarget)[CITY_PROPS_SETTLED];
	const scene = new Scene(new NullEngine());
	const camera = new FreeCamera('eye', Vector3.Zero(), scene);
	scene.activeCamera = camera;
	const city = loadCityBiome(scene, '?cityseed=5&biome=earth', {
		lowPower: false,
		graze: defaultGrazeTuning
	});
	await vi.waitFor(() => expect((globalThis as SettledTarget)[CITY_PROPS_SETTLED]).toBe(true), {
		timeout: 25_000
	});
	/** Whether prop `p` is drawn within a metre of where it was put. */
	const drawn = (p: Placement) =>
		scene.meshes.some((m) => {
			if (m.name !== `City props ${p.item} 0` || !m.isEnabled()) return false;
			const sent = (m as unknown as Sent)._thinInstanceDataStorage.matrixData;
			return Array.from({ length: (m as Mesh).thinInstanceCount }, (_, k) =>
				Vector3.FromArray(sent, k * 16 + 12)
			).some((at) => Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z) < 1);
		});
	const { buildings, officeStair } = city.layout;
	const hosts = buildings.flatMap((b, id) =>
		id === officeStair!.building || isRuinId(b.prefab?.id ?? '') ? [id] : []
	);
	const seen = new Set<string>();
	for (const id of hosts) {
		const { x0, x1, z0, z1 } = buildings[id]!.lot;
		const on = city.sim.dressing.filter(
			(p) => p.solid && p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1
		);
		if (!on.length) continue;
		camera.position.set((x0 + x1) / 2, 12, z1 + 4);
		camera.computeWorldMatrix(true);
		scene.onBeforeRenderObservable.notifyObservers(scene);
		for (const p of on) expect(drawn(p), `${p.item} while ${id} stands`).toBe(true);
		const hurt: Hurt = {
			hp: 0,
			level: 4,
			wound: true,
			rumbleAt: 0,
			fallAt: RUIN.rumbleS,
			settled: true,
			hits: []
		};
		city.ruins!.step(
			{ buildings: { ...ALL_STAND, hurt: { [id]: hurt } }, tears: NO_TEARS, thrown: [] },
			{ events: [{ kind: 'fall', building: id }] },
			(RUIN.rumbleS + RUIN.sinkS) * 1000
		);
		for (const p of on) expect(drawn(p), `${p.item} once ${id} is down`).toBe(false);
		city.ruins!.reset();
		for (const p of on) expect(drawn(p), `${p.item} on a new run`).toBe(true);
		for (const p of on) seen.add(p.item);
	}
	expect([...seen].sort()).toEqual([
		'office/copier',
		'salvage/ac-group',
		'salvage/air-station',
		'salvage/forklift',
		'salvage/fuel-pump',
		'salvage/fuel-pump-open',
		'salvage/radio-table'
	]);
	scene.dispose();
}, 60_000);
