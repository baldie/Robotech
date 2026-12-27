import { describe, expect, it } from 'vitest';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { Scene } from '@babylonjs/core/scene';
import { offerEnabledMeshes } from './enabledMeshes';

/** A scene with meshes on, off, under an off parent, hidden and behind the camera. */
function town(offer: boolean) {
	const scene = new Scene(new NullEngine());
	if (offer) offerEnabledMeshes(scene);
	new FreeCamera('eye', new Vector3(0, 0, -10), scene).setTarget(Vector3.Zero());
	const parent = new TransformNode('parent', scene);
	const box = (name: string) => CreateBox(name, { size: 1 }, scene);
	box('on');
	box('off').setEnabled(false);
	box('child').parent = parent;
	box('hidden').isVisible = false;
	box('behind').position.z = -50;
	const drawn = () => {
		scene.render();
		const active = scene.getActiveMeshes();
		return active.data.slice(0, active.length).map((m) => m.name);
	};
	return { scene, parent, drawn, mesh: (name: string) => scene.getMeshByName(name)! };
}

describe('offerEnabledMeshes', () => {
	it("draws what Babylon's own walk draws, in the same order, as meshes go on and off", () => {
		const plain = town(false),
			offered = town(true);
		const steps: ((t: ReturnType<typeof town>) => void)[] = [
			() => {},
			(t) => t.mesh('off').setEnabled(true),
			(t) => t.parent.setEnabled(false),
			(t) => t.mesh('on').setEnabled(false),
			(t) => t.parent.setEnabled(true),
			(t) => t.mesh('off').dispose()
		];
		const seen = steps.map((step) => {
			step(plain);
			step(offered);
			const drawn = offered.drawn();
			expect(drawn).toEqual(plain.drawn());
			return drawn;
		});
		expect(seen).toEqual([
			['on', 'child'],
			['on', 'off', 'child'],
			['on', 'off'],
			['off'],
			['off', 'child'],
			['child']
		]);
	});

	it('draws a mesh switched on just before the pick', () => {
		const { scene, mesh, drawn } = town(true);
		scene.onBeforeActiveMeshesEvaluationObservable.addOnce(() => mesh('off').setEnabled(true));
		expect(drawn()).toContain('off');
	});

	it('leaves the switched-off meshes out, and lets go of them', () => {
		const { scene, mesh } = town(true);
		mesh('off').setEnabled(true);
		expect(scene.getActiveMeshCandidates().length).toBe(5);
		mesh('off').setEnabled(false);
		const { data, length } = scene.getActiveMeshCandidates();
		expect(length).toBe(4);
		expect(data).toHaveLength(4);
		expect(data).not.toContain(mesh('off'));
	});
});
