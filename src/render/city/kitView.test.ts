import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import type { ItemRef } from '../../core/city/kits';
import { interiorFor } from '../../core/city/interior';
import { townLayout } from '../../core/earth/town';
import { dayMapSteps, type DayMap } from './daylightView';
import { InstanceSet, instanceMatrix, placementMatrix, type KitItems } from './kitView';
import { CITY_LOOK } from './looks';

describe('instanceMatrix', () => {
	const place = (yaw: number, scale: number, stretch?: number) => {
		const out = new Float32Array(16);
		instanceMatrix(out, 0, 5, 1, -2, yaw, scale, stretch);
		return Matrix.FromArray(out);
	};

	it('turns, scales and moves an item', () => {
		const m = place(Math.PI / 2, 2);
		// Yaw π/2 takes +x to -z, +z to +x.
		const x = Vector3.TransformCoordinates(new Vector3(1, 0, 0), m);
		expect(x.x).toBeCloseTo(5);
		expect(x.y).toBeCloseTo(1);
		expect(x.z).toBeCloseTo(-4);
		const z = Vector3.TransformCoordinates(new Vector3(0, 0, 1), m);
		expect(z.x).toBeCloseTo(7);
		expect(z.z).toBeCloseTo(-2);
	});

	it('runs only the item’s own y up by its tall: a tower fin up its storeys (#1052)', () => {
		const out = new Float32Array(16);
		instanceMatrix(out, 0, 5, 1, -2, Math.PI / 2, 1, 2, 0, 30);
		const m = Matrix.FromArray(out);
		const y = Vector3.TransformCoordinates(new Vector3(0, 1, 0), m);
		expect(y.x).toBeCloseTo(5);
		expect(y.y).toBeCloseTo(31);
		expect(y.z).toBeCloseTo(-2);
		const x = Vector3.TransformCoordinates(new Vector3(1, 0, 0), m);
		expect(x.z).toBeCloseTo(-4);
		expect(x.y).toBeCloseTo(1);
		const tipped = new Float32Array(16);
		instanceMatrix(tipped, 0, 0, 0, 0, 0, 1, 1, Math.PI / 2, 3);
		// On its face, its top toward its front: its own y, 3 m long, now along +z.
		const t = Vector3.TransformCoordinates(new Vector3(0, 1, 0), Matrix.FromArray(tipped));
		expect(t.z).toBeCloseTo(3);
		expect(t.y).toBeCloseTo(0);
	});

	it('stretches only the item’s own x: a wall panel cut to its run (#417)', () => {
		const m = place(Math.PI / 2, 1, 3);
		const x = Vector3.TransformCoordinates(new Vector3(1, 0, 0), m);
		expect(x.x).toBeCloseTo(5);
		expect(x.z).toBeCloseTo(-5);
		const y = Vector3.TransformCoordinates(new Vector3(0, 1, 0), m);
		expect(y.y).toBeCloseTo(2);
		const z = Vector3.TransformCoordinates(new Vector3(0, 0, 1), m);
		expect(z.x).toBeCloseTo(6);
		expect(z.z).toBeCloseTo(-2);
	});

	it('lays a knocked-over piece on its front, its top toward where it faced (#531)', () => {
		const out = new Float32Array(16);
		// Facing +x (yaw π/2), tipped π/2, resting 0.25 m up on its depth.
		placementMatrix(out, 0, {
			item: 'office/chair',
			x: 5,
			y: 1,
			z: -2,
			yaw: Math.PI / 2,
			scale: 2,
			prop: -1,
			tip: Math.PI / 2,
			rise: 0.25
		});
		const m = Matrix.FromArray(out);
		const top = Vector3.TransformCoordinates(new Vector3(0, 1, 0), m);
		expect(top.x).toBeCloseTo(7);
		expect(top.y).toBeCloseTo(1.25);
		expect(top.z).toBeCloseTo(-2);
		// Its front now points down; its side stays its side.
		const front = Vector3.TransformCoordinates(new Vector3(0, 0, 1), m);
		expect(front.y).toBeCloseTo(-0.75);
		const side = Vector3.TransformCoordinates(new Vector3(1, 0, 0), m);
		expect(side.z).toBeCloseTo(-4);
		// Untipped, the same as before.
		const a = new Float32Array(16),
			b = new Float32Array(16);
		instanceMatrix(a, 0, 1, 2, 3, 0.4, 1.5, 1.2);
		instanceMatrix(b, 0, 1, 2, 3, 0.4, 1.5, 1.2, 0);
		expect([...a]).toEqual([...b]);
	});
});

