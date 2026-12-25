/**
 * Another player whose page has stalled (#3049), drawn: faded whatever body
 * they are in, as one whose connection dropped is, and whole again after.
 */
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RemotePlayer } from '../../core/net/mp/client';
import type { Pose } from '../../core/net/mp/messages';
import { createRemoteSeats, HELD_ALPHA, type CraftCopy } from './remoteCraft';
import { heldShown } from './remoteHeld';
import { createRemotePilot } from './remotePilot';

/** How much of the pilot's model draws, as its view was last told. */
const pilot = vi.hoisted(() => ({ drawn: 1 }));
vi.mock('../city/pilotView', async (original) => ({
	...(await original<object>()),
	createPilotView: () => ({
		show: () => {},
		grip: () => ({ x: 0, y: 1, z: 0 }),
		fade: (k: number) => void (pilot.drawn = k),
		ready: Promise.resolve(),
		materials: new Map(),
		dispose: () => {}
	})
}));

let scene: Scene;
beforeEach(() => {
	scene = new Scene(new NullEngine());
	new FreeCamera('eye', new Vector3(0, 2, -10), scene);
	pilot.drawn = 1;
});
afterEach(() => scene.dispose());

const AT: Pose = {
	...{ tick: 1, body: 'craft', form: 'fighter', progress: 0, stand: 0, park: 0 },
	...{ x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 }
};
const BATTLOID = { form: 'battloid', progress: 1, stand: 1 } as const;
const STATES = [
	['stalled', { stalled: true }],
	['stalled, then dropped', { stalled: true, held: true }]
] as const;

function seats() {
	// As the glTF loader gives it: a paint said to be opaque, on which a mesh's `visibility` draws nothing less.
	const paint = new PBRMaterial('armour', scene);
	paint.transparencyMode = PBRMaterial.PBRMATERIAL_OPAQUE;
	const craft = (): CraftCopy => {
		const root = new TransformNode('craft', scene);
		const hull = CreateBox('hull', { size: 1 }, scene);
		hull.parent = root;
		hull.material = paint;
		return { root, meshes: [hull], form: () => {}, dispose: () => root.dispose() };
	};
	const view = createRemoteSeats({ craft, pilot: (c) => createRemotePilot(scene, c) });
	/** How much of each craft draws: its own paint's screen door (render/bodyFadePlugin). */
	const hulls = () =>
		scene.meshes
			.filter((m) => m.name === 'hull')
			.map((m) => {
				const door = m.material!.pluginManager?.getPlugin('BodyFade');
				return (door as { fade?: number } | null | undefined)?.fade ?? 1;
			});
	const draw = (pose: Partial<Pose>, away: Partial<RemotePlayer> = {}) =>
		view.update([{ id: 2, name: 'P2', colour: '#2f6fe0', ...away, pose: { ...AT, ...pose } }]);
	return { hulls, draw };
}

describe('a stalled teammate is drawn faded (#3049)', () => {
	it('in a Fighter, a Guardian and a Battloid, and stays so if their connection then drops', () => {
		const { hulls, draw } = seats();
		for (const form of [{}, { form: 'guardian', progress: 1 } as const, BATTLOID]) {
			draw(form);
			expect(hulls()).toEqual([1]);
			for (const [state, away] of STATES) {
				draw(form, away);
				expect(hulls(), state).toEqual([HELD_ALPHA]);
			}
			draw(form);
			expect(hulls()).toEqual([1]);
		}
	});

	it.each(STATES)('%s, on foot: the pilot and the Veritech they left', (_, away) => {
		const { hulls, draw } = seats();
		const foot = { body: 'pilot', parked: { ...AT, x: 9 } } as const;
		draw(foot);
		expect([pilot.drawn, ...hulls()]).toEqual([1, 1]);
		draw(foot, away);
		expect([pilot.drawn, ...hulls()]).toEqual([HELD_ALPHA, HELD_ALPHA]);
		draw(foot);
		expect([pilot.drawn, ...hulls()]).toEqual([1, 1]);
	});

	it('with what they hold', () => {
		const holds = (away: Partial<RemotePlayer>) =>
			heldShown(
				[{ id: 2, name: 'P2', colour: '#2f6fe0', ...away, pose: { ...AT, held: 'kit' } }],
				() => ({ x: 0, y: 1, z: 0 })
			).map((h) => !!h.faded);
		expect(holds({})).toEqual([false]);
		expect(holds({ stalled: true })).toEqual([true]);
	});
});
