// Invid nobody can see are not posed (#3414), and nobody can tell: a body is as it would
// have been by the time any of it, or of its shadow, is in the picture.
import { readFileSync } from 'node:fs';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { enforcerAt } from '../../core/earth/enforcer';
import { scoutAt, type Scout } from '../../core/earth/scout';
import { townOf } from '../../core/earth/scout.checks';
import { soldierAt } from '../../core/earth/soldier';
import { trooperAt } from '../../core/earth/trooper';
import { ENFORCER_URL, loadEnforcer } from './enforcerModel';
import { createEnforcerView } from './enforcerView';
import { createLatePoses } from './latePose';
import { loadScout, SCOUT_URL } from './scoutModel';
import { createScoutView } from './scoutView';
import { loadShockTrooper, SHOCK_TROOPER_URL } from './shockTrooperModel';
import { createShockTrooperView } from './shockTrooperView';
import { loadSoldier, SOLDIER_URL } from './soldierModel';
import { createSoldierView } from './soldierView';
import { TOWN_SUN } from './townLight';

const { world } = townOf(5);
const eyeIn = (scene: Scene) => {
	const camera = new FreeCamera('eye', new Vector3(0, 2, 0), scene);
	camera.minZ = 0.1;
	camera.maxZ = 3000;
	const look = (x: number, z: number) => camera.setTarget(new Vector3(x, 2, z));
	look(0, 100);
	return look;
};

describe('a pose held till it is seen (#3414)', () => {
	const stage = () => {
		const scene = new Scene(new NullEngine());
		const look = eyeIn(scene);
		const held = createLatePoses(scene);
		const root = new TransformNode('body', scene);
		const log: string[] = [];
		const at = (x: number, y: number, z: number, said: string) => {
			root.position.set(x, y, z);
			held.hold(root, 3, () => log.push(said));
			scene.render();
		};
		return { scene, look, held, root, log, at };
	};

	it('is struck before the draw in view, waits out of it, and is the latest once looked at', () => {
		const { scene, look, log, at } = stage();
		at(0, 0, 40, 'ahead');
		expect(log).toEqual(['ahead']);
		at(0, 0, -40, 'behind 1');
		at(0, 0, -41, 'behind 2');
		expect(log).toEqual(['ahead']);
		look(0, -100);
		scene.render();
		expect(log).toEqual(['ahead', 'behind 2']);
		scene.render();
		expect(log).toHaveLength(2);
	});

	it('is struck out of view when its shadow falls into it', () => {
		// Down the light from it, the ground its shadow is on.
		const [sx, sy, sz] = TOWN_SUN;
		const { look, log, at } = stage();
		const flat = Math.hypot(sx, sz);
		// The eye looks the way the shadows run, the body high up behind it.
		look((-sx / flat) * 100, (-sz / flat) * 100);
		const far = 15;
		at((sx / flat) * far, 0.5, (sz / flat) * far, 'low');
		const low = log.length;
		at((sx / flat) * far, 30 * sy + 12, (sz / flat) * far, 'high');
		expect(low + log.length).toBeGreaterThan(low);
		expect(log).toContain('high');
	});

	it('is struck at once when asked for, or with no eye to be seen by', () => {
		const { held, root, log, at } = stage();
		at(0, 0, -40, 'behind');
		held.settle(root);
		held.settle(root);
		expect(log).toEqual(['behind']);
		const blind = new Scene(new NullEngine());
		createLatePoses(blind).hold(new TransformNode('x', blind), 3, () => log.push('blind'));
		expect(log).toEqual(['behind', 'blind']);
	});
});

