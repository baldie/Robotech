// A fallen building's alley pieces — downpipes, wall-run pipes, meter boxes,
// junction boxes and wall clutter — go with it and come back on reset (#3775).
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { alleysIn, CAN_ITEM, PIPE_PIECES, WALL_ITEMS, type Alley } from '../../core/city/alleys';
import type { Placement } from '../../core/city/dressing';
import { ITEM_SIZES, type ItemRef, type KitId } from '../../core/city/kits';
import { NO_TEARS } from '../../core/city/reliefRuin';
import { ALL_STAND, RUIN, type Hurt } from '../../core/city/ruin';
import type { Ruined } from '../../core/city/ruinSim';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { CITY_PROPS_SETTLED, type SettledTarget } from '../settle';
import { loadCityBiome, type CityBiome } from './biome';
import type { KitItems } from './kitView';

// Every kit item a unit box: what is checked is which alley placements are drawn.
vi.mock('./kitView', async (original) => ({
	...(await original<typeof import('./kitView')>()),
	loadKit: (scene: Scene, id: KitId): Promise<KitItems> => {
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const prefix = `${id}/`;
		const kit = new Map<
			ItemRef,
			{ parts: readonly { mesh: Mesh; map: RawTexture }[]; triangles: number }
		>();
		for (const key of Object.keys(ITEM_SIZES) as ItemRef[]) {
			if (!key.startsWith(prefix)) continue;
			const mesh: Mesh = CreateBox(key, { size: 1 }, scene);
			mesh.setEnabled(false);
			kit.set(key, { parts: [{ mesh, map }], triangles: 12 });
		}
		return Promise.resolve(kit);
	}
}));

interface Sent {
	readonly _thinInstanceDataStorage: { readonly matrixData: Float32Array };
}

