import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { createCraftFade } from './bodyFade';

const engines: NullEngine[] = [];
afterEach(() => {
	for (const e of engines.splice(0)) e.dispose();
});

function rig() {
	const engine = new NullEngine();
	engines.push(engine);
	const scene = new Scene(engine);
	new FreeCamera('camera', new Vector3(0, 0, -20), scene);
	const part = (name: string) => {
		const mesh = CreateBox(name, { size: 2 }, scene);
		mesh.material = new PBRMaterial(`${name} paint`, scene);
		return mesh;
	};
	return { fade: createCraftFade(new TransformNode('craft', scene)), part };
}

const door = (mesh: ReturnType<ReturnType<typeof rig>['part']>) =>
	mesh.material!.pluginManager?.getPlugin('BodyFade') as { fade: number } | null | undefined;

describe('the craft fade (#1090, #2756)', () => {
	it('armed behind the card, has its shaders asked for before the first pull-in', async () => {
		const { fade, part } = rig();
		const hull = part('hull');
		fade.fit([hull]);
		await fade.arm();
		const armed = door(hull);
		expect(armed?.fade).toBe(1);
		// The first pull-in changes how much shows, not which shader draws it.
		fade.frame({ x: 0, y: 0, z: 0 }, 0.5, 0.8, 16);
		expect(door(hull)).toBe(armed);
		expect(armed?.fade).toBe(0);
	});

	it('gives a craft fitted after that the screen door at once', async () => {
		const { fade, part } = rig();
		fade.fit([part('hull')]);
		await fade.arm();
		const variant = part('variant');
		fade.fit([variant]);
		expect(door(variant)?.fade).toBe(1);
	});

	it('leaves the materials alone while neither armed nor pulled in', async () => {
		const { fade, part } = rig();
		const hull = part('hull');
		fade.fit([hull]);
		await import('./bodyFadePlugin');
		fade.frame({ x: 0, y: 0, z: -29 }, 0.5, 0.8, 16);
		expect(door(hull) ?? null).toBeNull();
	});
});
