// The vines on a standing ruin of the Earth town go down with it (#3407): they
// sink as its walls do, and none is left in the air over its rubble.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import { dressCity } from '../../core/city/dressing';
import type { ItemRef } from '../../core/city/kits';
import { heightOf, rubbleShape, RUIN, sinkPose, type Hurt } from '../../core/city/ruin';
import type { Ruined, RuinStep } from '../../core/city/ruinSim';
import { townLayout } from '../../core/earth/town';
import type { KitItems } from './kitView';
import { CITY_LOOK } from './looks';
import { createCityProps } from './props';
import { createRuinKit } from './ruinView';

// Every kit item a metre's box: what is asked is where each is drawn.
vi.mock('./kitView', async (original) => ({
	...(await original<typeof import('./kitView')>()),
	loadKit: (scene: Scene): Promise<KitItems> => {
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const mesh = CreateBox('box', { size: 1 }, scene);
		mesh.setEnabled(false);
		return Promise.resolve(
			new Map([['nature/vine' as ItemRef, { parts: [{ mesh, map }], triangles: 12 }]]) as KitItems
		);
	}
}));

const FELL = 4;
/** A mesh's instance matrices, as it was given them. */
interface Sent {
	readonly _thinInstanceDataStorage: { readonly matrixData: Float32Array };
}

const layout = townLayout(5);
const vines = dressCity(layout, { lowPower: false }).filter((p) => p.item === 'nature/vine');

async function townWith(id: number) {
	const mine = vines.filter((p) => p.hungOn === id);
	const scene = new Scene(new NullEngine());
	scene.activeCamera = new FreeCamera('eye', new Vector3(mine[0]!.x, 2, mine[0]!.z + 25), scene);
	scene.activeCamera.computeWorldMatrix();
	const props = createCityProps(scene, layout, {
		lowPower: false,
		look: CITY_LOOK,
		dressing: vines
	});
	await props.ready;
	const kit = createRuinKit(scene, layout, CITY_LOOK, {
		lowPower: false,
		city: { sink: () => null, fell: () => {}, reset: () => {} },
		glass: null,
		hung: props.hung
	});
	scene.onBeforeRenderObservable.notifyObservers(scene);
	/** Where every vine near the eye is drawn. */
	const drawn = () =>
		scene.meshes
			.filter((m) => m.name.includes(' nature/vine ') && m.isEnabled())
			.flatMap((m) => {
				const sent = (m as unknown as Sent)._thinInstanceDataStorage.matrixData;
				return Array.from({ length: (m as Mesh).thinInstanceCount }, (_, k) =>
					Vector3.FromArray(sent, k * 16 + 12)
				);
			});
	/** The vines drawn within `within` m on plan of where one of this building's hung. */
	const here = (within = 0.5) =>
		drawn().filter((m) => mine.some((p) => Math.hypot(m.x - p.x, m.z - p.z) < within));
	/** The run `t` seconds after the building started to fall. */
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
	return { kit, mine, drawn, here, at };
}

describe('a vined ruin coming down (#3407)', () => {
	const shop = layout.buildings.findIndex((b) => b.prefab?.id === 'ruin-shop');

	it('takes its vines with it, and no other ruin’s', async () => {
		const { kit, mine, drawn, here, at } = await townWith(shop);
		expect(mine.length).toBeGreaterThan(1);
		expect(here()).toHaveLength(mine.length);
		const others = drawn().length - mine.length;
		const [tall, seed] = [heightOf(layout.buildings[shop]!), rubbleShape(layout, shop).seed];
		for (const t of [0, 1, 2, 3.4]) {
			at(t, t === 0 ? [{ kind: 'fall', building: shop }] : []);
			const pose = sinkPose(t, tall, seed);
			for (const p of mine)
				expect(
					drawn().some(
						(m) =>
							Math.abs(m.x - p.x - pose.dx) < 1e-3 &&
							Math.abs(m.y - p.y + pose.drop) < 1e-3 &&
							Math.abs(m.z - p.z - pose.dz) < 1e-3
					),
					`${t} s into its fall`
				).toBe(true);
		}
		at(RUIN.sinkS, [{ kind: 'settle', building: shop }]);
		expect(here()).toHaveLength(0);
		expect(drawn()).toHaveLength(others);
		// A new run: they hang where they hung.
		kit.reset();
		expect(here(0.001)).toHaveLength(mine.length);
	});

	it('hangs them whole again when a new run starts while it is still sinking', async () => {
		const { kit, mine, drawn, at } = await townWith(shop);
		at(0, [{ kind: 'fall', building: shop }]);
		at(2);
		kit.reset();
		for (const p of mine)
			expect(drawn().some((m) => Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) < 1e-3)).toBe(true);
	});
});
