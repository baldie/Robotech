import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { BeamLine } from '../../core/earth/enforcerBeam';
import { townOf } from '../../core/earth/scout.checks';
import { createBeamScorchKit } from './beamScorchKit';

// The ground under an Enforcer's beam (#4290).
const { layout } = townOf(5).sim;
const beamTo = (x: number): BeamLine => ({
	from: { x: x - 49, y: 7.5, z: 0 },
	to: { x, y: 0, z: 0 }
});
let scene: Scene;
beforeEach(() => {
	scene = new Scene(new NullEngine());
});
afterEach(() => scene.dispose());

it('shows nothing till a beam lands, then stays where it was burnt, the beam long gone', () => {
	const kit = createBeamScorchKit(scene, layout, { lowPower: false });
	kit.frame(1);
	expect(kit.mesh.isVisible).toBe(false);
	for (let t = 1; t < 3.2; t += 1 / 60) kit.burn(beamTo(7), t);
	kit.frame(3.2);
	expect(kit.marks).toHaveLength(1);
	expect(kit.mesh.isVisible).toBe(true);
	const laid = [...kit.mesh.getVerticesData(VertexBuffer.PositionKind)!];
	kit.frame(600);
	expect(kit.mesh.isVisible).toBe(true);
	expect([...kit.mesh.getVerticesData(VertexBuffer.PositionKind)!]).toEqual(laid);
	const xs = laid.filter((_, i) => i % 3 === 0);
	expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(7);
	expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(10);
	kit.clear();
	kit.frame(601);
	expect(kit.mesh.isVisible).toBe(false);
});

it('stays cheap with every slot full', () => {
	for (const lowPower of [false, true]) {
		const kit = createBeamScorchKit(scene, layout, { lowPower });
		for (let k = 0; k < 30; k++) kit.burn(beamTo(-140 + k * 9), k);
		expect(kit.marks.length).toBe(lowPower ? 7 : 13);
		expect(kit.mesh.getTotalIndices() / 3).toBeLessThan(lowPower ? 150 : 300);
		kit.dispose();
	}
});
