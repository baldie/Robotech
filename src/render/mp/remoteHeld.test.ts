/**
 * What another player's pilot holds, on this page (#3037): in the right fist
 * the page poses, placed as its own pilot's is, and the arm taking it.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { CARRY, carriedBeacon, carriedKit, carriedTape } from '../../core/depot/carry';
import type { ItemKind } from '../../core/hand/hand';
import type { RemotePlayer } from '../../core/net/mp/client';
import type { Pose } from '../../core/net/mp/messages';
import { createRemoteSeats, type CraftCopy } from './remoteCraft';
import { createRemoteGait } from './remoteGait';
import { heldShown } from './remoteHeld';

const FACING = 0.8;
const at = (tick: number, held?: ItemKind, x = 3): Pose => ({
	...{ tick, body: 'pilot', form: 'fighter', progress: 0, stand: 0, park: 0 },
	...{ x, y: 0.25, z: 4 },
	...{ qx: 0, qy: Math.sin(FACING / 2), qz: 0, qw: Math.cos(FACING / 2) },
	...(held && { held })
});
const seat = (id: number, pose: Pose): RemotePlayer => ({
	...{ id, name: `Pilot ${id}`, colour: '#2f6fe0' },
	pose
});

describe("the item in another pilot's fist (#3037)", () => {
	it('hangs from the fist of the seat that holds it, as the own pilot holds theirs, and moves with it', () => {
		const scene = new Scene(new NullEngine());
		// A copy whose fist is over its place.
		const pilot = (): CraftCopy => {
			const root = new TransformNode('pilot', scene);
			let pose: Pose | null = null;
			return {
				...{ root, meshes: [] },
				place: (p) => void (pose = p),
				grip: () => pose && { x: pose.x + 0.3, y: pose.y + 0.9, z: pose.z },
				dispose: () => root.dispose()
			};
		};
		const seats = createRemoteSeats({ craft: null, pilot });
		const shown = (...remotes: RemotePlayer[]) => {
			seats.update(remotes);
			return heldShown(remotes, (id) => seats.grip(id));
		};
		for (const x of [3, 40]) {
			const c = { x, y: 0.25, z: 4, facing: FACING, grip: { x: x + 0.3, y: 1.15, z: 4 } };
			const [kit, tape, beacon] = shown(
				...(['kit', 'tape', 'beacon'] as const).map((held, i) => seat(i + 1, at(x, held, x))),
				seat(4, at(x, undefined, x))
			);
			const near = (got: object | undefined, want: Record<string, number>) => {
				expect(got).toBeDefined();
				for (const [k, v] of Object.entries(want))
					expect((got as Record<string, number>)[k], k).toBeCloseTo(v, 6);
			};
			near(kit, { ...carriedKit(c), scale: 1 });
			near(tape, { ...carriedTape(c), scale: CARRY.tapeScale });
			near(beacon, { ...carriedBeacon(c), scale: 1 });
			expect([kit, tape, beacon].map((h) => h!.item)).toEqual([
				'repairkit/repairkit',
				'tape/tape',
				'beacon/beacon'
			]);
		}
		// Put down: nothing. And nobody drawn, nothing in the air.
		expect(shown(seat(1, at(50)))).toEqual([]);
		expect(heldShown([seat(1, at(51, 'kit'))], () => null)).toEqual([]);
	});

	it('the arm has it from the first frame of a page that joins mid-carry, and lets go when it is put down', () => {
		const gait = createRemoteGait();
		expect(gait.step(at(0, 'kit')).carry).toBe(1);
		expect(gait.step(at(1, 'kit')).carry).toBe(1);
		const letting = gait.step(at(2)).carry!;
		expect(letting).toBeGreaterThan(0);
		expect(letting).toBeLessThan(1);
		for (let t = 3; t < 60; t++) gait.step(at(t));
		expect(gait.step(at(60)).carry).toBeCloseTo(0, 3);
	});
});
