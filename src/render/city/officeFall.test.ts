// The corporate office's rooftop AC cluster (#3444) is drawn while the office
// stands, goes as it falls, and is back on a new run.
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { expect, it, vi } from 'vitest';
import { ITEM_SIZES, type ItemRef, type KitId } from '../../core/city/kits';
import { NO_TEARS } from '../../core/city/reliefRuin';
import { ALL_STAND, RUIN, type Hurt } from '../../core/city/ruin';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { CITY_PROPS_SETTLED, type SettledTarget } from '../settle';
import { loadCityBiome } from './biome';
import type { KitItems } from './kitView';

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

it("draws the office's rooftop AC only while the office stands (#3444)", async () => {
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
	const ac = city.sim.dressing.find((p) => p.item === 'salvage/ac-group')!;
	camera.position.set(ac.x, ac.y + 4, ac.z + 8);
	camera.computeWorldMatrix();
	scene.onBeforeRenderObservable.notifyObservers(scene);
	const drawn = () => {
		const mesh = scene.meshes.find((m) => m.name === `City props ${ac.item} 0`) as Mesh | undefined;
		return mesh?.isEnabled() ? mesh.thinInstanceCount : 0;
	};
	expect(drawn()).toBe(1);

	const id = city.layout.officeStair!.building;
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
	expect(drawn()).toBe(0);
	city.ruins!.reset();
	expect(drawn()).toBe(1);
	scene.dispose();
}, 60_000);