describe('alley pipes and wall boxes when their building falls (#3775)', () => {
	let scene: Scene;
	let camera: FreeCamera;
	let city: CityBiome;
	let cityAlleys: Alley[];

	beforeAll(async () => {
		delete (globalThis as SettledTarget)[CITY_PROPS_SETTLED];
		scene = new Scene(new NullEngine());
		camera = new FreeCamera('eye', new Vector3(136.5, 7, -260), scene);
		scene.activeCamera = camera;
		camera.computeWorldMatrix();
		city = loadCityBiome(scene, '?cityseed=1', { lowPower: false, graze: defaultGrazeTuning });
		await vi.waitFor(() => expect((globalThis as SettledTarget)[CITY_PROPS_SETTLED]).toBe(true), {
			timeout: 25_000
		});
		cityAlleys = alleysIn(city.world, { lowPower: false });
	}, 30_000);

	afterAll(() => {
		scene.dispose();
	});

	beforeEach(() => {
		city.ruins!.reset();
	});

	/** Moves the camera to `p` so every piece beside it is within gather reach. */
	function lookAt(p: { x: number; y: number; z: number }) {
		camera.position.set(p.x, p.y + 4, p.z + 8);
		camera.computeWorldMatrix();
		scene.onBeforeRenderObservable.notifyObservers(scene);
	}

	/** Drawn `City props` instance origins matching any placement in `targets`. */
	function drawnOf(targets: readonly Placement[]): Placement[] {
		const byItem = new Map<ItemRef, Vector3[]>();
		for (const item of new Set(targets.map((p) => p.item))) {
			const mesh = scene.meshes.find((m) => m.name === `City props ${item} 0`) as Mesh | undefined;
			if (!mesh || !mesh.isEnabled() || mesh.thinInstanceCount === 0) {
				byItem.set(item, []);
				continue;
			}
			const sent = (mesh as unknown as Sent)._thinInstanceDataStorage.matrixData;
			byItem.set(
				item,
				Array.from({ length: mesh.thinInstanceCount }, (_, k) =>
					Vector3.FromArray(sent, k * 16 + 12)
				)
			);
		}
		return targets.filter((p) =>
			(byItem.get(p.item) ?? []).some((at) => Math.hypot(at.x - p.x, at.y - p.y, at.z - p.z) < 0.05)
		);
	}

	/** Brings building `id` down through `RuinKit.step`, as the game does. */
	function bringDown(id: number) {
		const hurt: Hurt = {
			hp: 0,
			level: 4,
			wound: true,
			rumbleAt: 0,
			fallAt: 4,
			settled: true,
			hits: []
		};
		const ruined: Ruined = {
			buildings: { ...ALL_STAND, hurt: { [id]: hurt } },
			tears: NO_TEARS,
			thrown: []
		};
		city.ruins!.step(ruined, { events: [{ kind: 'fall', building: id }] }, (4 + RUIN.sinkS) * 1000);
	}

	const piecesOf = (building: number) =>
		cityAlleys.filter((a) => a.building === building).flatMap((a) => a.pieces);

	it('hides building 394 downpipes and alley pieces on fall, leaves standing buildings and street bins, and restores all on reset', () => {
		const b394 = piecesOf(394);
		const pipes394 = b394.filter((p) => PIPE_PIECES.includes(p.item));
		expect(pipes394.length).toBeGreaterThan(0);

		const b76 = piecesOf(76);
		const wall76 = b76.filter((p) => WALL_ITEMS.includes(p.item) || PIPE_PIECES.includes(p.item));
		expect(wall76.length).toBeGreaterThan(0);

		// A street bin sharing the alley cans' item kind stays standing when 394 falls.
		const streetBin = city.sim.dressing.find((p) => p.item === CAN_ITEM)!;
		expect(streetBin).toBeDefined();

		// Standing: building 394's downpipes and clutter are drawn.
		lookAt(pipes394[0]!);
		expect(drawnOf(pipes394).length).toBeGreaterThan(0);
		expect(drawnOf(b394).length).toBeGreaterThan(0);

		// Bring building 394 down: its downpipes and alley pieces disappear immediately (no camera move).
		bringDown(394);
		expect(drawnOf(pipes394)).toEqual([]);
		expect(drawnOf(b394)).toEqual([]);

		// Another building (76) is still standing: its wall meters and pipes remain drawn.
		lookAt(wall76[0]!);
		expect(drawnOf(wall76).length).toBeGreaterThan(0);

		// Street bins (not owned by any building) stay drawn too.
		lookAt(streetBin);
		expect(drawnOf([streetBin])).toEqual([streetBin]);

		// Reset (new run) restores building 394's downpipes immediately without moving the camera.
		lookAt(pipes394[0]!);
		expect(drawnOf(pipes394)).toEqual([]);
		city.ruins!.reset();
		expect(drawnOf(pipes394).length).toBeGreaterThan(0);
		expect(drawnOf(b394).length).toBeGreaterThan(0);
	});

	it('hides building 76 meter boxes, junction boxes and wall-run pipes on fall and restores them on reset', () => {
		const b76 = piecesOf(76);
		const meters76 = b76.filter((p) => WALL_ITEMS.includes(p.item));
		const pipes76 = b76.filter((p) => PIPE_PIECES.includes(p.item));
		expect(meters76.length).toBeGreaterThan(0);
		expect(pipes76.length).toBeGreaterThan(0);

		const b394 = piecesOf(394);
		const pipes394 = b394.filter((p) => PIPE_PIECES.includes(p.item));

		lookAt(meters76[0]!);
		expect(drawnOf(meters76).length).toBeGreaterThan(0);
		expect(drawnOf(pipes76).length).toBeGreaterThan(0);

		bringDown(76);
		expect(drawnOf(meters76)).toEqual([]);
		expect(drawnOf(pipes76)).toEqual([]);
		expect(drawnOf(b76)).toEqual([]);

		// Building 394 is still standing.
		lookAt(pipes394[0]!);
		expect(drawnOf(pipes394).length).toBeGreaterThan(0);

		// Reset restores building 76's wall boxes and pipes immediately.
		lookAt(meters76[0]!);
		expect(drawnOf(meters76)).toEqual([]);
		city.ruins!.reset();
		expect(drawnOf(meters76).length).toBeGreaterThan(0);
		expect(drawnOf(pipes76).length).toBeGreaterThan(0);
	});
});
