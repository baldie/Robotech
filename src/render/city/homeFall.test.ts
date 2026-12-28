// A home of the Earth town comes down as every building does (#3547): its shell
// has nothing to sink, its windows being see-through, so its model shudders and
// goes into the ground itself, and is gone once it is rubble.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import type { ItemRef } from '../../core/city/kits';
import type { CityLayout } from '../../core/city/layout';
import { prefabPlacements } from '../../core/city/prefabs';
import { heightOf, rubbleShape, RUIN, sinkPose, type Hurt } from '../../core/city/ruin';
import type { Ruined, RuinStep } from '../../core/city/ruinSim';
import { cityLayout } from '../../core/city/simCity';
import { homesOf } from '../../core/earth/homes.checks';
import { townOf } from '../../core/earth/scout.checks';
import type { KitItems } from './kitView';
import { CITY_LOOK } from './looks';
import { createPrefabView } from './prefabView';
import { createRuinKit } from './ruinView';

// Every kit item a metre's box: what is asked is where each is drawn.
vi.mock('./kitView', async (original) => ({
	...(await original<typeof import('./kitView')>()),
	loadKit: (scene: Scene): Promise<KitItems> => {
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const source = (item: ItemRef) => {
			const mesh: Mesh = CreateBox(item, { size: 1 }, scene);
			mesh.setEnabled(false);
			return { parts: [{ mesh, map }], triangles: 12 };
		};
		const made = new Map<ItemRef, ReturnType<typeof source>>();
		return Promise.resolve({
			has: (item: ItemRef) => !item.endsWith('.far'),
			get: (item: ItemRef) => {
				if (!made.has(item)) made.set(item, source(item));
				return made.get(item);
			}
		} as unknown as KitItems);
	}
}));

const FELL = 4;
/** A mesh's instance matrices, as it was given them. */
interface Sent {
	readonly _thinInstanceDataStorage: { readonly matrixData: Float32Array };
}

async function cityWith(layout: CityLayout, id: number) {
	const scene = new Scene(new NullEngine());
	const { placement } = prefabPlacements(layout).find((p) => p.building === id)!;
	scene.activeCamera = new FreeCamera(
		'eye',
		new Vector3(placement.x, placement.y + 2, placement.z + 25),
		scene
	);
	scene.activeCamera.computeWorldMatrix();
	const prefabs = createPrefabView(scene, layout, CITY_LOOK, { lowPower: false });
	await prefabs.ready;
	const kit = createRuinKit(scene, layout, CITY_LOOK, {
		lowPower: false,
		city: { sink: () => null, fell: () => {}, reset: () => {} },
		glass: null,
		prefabs
	});
	const eye = () => scene.onBeforeRenderObservable.notifyObservers(scene);
	eye();
	const item = placement.item;
	/** Where the model of its kind is drawn now: each kind stands once in a town. */
	const drawn = () =>
		scene.meshes
			.filter((m) => m.name.includes(` ${item} `) && m.isEnabled())
			.flatMap((m) => {
				// The matrices as uploaded: Babylon's own reader keeps the first it read.
				const sent = (m as unknown as Sent)._thinInstanceDataStorage.matrixData;
				return Array.from({ length: (m as Mesh).thinInstanceCount }, (_, k) =>
					Vector3.FromArray(sent, k * 16 + 12)
				);
			});
	/** The run `t` seconds after it started to fall. */
	const at = (t: number, events: RuinStep['events'] = []) => {
		const hurt: Hurt = {
			hp: 0,
			level: 4,
			wound: true,
			rumbleAt: 0,
			fallAt: FELL,
			hits: [],
			...(t >= RUIN.sinkS ? { settled: true as const } : {})
		};
		const ruined: Ruined = {
			buildings: { hurt: { [id]: hurt }, pending: [] },
			tears: {} as Ruined['tears'],
			thrown: []
		};
		kit.step(ruined, { events }, (FELL + t) * 1000);
	};
	return { kit, placement, drawn, at, eye };
}

describe('a suburban home coming down (#3547)', () => {
	const { layout } = townOf(5).sim;
	const homes = homesOf(layout.buildings);

	it('shudders and sinks as the city’s buildings do, and is gone once it is rubble', async () => {
		const id = homes[0]!.building;
		const { kit, placement: p, drawn, at } = await cityWith(layout, id);
		expect(drawn()).toHaveLength(1);
		const [tall, seed] = [heightOf(layout.buildings[id]!), rubbleShape(layout, id).seed];
		for (const t of [0, 0.3, 1, 2, 3.4]) {
			at(t, t === 0 ? [{ kind: 'fall', building: id }] : []);
			const pose = sinkPose(t, tall, seed);
			expect(drawn(), `${t} s into its fall`).toHaveLength(1);
			const [m] = drawn();
			expect(m!.x).toBeCloseTo(p.x + pose.dx, 3);
			expect(m!.y).toBeCloseTo(p.y - pose.drop, 3);
			expect(m!.z).toBeCloseTo(p.z + pose.dz, 3);
		}
		at(RUIN.sinkS, [{ kind: 'settle', building: id }]);
		expect(drawn()).toHaveLength(0);
		// A new run: it stands where it stood.
		kit.reset();
		expect(drawn()).toHaveLength(1);
		expect(drawn()[0]!.y).toBeCloseTo(p.y, 3);
	});

	it('stands again whole when a new run starts while it is still sinking', async () => {
		const id = homes[0]!.building;
		const { kit, placement: p, drawn, at } = await cityWith(layout, id);
		at(0, [{ kind: 'fall', building: id }]);
		at(2);
		kit.reset();
		expect(drawn()).toHaveLength(1);
		expect(drawn()[0]!.y).toBeCloseTo(p.y, 3);
	});

	it('leaves a pre-built building whose stand-in sinks as it was: its model goes at once', async () => {
		const city = cityLayout('?cityseed=5', 5);
		const id = city.buildings.findIndex((b) => b.prefab);
		const { drawn, at } = await cityWith(city, id);
		expect(drawn()).toHaveLength(1);
		at(0, [{ kind: 'fall', building: id }]);
		expect(drawn()).toHaveLength(0);
	});
});
