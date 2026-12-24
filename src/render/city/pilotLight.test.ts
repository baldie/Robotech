// The pilot on foot takes the light where they stand (#3016): the city's cast
// shadows, as the props do, and a street lamp's warm light, as the pavement
// does. The local pilot and another player's are asked the same things.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import { cityLayout } from '../../core/city/layout';
import { createRemotePilot } from '../mp/remotePilot';
import { CITY_LIGHTS } from './cityLights';
import { createLampPools, LAMP_ARM, type LampPoolsView } from './lampPools';
import { CITY_LOOK } from './looks';
import { createPilotView, type PilotView } from './pilotView';
import { createShadowRig, type ShadowRig } from './shadowRig';

/** A skinned pilot as the glTF loader gives it: a root and one weighted part. */
function fakePilot(scene: Scene): AssetContainer {
	const container = new AssetContainer(scene);
	const top = new Mesh('__root__', scene);
	const part = CreateBox('suit part', { size: 1 }, scene);
	const n = part.getTotalVertices();
	part.setVerticesData('matricesIndices', new Array<number>(n * 4).fill(0), false, 4);
	part.setVerticesData(
		'matricesWeights',
		Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)),
		false,
		4
	);
	part.material = new StandardMaterial('suit', scene);
	part.parent = top;
	for (const mesh of [top, part]) {
		scene.removeMesh(mesh);
		container.meshes.push(mesh);
	}
	return container;
}

vi.mock('@babylonjs/core/Loading/sceneLoader', async (original) => ({
	...(await original<object>()),
	LoadAssetContainerAsync: async (_url: string, scene: Scene) => fakePilot(scene)
}));

const layout = cityLayout(5);
/** A building to stand in: a box with room round its middle. */
const home = layout.buildings.findIndex((b) => {
	const p = b.parts[0]!;
	return p.shape === 'box' && p.x1 - p.x0 > 6 && p.z1 - p.z0 > 6 && p.y1 - p.y0 > 6;
});
const hall = layout.buildings[home]!.parts[0]!;
const inside = { x: (hall.x0 + hall.x1) / 2, y: hall.y0, z: (hall.z0 + hall.z1) / 2 };
/** On its flat roof, or high over it: in the open air either way. */
const above = { ...inside, y: Math.max(...layout.buildings[home]!.parts.map((p) => p.y1)) + 1 };

/** A lamp with nothing built round it, its head over (0, 0). */
const open = { ...layout, buildings: [], tunnel: undefined, spacyHangars: undefined };
const lamp: Placement = {
	item: 'megaprops/lamp',
	x: 0,
	y: 0,
	z: -LAMP_ARM,
	yaw: 0,
	scale: 1,
	prop: -1
};

let engine: NullEngine;
let scene: Scene;
let rig: ShadowRig;
let pools: LampPoolsView;
let lampOn: boolean;
beforeEach(() => {
	engine = new NullEngine();
	// NullEngine calls itself WebGL 1, which gets no maps.
	Object.defineProperty(engine, 'version', { get: () => 2 });
	scene = new Scene(engine);
	scene.activeCamera = new FreeCamera('eye', new Vector3(0, 2, -10), scene);
	rig = createShadowRig(scene, layout, { lowPower: false, look: CITY_LOOK });
	lampOn = true;
	pools = createLampPools(scene, open, [lamp], CITY_LOOK, CITY_LIGHTS.pool, () => lampOn);
});
afterEach(() => {
	pools.dispose();
	rig.dispose();
	scene.dispose();
	engine.dispose();
});

interface Stood {
	readonly view: PilotView;
	at(p: { x: number; y: number; z: number }): void;
	dispose(): void;
}

const PILOTS: Record<string, () => Stood> = {
	'the local pilot': () => {
		const view = createPilotView(scene, CITY_LOOK);
		return {
			view,
			at: (p) => view.show({ ...p, facing: 0, stride: 0, gait: 0 }),
			dispose: () => view.dispose()
		};
	},
	"another player's pilot": () => {
		const copy = createRemotePilot(scene, '#2f6fe0');
		let tick = 0;
		return {
			view: copy.view,
			at: (p) =>
				copy.place?.({
					tick: ++tick,
					body: 'pilot',
					form: 'fighter',
					progress: 0,
					stand: 0,
					park: 0,
					...p,
					qx: 0,
					qy: 0,
					qz: 0,
					qw: 1
				}),
			dispose: () => copy.dispose()
		};
	}
};

/** What a pilot's material holds, as the shader will read it. */
function light(view: PilotView) {
	const m = [...view.materials.values()][0] as ShaderMaterial;
	const raw = m as unknown as {
		_floats: Record<string, number>;
		_textures: Record<string, { name: string }>;
		_vectors4Arrays: Record<string, number[]>;
		options: { samplers: string[]; uniforms: string[] };
	};
	return {
		fragment: (m.shaderPath as { fragmentSource: string }).fragmentSource,
		samplers: raw.options.samplers,
		maps: raw._textures,
		openAir: raw._floats['openAir'],
		/** The lamps reaching them: each head's x, y, z and its cone. */
		lamps: (raw._vectors4Arrays['lampAt'] ?? [])
			.reduce<number[][]>((out, v, i) => {
				if (i % 4 === 0) out.push([]);
				out.at(-1)!.push(v);
				return out;
			}, [])
			.filter((l) => l[3]! > 0)
	};
}

for (const [who, make] of Object.entries(PILOTS))
	describe(`${who} takes the light where they stand (#3016)`, () => {
		let pilot: Stood;
		beforeEach(async () => {
			pilot = make();
			await pilot.view.ready;
		});
		afterEach(() => pilot.dispose());

		it("reads the city's shadow maps, as a prop does", () => {
			const { fragment, samplers, maps } = light(pilot.view);
			expect(fragment.includes('cityShadow('), 'asks the shadow maps').toBe(true);
			expect(samplers).toContain('shadowMap0');
			expect(maps['shadowMap0']?.name).toBe('City shadow 0');
			expect(maps['shadowMap3']?.name).toBe('City shadow far');
		});

		it('takes the shadow in the open and none indoors, until the building falls', () => {
			pilot.at(above);
			expect(light(pilot.view).openAir).toBe(1);
			// An inside is drawn with no sun and no shadow (#217): so is the pilot in it.
			pilot.at(inside);
			expect(light(pilot.view).openAir).toBe(0);
			rig.fell(home);
			pilot.at(inside);
			expect(light(pilot.view).openAir).toBe(1);
			rig.stand();
			pilot.at(inside);
			expect(light(pilot.view).openAir).toBe(0);
		});

		it('is lit by the street lamp they stand under, and not by one far off, out or overhead of', () => {
			const under = { x: 1, y: 0, z: 1 };
			pilot.at(under);
			const [near, ...rest] = light(pilot.view).lamps;
			expect(near?.[0]).toBeCloseTo(0, 5);
			expect(near?.[1]).toBeGreaterThan(4);
			expect(near?.[2]).toBeCloseTo(0, 5);
			expect(rest).toEqual([]);
			pilot.at({ x: 30, y: 0, z: 1 });
			expect(light(pilot.view).lamps).toEqual([]);
			// In the tunnel under the street it stands on.
			pilot.at({ x: 1, y: -8, z: 1 });
			expect(light(pilot.view).lamps).toEqual([]);
			// Its power cut, then back.
			lampOn = false;
			pools.update();
			pilot.at(under);
			expect(light(pilot.view).lamps).toEqual([]);
			lampOn = true;
			pools.update();
			pilot.at(under);
			expect(light(pilot.view).lamps).toHaveLength(1);
		});
	});
