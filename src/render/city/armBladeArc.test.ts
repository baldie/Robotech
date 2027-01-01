// The arm blade's slash as the play camera sees it (#3996): a curve, with a point at each end.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, describe, expect, it } from 'vitest';
import { ARM_BLADE } from '../../core/drive/armBlade';
import { BIKE_CAMERA } from '../../core/drive/camera';
import { createBladeArc } from './armBladeArc';

/** The play camera, looking the way the armour goes (m, in the model's frame). */
const EYE = BIKE_CAMERA;
const TICK = 1000 / 60;

describe('the slash from behind (#3996)', () => {
	const scene = new Scene(new NullEngine());
	afterAll(() => scene.dispose());
	const arc = createBladeArc(scene, new TransformNode('frame', scene));

	/** The white of it as drawn `ms` in, on the screen: along from one end to the other (0..1), and off that line, in its lengths. */
	const seen = (ms: number) => {
		arc.frame(ms, { x: 0, y: 0, z: 0 });
		if (!arc.mesh.isEnabled(false)) return null;
		const at = arc.mesh.getVerticesData(VertexBuffer.PositionKind)!;
		const colour = arc.mesh.getVerticesData(VertexBuffer.ColorKind)!;
		const { indexStart, indexCount } = arc.mesh.subMeshes[0]!;
		// In the order they are along it: each two are its outer and inner edge at one place.
		const drawn = new Set(arc.mesh.getIndices()!.slice(indexStart, indexStart + indexCount));
		const dots = [...drawn]
			.sort((i, j) => i - j)
			.filter((i) => colour[4 * i]! > 0.9)
			.map((i) => {
				const deep = at[3 * i + 2]! + EYE.back;
				return { x: at[3 * i]! / deep, y: (at[3 * i + 1]! - EYE.up) / deep };
			});
		let ends = [dots[0]!, dots[0]!] as const;
		let long = 0;
		for (const a of dots)
			for (const b of dots) {
				const far = Math.hypot(b.x - a.x, b.y - a.y);
				if (far > long) [ends, long] = [[a, b], far];
			}
		const [a, b] = ends;
		const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long];
		return dots.map(({ x, y }) => ({
			along: ((x - a.x) * ux + (y - a.y) * uy) / long,
			off: ((y - a.y) * ux - (x - a.x) * uy) / long
		}));
	};
	const offs = (dots: { along: number; off: number }[], from: number, to: number) =>
		dots.filter((d) => d.along >= from && d.along <= to).map((d) => d.off);

	// While the blade goes, and a little after, as its tail closes up on it.
	const frames: number[] = [];
	for (let ms = TICK; ms <= ARM_BLADE.swingMs + 2 * TICK; ms += TICK) frames.push(ms);

	it('narrows to a point at both ends on every frame', () => {
		for (const ms of frames) {
			const dots = seen(ms)!;
			const across: number[] = [];
			for (let i = 0; i < dots.length; i += 2) {
				const [a, b] = [dots[i]!, dots[i + 1]!];
				across.push(Math.hypot(a.along - b.along, a.off - b.off));
			}
			const widest = Math.max(...across);
			expect(widest, `${ms} ms: its widest`).toBeGreaterThan(0.05);
			expect(across[0]!, `${ms} ms: its tail`).toBeLessThan(widest / 20);
			expect(across.at(-1)!, `${ms} ms: its head`).toBeLessThan(widest / 20);
		}
	});

	it('is a curve, not a straight sheet', () => {
		for (const ms of frames) {
			const middle = offs(seen(ms)!, 0.35, 0.65);
			// Both its edges are to one side of the line from end to end.
			const near = Math.min(...middle.map(Math.abs));
			const far = Math.max(...middle.map(Math.abs));
			expect(Math.min(...middle) * Math.max(...middle), `${ms} ms: one side`).toBeGreaterThan(0);
			expect(near, `${ms} ms: the inner edge`).toBeGreaterThan(0.02);
			expect(far, `${ms} ms: the outer edge`).toBeGreaterThan(0.15);
		}
	});

	it('is drawn out to what the blade cuts at its furthest (#4298)', () => {
		let far = 0;
		for (const ms of frames) {
			arc.frame(ms, { x: 0, y: 0, z: 0 });
			const at = arc.mesh.getVerticesData(VertexBuffer.PositionKind)!;
			for (let i = 0; i < at.length; i += 3) far = Math.max(far, Math.hypot(at[i]!, at[i + 2]!));
		}
		// Past where a cut lands that no claw could answer.
		expect(far).toBeGreaterThan(Math.max(ARM_BLADE.reach, 2.7));
	});

	it('is gone in about a quarter of a second', () => {
		expect(seen(280)).toBeNull();
	});
});
