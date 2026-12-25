/**
 * Another player's damaged Veritech on this page (#3038): it smokes where it is
 * drawn, flown or left parked, and stops once it is repaired.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import type { RemotePlayer } from '../../core/net/mp/client';
import type { ParkedCraft, Pose } from '../../core/net/mp/messages';
import { HULL_SMOKE } from '../../core/smoke/puffs';
import { createRemoteSmoke, smokeSources } from './remoteSmoke';

const spot = (x: number): ParkedCraft => ({
	...{ form: 'guardian', progress: 1, stand: 0, park: 1 },
	...{ x, y: 5, z: 7, qx: 0, qy: 0, qz: 0, qw: 1 }
});
const flown = (x: number, smokes?: true): Pose => ({
	...{ tick: 0, body: 'craft', ...spot(x) },
	...(smokes && { smokes })
});
const afoot = (x: number, smokes?: true): Pose => ({
	...{ tick: 0, body: 'pilot', form: 'fighter', progress: 0, stand: 0, park: 0 },
	...{ x: 100, y: 0, z: 100, qx: 0, qy: 0, qz: 0, qw: 1 },
	parked: { ...spot(x), ...(smokes && { smokes }) }
});
const seat = (id: number, pose: Pose): RemotePlayer => ({
	...{ id, name: `Pilot ${id}`, colour: '#2f6fe0' },
	pose
});

describe("another player's damaged Veritech smokes here (#3038)", () => {
	it('from the machine: the one they fly, or the one they left, and from no sound one', () => {
		const remotes = [
			seat(1, flown(3, true)),
			seat(2, afoot(40, true)),
			seat(3, flown(60)),
			seat(4, afoot(80))
		];
		expect(smokeSources(remotes)).toEqual([
			{ id: 1, at: { x: 3, y: 5, z: 7 } },
			{ id: 2, at: { x: 40, y: 5, z: 7 } }
		]);
	});

	it('a cloud each, that fades out once repaired and is gone at a new run', () => {
		const scene = new Scene(new NullEngine());
		const smoke = createRemoteSmoke(scene, HULL_SMOKE);
		const clouds = () => scene.meshes.filter((m) => m.isEnabled()).length;
		let clock = 0;
		const play = (ms: number, remotes: readonly RemotePlayer[], live = true) => {
			for (const end = clock + ms; clock < end; clock += 20)
				smoke.frame(remotes, clock, clock, live);
		};
		const both = [seat(1, flown(3, true)), seat(2, afoot(40, true))];
		play(1000, both);
		expect(clouds()).toBe(2);
		// The parked one repaired: its last puffs hang, then nothing, and the other smokes on.
		const one = [seat(1, flown(3, true)), seat(2, afoot(40))];
		play(200, one);
		expect(clouds()).toBe(2);
		play(HULL_SMOKE.lifeMs, one);
		expect(clouds()).toBe(1);
		// They leave: nothing more is laid. Another's takes the mesh up again, never one more each time.
		play(HULL_SMOKE.lifeMs + 100, []);
		expect(clouds()).toBe(0);
		play(500, [seat(5, flown(9, true))]);
		expect(clouds()).toBe(1);
		expect(scene.meshes).toHaveLength(2);
		// A new run.
		smoke.clear();
		smoke.frame([], clock, clock, true);
		expect(clouds()).toBe(0);
		// The page stands still (paused, or its own player MIA): none laid.
		play(500, both, false);
		expect(clouds()).toBe(0);
	});
});