const url = (path: string) => `data:;base64,${readFileSync(`public${path}`).toString('base64')}`;
/** Each kind's view, and one of it that walks. */
const KINDS = {
	scout: async (scene: Scene) => {
		const view = createScoutView(scene, loadScout(scene, url(SCOUT_URL)));
		await view.ready;
		return { one: scoutAt(world, { x: 0, z: 0 }, 0, 1), frame: view.frame };
	},
	soldier: async (scene: Scene) => {
		const view = createSoldierView(scene, loadSoldier(scene, url(SOLDIER_URL)));
		await view.ready;
		return { one: soldierAt(world, { x: 0, z: 0 }, 0, 2), frame: view.frame };
	},
	trooper: async (scene: Scene) => {
		const file = loadShockTrooper(scene, url(SHOCK_TROOPER_URL));
		const view = createShockTrooperView(scene, { lowPower: true }, file);
		await view.ready;
		const s = trooperAt(world, { x: 0, z: 420 }, 0, 3);
		return {
			one: { ...s, trooper: { ...s.trooper!, phase: 'up' as const, sunk: 0, sunkBefore: 0 } },
			frame: (on: readonly Scout[], alpha: number, clock: number) =>
				view.frame(on, undefined, alpha, clock)
		};
	},
	enforcer: async (scene: Scene) => {
		const view = createEnforcerView(scene, loadEnforcer(scene, url(ENFORCER_URL)));
		await view.ready;
		return { one: enforcerAt(world, { x: 60, z: 0 }, -Math.PI / 2, 7), frame: view.frame };
	}
} as const;
const EYE = new Vector3(0, 2, 0);

describe('the Invid out of sight (#3414)', () => {
	beforeAll(async () => {
		await loadInBabylon(`public${SCOUT_URL}`);
	});

	it.each(Object.keys(KINDS) as (keyof typeof KINDS)[])(
		'a %s behind the eye is left as it was, and as it should be once looked at',
		async (kind) => {
			const play = async (eye: boolean) => {
				const scene = new Scene(new NullEngine());
				const look = eye ? eyeIn(scene) : null;
				const { one, frame } = await KINDS[kind](scene);
				const joints = () =>
					scene.transformNodes
						.filter((n) => n.isEnabled() && n.rotationQuaternion)
						.map((n) => [n.name, ...n.rotationQuaternion!.asArray(), ...n.position.asArray()]);
				let clock = 0;
				const walk = (z: number, many: number) => {
					for (let k = 0; k < many; k++) {
						const position = { x: EYE.x, y: 0, z };
						const before = { position: { ...position, z: z - 0.4 }, heading: 0 };
						const tread = clock / 400;
						const treads = one.enforcer && {
							enforcer: { ...one.enforcer, tread, treadBefore: tread - 0.1 }
						};
						const walked = one.walked + clock / 300;
						frame([{ ...one, position, before, speed: 4, walked, ...treads }], 1, (clock += 50));
						if (eye) scene.render();
					}
					return joints();
				};
				return { scene, look, walk, joints };
			};
			const seen = await play(false);
			const held = await play(true);
			// Ahead of it both are posed the same.
			const ahead = held.walk(60, 6);
			expect(ahead).toEqual(seen.walk(60, 6));
			// Far behind, where no shadow of it comes into view, nobody works out its legs...
			expect(held.walk(-120, 9)).toEqual(ahead);
			const should = seen.walk(-120, 9);
			expect(should).not.toEqual(ahead);
			// ...till the frame that shows it.
			held.look!(0, -100);
			held.scene.render();
			expect(held.joints()).toEqual(should);
			for (const { scene } of [seen, held]) scene.getEngine().dispose();
		}
	);

	it('a Soldier behind the eye still fires from its own muzzle', async () => {
		const beamOf = async (eye: boolean) => {
			const scene = new Scene(new NullEngine());
			if (eye) eyeIn(scene);
			const view = createSoldierView(scene, loadSoldier(scene, url(SOLDIER_URL)));
			await view.ready;
			const plain = soldierAt(world, { x: 0, z: 0 }, 0, 2);
			const position = { x: 0, y: 0, z: -120 };
			const at = { x: 0, y: 1.4, z: 20 };
			const aims: Scout = {
				...plain,
				position,
				before: { position, heading: 0 },
				soldier: { ...plain.soldier!, laser: { phase: 'aim', ms: 300, at } }
			};
			for (let t = 1; t <= 6; t++) {
				view.frame([aims], 1, t * 100);
				if (eye) scene.render();
			}
			view.fire({ from: { x: 0, y: 1.4, z: -120 }, to: at });
			const beam = scene.meshes.find((m) => m.name === 'Invid Soldier laser')!;
			return [...beam.position.asArray(), ...beam.scaling.asArray()];
		};
		expect(await beamOf(true)).toEqual(await beamOf(false));
	});
});