describe('instanceMatrix rolled (#1280)', () => {
	it('stands a pipe’s own x upright at roll π/2: a downpipe up its wall', () => {
		const out = new Float32Array(16);
		// A 2 m straight stretched 3 times, scale 0.5: 3 m, turned to face +x.
		instanceMatrix(out, 0, 5, 1, -2, Math.PI / 2, 0.5, 3, 0, 1, Math.PI / 2);
		const m = Matrix.FromArray(out);
		const end = Vector3.TransformCoordinates(new Vector3(2, 0, 0), m);
		expect(end.x).toBeCloseTo(5);
		expect(end.y).toBeCloseTo(4);
		expect(end.z).toBeCloseTo(-2);
		// Its front still faces where it was turned.
		const front = Vector3.TransformCoordinates(new Vector3(0, 0, 1), m);
		expect(front.x).toBeCloseTo(5.5);
		expect(front.y).toBeCloseTo(1);
	});

	it('agrees with the unrolled matrix as the roll goes to nothing', () => {
		for (const [yaw, tip, stretch, tall] of [
			[0.4, 0, 1.2, 1],
			[2.1, Math.PI / 2, 1, 3],
			[-1, Math.PI, 2, 0.5]
		] as const) {
			const a = new Float32Array(16),
				b = new Float32Array(16);
			instanceMatrix(a, 0, 1, 2, 3, yaw, 1.5, stretch, tip, tall);
			instanceMatrix(b, 0, 1, 2, 3, yaw, 1.5, stretch, tip, tall, 1e-9);
			for (let i = 0; i < 16; i++) expect(b[i]).toBeCloseTo(a[i]!, 6);
		}
	});
});

