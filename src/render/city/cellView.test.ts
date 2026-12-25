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
