// The other player's pilot casts a body-shaped shadow, as the local one does
// (#2344): it shares the pilot's own fine map when it stands near, never only
// the cascades' coarse texels.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { describe, expect, it } from 'vitest';
import type { PilotCaster, RemoteCaster } from '../casters';
import { CITY_LOOK } from './looks';
import { PILOT_GROUP_REACH, pilotGroup } from './pilotGroup';
import { cascadesFor, lightMatrix, PILOT_MAP, pilotMapFor } from './shadowMath';

/** A drawn mesh, as the rig reads it. */
const part = (gone = false) =>
	({ isDisposed: () => gone, getTotalVertices: () => 100 }) as unknown as AbstractMesh;

const pilotAt = (x: number, z: number, pose = 1, y = 0): PilotCaster => ({
	meshes: [part()],
	x,
	y,
	z,
	pose
});

/** A remote body: a pilot shown at `at`, or a Veritech (no pilot). */
const remote = (at: PilotCaster | null): RemoteCaster => ({
	meshes: new Set(at?.meshes ?? [part()]),
	pilot: at,
	add: () => undefined,
	place: () => undefined,
	remove: () => undefined
});

const FOCUS = { x: 0, y: 0, z: 0 };

const apply = (m: Float32Array, p: readonly [number, number, number]) => [
	p[0] * m[0]! + p[1] * m[4]! + p[2] * m[8]! + m[12]!,
	p[0] * m[1]! + p[1] * m[5]! + p[2] * m[9]! + m[13]!
];

describe("the other player's pilot shares the pilot's fine map (#2344)", () => {
	it('stood beside the local pilot, both are drawn in it', () => {
		const local = pilotAt(10, 10);
		const other = pilotAt(11.2, 10);
		const group = pilotGroup(local, [remote(other)], FOCUS);
		expect(group?.members).toEqual([local, other]);
		// Drawn here, the cascades leave its meshes out: no smudge under the body.
		for (const mesh of other.meshes) expect(group?.meshes.has(mesh)).toBe(true);
	});

	it('holds both pilots whole, arms out, from the city sun and any other', () => {
		const suns: (readonly [number, number, number])[] = [CITY_LOOK.key];
		for (let h = 0; h < 8; h++)
			for (const up of [0.15, 0.5, 1, 3]) {
				const a = (h / 8) * Math.PI * 2;
				suns.push([Math.cos(a), up, Math.sin(a)]);
			}
		const local = pilotAt(10, 10);
		// At the reach's edge, on a kerb a little higher.
		const other = pilotAt(10 + PILOT_GROUP_REACH * 0.68, 10 - PILOT_GROUP_REACH * 0.68, 1, 0.4);
		const group = pilotGroup(local, [remote(other)], FOCUS)!;
		expect(group.members).toEqual([local, other]);
		for (const lowPower of [false, true])
			for (const key of suns) {
				const m = lightMatrix(new Float32Array(16), key, group.center, {
					...pilotMapFor(lowPower),
					half: group.half
				});
				for (const p of [local, other])
					for (const dx of [-0.9, 0.9])
						for (const dy of [0, 1.85])
							for (const dz of [-0.9, 0.9]) {
								const [x, y] = apply(m, [p.x + dx, p.y + dy, p.z + dz]);
								expect(Math.abs(x! - 0.5)).toBeLessThan(0.49);
								expect(Math.abs(y! - 0.5)).toBeLessThan(0.49);
							}
			}
	});

	it('stays far finer than a cascade, so the shadow is a body and not a smudge', () => {
		const local = pilotAt(0, 0);
		const far = pilotGroup(local, [remote(pilotAt(PILOT_GROUP_REACH, 0))], FOCUS)!;
		const cascade = cascadesFor(false, true)[0]!;
		for (const lowPower of [false, true]) {
			const texel = (2 * far.half) / pilotMapFor(lowPower).size;
			expect(texel).toBeLessThan((2 * cascade.half) / cascade.size);
		}
		// Alone, the map is exactly the local pilot's as before.
		const alone = pilotGroup(local, [], FOCUS)!;
		expect(alone.half).toBe(PILOT_MAP.half);
		expect(alone.center).toEqual([0, PILOT_MAP.middle, 0]);
	});

	it('a pilot past the reach is left to the cascades', () => {
		const local = pilotAt(0, 0);
		const group = pilotGroup(local, [remote(pilotAt(PILOT_GROUP_REACH + 2, 0))], FOCUS);
		expect(group?.members).toEqual([local]);
	});

	it('with the local player in their Veritech, the remote pilot nearest the focus has the map', () => {
		const near = pilotAt(3, 0);
		const off = pilotAt(60, 0);
		const group = pilotGroup(null, [remote(off), remote(near)], FOCUS);
		expect(group?.members).toEqual([near]);
	});

	it('a remote Veritech, a hidden pilot or one not yet loaded never joins', () => {
		const local = pilotAt(0, 0);
		const unloaded: PilotCaster = { ...pilotAt(1, 0), meshes: [] };
		const group = pilotGroup(local, [remote(null), remote(unloaded)], FOCUS);
		expect(group?.members).toEqual([local]);
		expect(pilotGroup(null, [remote(null), remote(unloaded)], FOCUS)).toBeNull();
	});

	it('its pose stamp moves when the other pilot moves, so the map redraws', () => {
		const local = pilotAt(0, 0, 5);
		const a = pilotGroup(local, [remote(pilotAt(1, 0, 3))], FOCUS)!;
		const b = pilotGroup(local, [remote(pilotAt(1, 0, 4))], FOCUS)!;
		expect(b.pose).not.toBe(a.pose);
	});
});