describe('InstanceSet made again and again (#675)', () => {
	const setup = () => {
		const scene = new Scene(new NullEngine());
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const box = CreateBox('source', { size: 1 }, scene);
		box.setEnabled(false);
		const item = 'office/desk' as ItemRef;
		const sources: KitItems = new Map([
			[item, { parts: [{ mesh: box as Mesh, map }], triangles: 12 }]
		]);
		const make = () =>
			new InstanceSet(scene, sources, [{ item, x: 1, y: 0, z: 2, yaw: 0, scale: 1, prop: -1 }], {
				name: 'Test',
				look: CITY_LOOK,
				parent: null,
				reach: () => 100
			});
		return { scene, box, make };
	};

	it('shares one material between sets of the same settings, and frees it with the last', () => {
		const { scene, make } = setup();
		const before = scene.materials.length;
		const a = make();
		const b = make();
		expect(scene.materials.length).toBe(before + 1);
		a.dispose();
		expect(scene.materials.length).toBe(before + 1);
		b.dispose();
		expect(scene.materials.length).toBe(before);
		make();
		expect(scene.materials.length).toBe(before + 1);
	});

	it('draws the source’s own geometry, shared, as a clone would', () => {
		const { scene, box, make } = setup();
		make().updateFixed(new Vector3(0, 0, 0));
		const drawn = scene.meshes.filter((m) => m !== box && m.isEnabled());
		expect(drawn).toHaveLength(1);
		expect((drawn[0] as Mesh).geometry).toBe(box.geometry);
		expect((drawn[0] as Mesh).thinInstanceCount).toBe(1);
	});

	it('filled lazily, makes an item’s meshes when it is first placed, and draws the same (#3095)', () => {
		const { scene, box } = setup();
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const items = ['office/desk', 'office/chair', 'office/lamp'] as ItemRef[];
		const sources: KitItems = new Map(
			items.map((item) => {
				const mesh = box.clone(item);
				mesh.makeGeometryUnique();
				return [item, { parts: [{ mesh, map }], triangles: 12 }] as const;
			})
		);
		const at = (item: ItemRef, x: number) => ({
			item,
			x,
			y: 0,
			z: 2,
			yaw: 0,
			scale: 1,
			prop: -1
		});
		const catalogue = items.map((item) => at(item, 0));
		const options = {
			name: 'Test',
			look: CITY_LOOK,
			parent: null,
			reach: () => 100,
			shadow: 'interior-only'
		} as const;
		const own = scene.meshes.length;
		const lazy = new InstanceSet(scene, sources, catalogue, { ...options, lazy: true });
		expect(scene.meshes.length).toBe(own);
		// Nothing placed, nothing made.
		lazy.replace([]);
		expect(scene.meshes.length).toBe(own);
		const eye = new Vector3(3, 1, 0);
		lazy.setEye(eye);
		const floor = [at(items[2]!, 1), at(items[0]!, 2), at(items[0]!, 3)];
		lazy.replace(floor);
		lazy.updateFixed(eye);
		expect(scene.meshes.length).toBe(own + 2);
		const drawn = (set: InstanceSet) =>
			set
				.meshes()
				.filter((m) => m.isEnabled())
				.map((m) => [
					m.name,
					m.thinInstanceCount,
					m.thinInstanceGetWorldMatrices().map((w) => [...w.m])
				]);
		const eager = new InstanceSet(scene, sources, catalogue, options);
		eager.replace(floor);
		eager.updateFixed(eye);
		// Made one item a call ahead of `replace` (#3162): the same, and `replace` makes nothing.
		const ahead = new InstanceSet(scene, sources, catalogue, { ...options, lazy: true });
		const before = scene.meshes.length;
		expect(ahead.makeNext(floor)).toBe(true);
		expect(scene.meshes.length).toBe(before + 1);
		expect(ahead.makeNext(floor)).toBe(true);
		expect(ahead.makeNext(floor)).toBe(false);
		expect(drawn(ahead)).toEqual([]);
		ahead.replace(floor);
		expect(scene.meshes.length).toBe(before + 2);
		ahead.updateFixed(eye);
		expect(drawn(ahead)).toEqual(drawn(eager));
		// The same pieces, in the same order, in the same places.
		expect(drawn(lazy)).toEqual(drawn(eager));
		expect(drawn(lazy)).toHaveLength(2);
		// The next floor brings the rest; coming back makes nothing more.
		lazy.replace([at(items[1]!, 4)]);
		lazy.updateFixed(eye);
		expect(drawn(lazy).map(([name]) => name)).toEqual(['Test office/chair 0']);
		const made = scene.meshes.length;
		lazy.replace(floor);
		lazy.updateFixed(eye);
		expect(scene.meshes.length).toBe(made);
		expect(drawn(lazy)).toEqual(drawn(eager));
	});

	it('a stand-in two items share gets its own buffers in each (#1044)', () => {
		const { scene, box } = setup();
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const hull = CreateBox('hull', { size: 1 }, scene);
		hull.setEnabled(false);
		const shut = 'office/desk' as ItemRef;
		const open = 'office/chair' as ItemRef;
		const far = 'office/lamp' as ItemRef;
		const sources: KitItems = new Map([
			[shut, { parts: [{ mesh: box as Mesh, map }], triangles: 12 }],
			[open, { parts: [{ mesh: box as Mesh, map }], triangles: 12 }],
			[far, { parts: [{ mesh: hull as Mesh, map }], triangles: 12 }]
		]);
		const at = (item: ItemRef, x: number) => ({ item, x, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 });
		// Three shut, one open: the far hull draws 3 in one group and 1 in the other.
		new InstanceSet(scene, sources, [at(shut, 300), at(shut, 310), at(shut, 320), at(open, 330)], {
			name: 'Test',
			look: CITY_LOOK,
			parent: null,
			reach: () => 50,
			standIns: () => [{ item: far, reach: 1000, near: 50 }]
		}).updateFixed(new Vector3(0, 0, 0));
		const hulls = scene.meshes.filter(
			(m) => m !== hull && m.isEnabled() && m.name.includes(far)
		) as Mesh[];
		expect(hulls.map((m) => m.thinInstanceCount).sort()).toEqual([1, 3]);
		expect(hulls[0]!.geometry).not.toBe(hulls[1]!.geometry);
	});

	it('two sets of one item at once each draw their own instances, either disposed first (#1251)', () => {
		const { scene, box, make } = setup();
		const eye = new Vector3(0, 0, 0);
		/** A set's drawn mesh: does the geometry it draws hold its own live matrices? */
		const drawsOwn = (m: Mesh) => {
			const world = m.getVertexBuffer('world0')?.getWrapperBuffer();
			const own = (m as unknown as { _thinInstanceDataStorage: { matrixBuffer: unknown } })
				._thinInstanceDataStorage.matrixBuffer;
			return !!world && world === own && world.getBuffer() !== null;
		};
		const meshesOf = (before: Set<unknown>) =>
			scene.meshes.filter((m) => m !== box && !before.has(m)) as Mesh[];
		// A building's offices, then the next one's while the first is still up.
		const a = make();
		const [inA] = meshesOf(new Set());
		const b = make();
		const [inB] = meshesOf(new Set([inA]));
		a.updateFixed(eye);
		b.updateFixed(eye);
		expect(inA!.geometry).not.toBe(inB!.geometry);
		expect(drawsOwn(inA!)).toBe(true);
		expect(drawsOwn(inB!)).toBe(true);
		// The first one's list outgrows its buffer: it must not take the second's place.
		const two = [1, 2].map((x) => ({
			item: 'office/desk' as ItemRef,
			x,
			y: 0,
			z: 0,
			yaw: 0,
			scale: 1,
			prop: -1
		}));
		a.replace(two);
		a.updateFixed(eye);
		expect(drawsOwn(inB!)).toBe(true);
		// The first one goes: the second still draws.
		a.dispose();
		expect(drawsOwn(inB!)).toBe(true);
		expect(inB!.thinInstanceCount).toBe(1);
		// A third, made after the first went: shares the kit's geometry again, the second unharmed.
		const c = make();
		const [inC] = meshesOf(new Set([inB]));
		c.updateFixed(eye);
		expect(inC!.geometry).toBe(box.geometry);
		expect(drawsOwn(inC!)).toBe(true);
		b.dispose();
		expect(drawsOwn(inC!)).toBe(true);
	});

	it('draws a glass part blended, writing no depth, and the rest of the item opaque (#1081)', () => {
		const { scene, box } = setup();
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const pane = CreateBox('pane', { size: 1 }, scene);
		pane.setEnabled(false);
		const car = 'rivercars/sedan' as ItemRef;
		const sources: KitItems = new Map([
			[
				car,
				{
					parts: [
						{ mesh: box as Mesh, map },
						{ mesh: pane as Mesh, map, glass: true }
					],
					triangles: 24
				}
			]
		]);
		new InstanceSet(scene, sources, [{ item: car, x: 1, y: 0, z: 2, yaw: 0, scale: 1, prop: -1 }], {
			name: 'Glass',
			look: CITY_LOOK,
			parent: null,
			reach: () => 100
		}).updateFixed(new Vector3(0, 0, 0));
		const drawn = scene.meshes.filter((m) => m.isEnabled() && m.name.startsWith('Glass'));
		expect(drawn).toHaveLength(2);
		const [body, glass] = drawn.map((m) => m.material!);
		expect(body!.needAlphaBlending()).toBe(false);
		expect(glass!.needAlphaBlending()).toBe(true);
		expect(glass!.disableDepthWrite).toBe(true);
		expect(body!.disableDepthWrite).toBe(false);
		expect(glass).not.toBe(body);
	});

	it('frees a shared material when one set has several items sharing it (#3686)', () => {
		const { scene, box } = setup();
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const items = ['rooms/sofa', 'rooms/armchair', 'rooms/sill'] as ItemRef[];
		const sources: KitItems = new Map(
			items.map((item) => {
				const mesh = box.clone(item);
				mesh.makeGeometryUnique();
				mesh.setEnabled(false);
				return [item, { parts: [{ mesh, map }], triangles: 12 }] as const;
			})
		);
		const placements = items.map((item, i) => ({
			item,
			x: i * 2,
			y: 0,
			z: 0,
			yaw: 0,
			scale: 1,
			prop: -1
		}));
		const before = scene.materials.length;
		const set = new InstanceSet(scene, sources, placements, {
			name: 'Offices',
			look: CITY_LOOK,
			parent: null,
			reach: () => 400,
			shadow: 'interior-only'
		});
		// All three items share one material.
		expect(scene.materials.length).toBe(before + 1);
		set.dispose();
		// Disposing the set releases every part's claim on that material, not just one.
		expect(scene.materials.length).toBe(before);
	});

	it('rebinds every item of an abandoned home to the new daylight map after leaving and re-entering (#3686)', () => {
		const { scene, box } = setup();
		const white = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const paperTex = RawTexture.CreateRGBATexture(
			new Uint8Array([255, 255, 255, 255]),
			1,
			1,
			scene
		);
		const items: readonly (readonly [ItemRef, RawTexture])[] = [
			['rooms/sofa', white],
			['rooms/armchair', white],
			['rooms/sill', white],
			['rooms/floor-wood', white],
			['rooms/floor-tiles', white],
			['office/paper', paperTex]
		];
		const sources: KitItems = new Map(
			items.map(([item, map]) => {
				const mesh = box.clone(item);
				mesh.makeGeometryUnique();
				mesh.setEnabled(false);
				return [item, { parts: [{ mesh, map }], triangles: 12 }] as const;
			})
		);
		const placements = items.map(([item], i) => ({
			item,
			x: i,
			y: 0,
			z: 0,
			yaw: 0,
			scale: 1,
			prop: -1
		}));
		const house = interiorFor(townLayout(5), 0);
		const makeDay = (): DayMap => {
			const steps = dayMapSteps(scene, house);
			for (;;) {
				const r = steps.next();
				if (r.done) return r.value!;
			}
		};
		const makeSet = (day: DayMap) =>
			new InstanceSet(scene, sources, placements, {
				name: 'Offices',
				look: CITY_LOOK,
				parent: null,
				reach: (item) =>
					item === 'office/paper' ? 24 : item.startsWith('rooms/floor-') ? 38 : 400,
				charrable: () => true,
				shadow: 'interior-only',
				day
			});

		// First visit, then leaving far enough that the house's furniture and daylight map are disposed.
		const day1 = makeDay();
		const set1 = makeSet(day1);
		set1.updateFixed(new Vector3(0, 0, 0));
		const dayMapOf = (mesh: Mesh) => {
			const mat = mesh.material as unknown as {
				_textures?: Record<string, { _texture: unknown }>;
			};
			return mat._textures?.['dayMap'];
		};
		const day1Tex = dayMapOf(set1.meshes()[0]!);
		expect(day1Tex).toBeDefined();
		expect(day1Tex!._texture).not.toBeNull();
		set1.dispose();
		day1.dispose();
		expect(day1Tex!._texture).toBeNull();

		// Re-entering the same house: a fresh daylight map and fresh set.
		const day2 = makeDay();
		const set2 = makeSet(day2);
		set2.updateFixed(new Vector3(0, 0, 0));
		for (const mesh of set2.meshes()) {
			const dayMap = dayMapOf(mesh);
			expect(dayMap, `${mesh.name} has a dayMap`).toBeDefined();
			expect(dayMap, `${mesh.name} does not reuse the disposed dayMap`).not.toBe(day1Tex);
			expect(dayMap!._texture, `${mesh.name}'s dayMap GPU texture is live`).not.toBeNull();
		}
		set2.dispose();
		day2.dispose();
	});
});
