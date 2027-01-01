// The driven car's shadow follows its outline (#2766): it casts in a fine map
// of its own, not in the cascades, whose phone texel is 45 cm.
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Bone } from '@babylonjs/core/Bones/bone';
import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/layout';
import type { Placement } from '../../core/city/dressing';
import {
	addRemoteCaster,
	carCaster,
	setCarCaster,
	setPilotCaster,
	setPlayerFocus
} from '../casters';
import { precompile } from '../precompile';
import { castShadow } from '../shadowPolicy';
import { createArmourPanels } from './armourPanels';
import type { SalvoPose } from './armourSalvo';
import { carSquare } from './carSquare';
import { createDrivenCaster } from './drivenCaster';
import { instanceMatrix, InstanceSet, type KitItems } from './kitView';
import { CITY_LOOK } from './looks';
import { lightMatrix } from './shadowMath';
import { createShadowRig } from './shadowRig';

const VAN = 'rivercars/van';
const placement: Placement = { item: VAN, x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 };
const SIZE = { width: 2, height: 2.2, depth: 5 };

function setup(lowPower: boolean) {
	const engine = new NullEngine();
	// NullEngine calls itself WebGL 1, which gets no maps.
	Object.defineProperty(engine, 'version', { get: () => 2 });
	const scene = new Scene(engine);
	scene.activeCamera = new FreeCamera('eye', new Vector3(0, 3, -8), scene);
	const rig = createShadowRig(scene, cityLayout(5), { lowPower, look: CITY_LOOK });
	const map = RawTexture.CreateRGBATexture(new Uint8Array(4).fill(255), 1, 1, scene);
	const box = CreateBox(VAN, SIZE, scene);
	box.setEnabled(false);
	const kit: KitItems = new Map([[VAN, { parts: [{ mesh: box as Mesh, map }], triangles: 12 }]]);
	const at = { x: 12, z: -30, heading: 0.4 };
	const pose = (_p: Placement, out: Float32Array, i: number) => {
		instanceMatrix(out, i, at.x, 1.1, at.z, at.heading, 1, 1, 0.02, 1, 0.05);
		return true;
	};
	const focus = () => setPlayerFocus(scene, { x: at.x, y: 0, z: at.z });
	focus();
	return { scene, rig, kit, at, pose, focus, caster: createDrivenCaster(scene) };
}

