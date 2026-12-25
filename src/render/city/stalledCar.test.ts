/**
 * The car a stalled teammate sits in (#3049), drawn faded: the same screen door
 * a far prop dissolves by, told by the instance's char channel below zero.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Placement } from '../../core/city/dressing';
import type { MovedCar } from '../../core/drive';
import { createDriveView } from './driveView';
import type { KitItems } from './kitView';
import { CITY_LOOK } from './looks';
import { PROP_VERTEX } from './propShader';

vi.mock('./kitView', async (original) => ({
	...(await original<object>()),
	loadKit: async (scene: Scene): Promise<KitItems> => {
		const map = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene);
		const box = CreateBox('taxi', { size: 1 }, scene);
		box.setEnabled(false);
		return new Map([['rivercars/taxi', { parts: [{ mesh: box as Mesh, map }], triangles: 12 }]]);
	}
}));

let scene: Scene;
beforeEach(() => void (scene = new Scene(new NullEngine())));
afterEach(() => scene.dispose());

const placements: Placement[] = [0, 40].map((x) => ({
	...{ item: 'rivercars/taxi', x, y: 2, z: 10 },
	...{ yaw: 0, scale: 1, prop: -1 }
}));
const car = (id: number, dead = false): MovedCar => ({
	...{ id, x: id * 40, y: 2, z: 10, heading: 0 },
	...{ health: dead ? 0 : 3, dead }
});

/** Each drawn car's char, in id order. */
function chars(): number[] {
	const mesh = scene.meshes.find((m) => m.name === 'Driven cars rivercars/taxi 0') as Mesh;
	const { data } = (
		mesh as unknown as {
			_userThinInstanceBuffersStorage: { data: Record<string, Float32Array> };
		}
	)._userThinInstanceBuffersStorage;
	return [...data['burnt']!.slice(0, mesh.thinInstanceCount)];
}

describe('the car a stalled teammate sits in (#3049)', () => {
	it('is faded, the one beside it whole, and whole again once they are back', async () => {
		const view = createDriveView(scene, CITY_LOOK, placements);
		await Promise.resolve();
		const eye = { x: 20, y: 4, z: 0 };
		const draw = (faded?: ReadonlySet<number>) => {
			view.frame(null, [car(0), car(1)], null, eye, 5000, faded);
			return chars();
		};
		expect(draw()).toEqual([0, 0]);
		const [whole, faded] = draw(new Set([1]));
		expect(whole).toBe(0);
		// Between a street lamp out (-1) and as it is (0): how much of it draws.
		expect(faded).toBeCloseTo(-0.35, 6);
		expect(draw(new Set())).toEqual([0, 0]);
	});

	it('draws that much of it, by the screen door', () => {
		expect(PROP_VERTEX).toContain(
			'if (burnt < 0.0 && burnt > -0.5) vFade.x = min(vFade.x, -burnt);'
		);
	});
});
