import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { expect, it } from 'vitest';
import { DECOY, type ThrownCell } from '../../core/earth/decoy';
import { auditShadows } from '../shadowPolicy';
import { createCellView } from './cellView';

it('lights a cracked cell while it calls, and puts its band out once it is spent (#2900)', () => {
	const scene = new Scene(new NullEngine());
	const view = createCellView(scene);
	const drawn = () =>
		Object.fromEntries(
			(scene.meshes as Mesh[]).map((m) => [m.name, m.isEnabled(false) ? m.thinInstanceCount : 0])
		);
	const at = { x: 0, y: 0, z: 0 };
	const flying: ThrownCell = {
		id: 0,
		at: { x: 2, y: 1, z: 0 },
		before: at,
		yaw: 0,
		v: { x: 9, y: 0, z: 0 },
		thrownAt: 0
	};
	const lies: ThrownCell = { id: 1, at, before: at, yaw: 0, thrownAt: 0, crackedAt: 1000 };
	const eye = { x: 0, y: 1.6, z: -5 };
	const show = (c: ThrownCell, clock: number) => {
		const shown = view.thrown(c, clock, 0.5);
		view.frame([{ ...at, yaw: 0 }, shown], eye);
		return shown;
	};
	// Still sealed in the air, between its last two steps.
	expect(show(flying, 500)).toMatchObject({ x: 1, y: 0.5 });
	expect(drawn()).toMatchObject({ Cells: 2, 'Cells: bands': 2, 'Cells: light': 0 });
	expect(show(lies, 2000).lit).toBe(1);
	expect(drawn()).toMatchObject({
		'Cells: bands': 1,
		'Cells: cracked bands': 1,
		'Cells: light': 1
	});
	const fading = show(lies, 1000 + DECOY.callMs - 500).lit!;
	expect(fading).toBeGreaterThan(0);
	expect(fading).toBeLessThan(1);
	show(lies, 1000 + DECOY.callMs);
	expect(drawn()).toMatchObject({ Cells: 2, 'Cells: bands': 1, 'Cells: light': 0 });
	expect(auditShadows(scene)).toEqual([]);
});

it('draws a pod off a Flower of Life in a canister’s place, hot only while it calls (#3227)', () => {
	const scene = new Scene(new NullEngine());
	const view = createCellView(scene);
	const at = { x: 0, y: 0, z: 0 };
	const count = (name: string) => {
		const m = scene.getMeshByName(name) as Mesh;
		return m.isEnabled(false) ? m.thinInstanceCount : 0;
	};
	const thrown: ThrownCell = { id: 0, at, before: at, yaw: 0, thrownAt: 0, crackedAt: 0, pod: 2 };
	const show = (clock: number) =>
		view.frame([{ ...at, yaw: 0, pod: true }, view.thrown(thrown, clock, 1)], {
			x: 0,
			y: 1,
			z: -4
		});
	show(DECOY.callMs * 1.5);
	expect([count('Pods'), count('Pods: calling'), count('Cells: light')]).toEqual([1, 1, 1]);
	show(DECOY.callMs * 2);
	expect([count('Pods'), count('Pods: calling'), count('Cells'), count('Cells: bands')]).toEqual([
		2, 0, 0, 0
	]);
	expect(auditShadows(scene)).toEqual([]);
});