describe('the driven car’s own shadow map (#2766)', () => {
	for (const lowPower of [false, true])
		it(`draws the car at under 2 cm a texel, in the slot the pilot left (${lowPower ? 'phone' : 'desktop'})`, () => {
			const { scene, rig, kit, at, pose, focus, caster } = setup(lowPower);
			const road = new ShaderMaterial('road', scene, { vertexSource: '', fragmentSource: '' }, {});
			rig.receive(road, 'city');
			const reads = () => road['_textures']['shadowMap2']!.name;
			scene.render();
			expect(rig.stats().car.on).toBe(false);
			expect(reads()).toBe('City shadow pilot');

			expect(caster.frame(kit, placement, pose)).toBe(true);
			scene.render();
			const { on, texel } = rig.stats().car;
			expect(on).toBe(true);
			expect(texel).toBeLessThan(0.02);
			expect(reads()).toBe('City shadow car');

			// Turning never changes the texel, so the outline keeps its size.
			at.heading = 1.3;
			caster.frame(kit, placement, pose);
			scene.render();
			expect(rig.stats().car.texel).toBeCloseTo(texel, 5);

			// Driven on: drawn again. Stopped: kept.
			const passes = () => rig.stats().car.passes;
			for (let i = 0; i < 4; i++) scene.render();
			const still = passes();
			scene.render();
			expect(passes()).toBe(still);
			at.x += 0.3;
			focus();
			caster.frame(kit, placement, pose);
			scene.render();
			expect(passes()).toBeGreaterThan(still);

			// Out of the car: the slot is the pilots' again.
			expect(caster.frame(kit, null, pose)).toBe(false);
			expect(carCaster(scene)).toBeNull();
			scene.render();
			expect(rig.stats().car.on).toBe(false);
			rig.dispose();
			scene.dispose();
		});

	it('casts in the shader the buildings’ hulls already have, however the car is painted (#4186)', () => {
		const { scene, rig, kit, pose, caster } = setup(true);
		// A kit car carries its paint slots as vertex colours.
		const body = kit.get(VAN)!.parts[0]!.mesh;
		body.setVerticesData('color', new Float32Array(body.getTotalVertices() * 4).fill(1), false, 4);
		scene.render();
		scene.render();
		const shaders = () =>
			Object.keys(
				(scene.getEngine() as unknown as { _compiledEffects: Record<string, unknown> })
					._compiledEffects
			);
		const made = shaders();
		caster.frame(kit, placement, pose);
		scene.render();
		scene.render();
		expect(rig.stats().car.passes).toBeGreaterThan(0);
		expect(shaders().filter((s) => !made.includes(s))).toEqual([]);
		rig.dispose();
		scene.dispose();
	});

	it('casts the armour’s missile panels in a shader made behind the card, painted as they are (#4416)', async () => {
		const { scene, rig, at } = setup(true);
		const pack = new TransformNode('pack', scene);
		pack.position.set(at.x, 1, at.z);
		// Shut until the first salvo, as in play, when the card readies the shaders.
		const panels = createArmourPanels(scene, pack, { x: 0, y: 1, z: 0 });
		expect(panels.mesh.isVerticesDataPresent('color')).toBe(true);
		precompile(scene);
		scene.render();
		scene.render();
		const shaders = () =>
			Object.keys(
				(scene.getEngine() as unknown as { _compiledEffects: Record<string, unknown> })
					._compiledEffects
			);
		const made = shaders();
		panels.frame({ open: 1, left: 4 } as SalvoPose);
		setCarCaster(scene, { meshes: [panels.mesh], x: at.x, y: 1, z: at.z, radius: 2 });
		scene.render();
		scene.render();
		expect(rig.stats().car.passes).toBeGreaterThan(0);
		expect(shaders().filter((s) => !made.includes(s))).toEqual([]);
		rig.dispose();
		scene.dispose();
	});

	it('casts a pilot first seen on foot in a shader made behind the card (#4469)', () => {
		const { scene, rig, at } = setup(true);
		precompile(scene);
		scene.render();
		scene.render();
		const shaders = () =>
			Object.keys(
				(scene.getEngine() as unknown as { _compiledEffects: Record<string, unknown> })
					._compiledEffects
			);
		const made = shaders();
		// As the pilot's meshes are (./pilotView): painted, four bones a vertex.
		const pilot = CreateBox('Pilot body', { size: 1 }, scene);
		const corners = pilot.getTotalVertices();
		pilot.setVerticesData('color', new Float32Array(corners * 4).fill(1), false, 4);
		pilot.setVerticesData('matricesIndices', new Float32Array(corners * 4), false, 4);
		pilot.setVerticesData('matricesWeights', new Float32Array(corners * 4).fill(0.25), false, 4);
		pilot.skeleton = new Skeleton('pilot', 'pilot', scene);
		new Bone('hips', pilot.skeleton, null, Matrix.Identity());
		pilot.numBoneInfluencers = 4;
		setPilotCaster(scene, { meshes: [pilot], x: at.x, y: 0, z: at.z, pose: 1 });
		scene.render();
		scene.render();
		const cast = shaders().filter((s) => !made.includes(s) && s.includes('shadowM'));
		expect(rig.stats().pilot.passes).toBeGreaterThan(0);
		expect(cast).toEqual([]);
		rig.dispose();
		scene.dispose();
	});

	it('leaves the coarse maps: the driven cars’ casters skip it, and draw the others', () => {
		const { scene, rig, kit } = setup(true);
		const other = { ...placement, x: 6 };
		const set = new InstanceSet(scene, kit, [placement, other], {
			name: 'Driven cars',
			look: CITY_LOOK,
			parent: null,
			shaded: true,
			reach: () => 1e6,
			ownGeometry: true
		});
		const shadow = scene.getMeshByName(`Driven cars ${VAN} shadow 0`) as Mesh;
		set.updateFixed(Vector3.Zero());
		expect(shadow.thinInstanceCount).toBe(2);
		set.setCastAside(placement);
		set.updateFixed(Vector3.Zero());
		expect(shadow.thinInstanceCount).toBe(1);
		expect(shadow.thinInstanceGetWorldMatrices()[0]!.getTranslation().x).toBeCloseTo(6);
		set.setCastAside(null);
		set.updateFixed(Vector3.Zero());
		expect(shadow.thinInstanceCount).toBe(2);
		set.dispose();
		rig.dispose();
		scene.dispose();
	});

	it('holds the whole car at any heading, and rides on it without snapping', () => {
		const { scene, rig, kit, at, pose, caster } = setup(true);
		for (let k = 0; k < 16; k++) {
			at.heading = (k / 16) * Math.PI * 2;
			at.x = 12 + k * 0.137;
			caster.frame(kit, placement, pose);
			const car = carCaster(scene)!;
			const { center, half } = carSquare(car, []);
			const m = lightMatrix(
				new Float32Array(16),
				CITY_LOOK.key,
				center,
				{ size: 512, half },
				false
			);
			const land = (p: Vector3, o: number) =>
				p.x * m[o]! + p.y * m[4 + o]! + p.z * m[8 + o]! + m[12 + o]!;
			expect(land(new Vector3(...center), 0)).toBeCloseTo(0.5, 4);
			expect(land(new Vector3(...center), 1)).toBeCloseTo(0.5, 4);
			for (const mesh of car.meshes)
				for (const corner of mesh.getBoundingInfo().boundingBox.vectors) {
					const p = Vector3.TransformCoordinates(corner, mesh.getWorldMatrix());
					expect(Math.abs(land(p, 0) - 0.5)).toBeLessThan(0.49);
					expect(Math.abs(land(p, 1) - 0.5)).toBeLessThan(0.49);
				}
		}
		rig.dispose();
		scene.dispose();
	});

	it('takes in another player’s pilot by the car, and leaves one down the street', () => {
		const { scene, rig, kit } = setup(true);
		const body = kit.get(VAN)!.parts[0]!.mesh;
		const remote = addRemoteCaster(scene);
		const car = { meshes: [], x: 0, y: 1, z: 0, radius: 2.9 };
		const stand = (x: number) => remote.place({ meshes: [body], x, y: 0, z: 0, pose: 1 });
		stand(3);
		const near = carSquare(car, [remote]);
		expect(near.pilots).toHaveLength(1);
		expect(near.half).toBeGreaterThan(4);
		stand(30);
		expect(carSquare(car, [remote]).pilots).toHaveLength(0);
		// A Cyclone (#2910) keeps its pilot in from where a run stands them, 5 m off, and its square holds still as they walk.
		const bike = { ...car, radius: 1.55, bike: { pose: 0, coarse: [] } };
		stand(5);
		const { pilots, half } = carSquare(bike, [remote]);
		expect(pilots).toHaveLength(1);
		stand(5.2);
		expect(carSquare(bike, [remote]).half).toBe(half);
		rig.dispose();
		scene.dispose();
	});

	it('keeps the Cyclone’s coarse copy out of every cascade while its fine map draws it (#3523)', () => {
		for (const lowPower of [false, true]) {
			const { scene, rig, at } = setup(lowPower);
			const body = CreateBox('Cyclone coarse', { size: 1.5 }, scene);
			body.position.set(at.x, 1, at.z);
			castShadow(scene, [body]);
			const fine = CreateBox('Cyclone fine', { size: 1.5 }, scene);
			fine.position.set(at.x, 1, at.z);
			setCarCaster(scene, {
				meshes: [fine],
				x: at.x,
				y: 1,
				z: at.z,
				radius: 1.55,
				bike: { pose: 0, coarse: [body] }
			});
			scene.render();
			scene.render();
			const cascades = scene.textures.filter((t) => /^City shadow \d$/.test(t.name));
			expect(cascades.length).toBeGreaterThan(0);
			for (const t of cascades) {
				const rtt = t as RenderTargetTexture;
				expect(rtt.getCustomRenderList?.(0, [], 0) ?? []).not.toContain(body);
			}
			setCarCaster(scene, null);
			rig.dispose();
			scene.dispose();
		}
	});
});
