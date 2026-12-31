/**
 * Remote Veritech animations on the observer's screen (#3646):
 * - Battloid & Guardian walking, strafing, turning in place, starting and stopping
 * - Hopping/airborne, dashing/skating, kneeling/crouching, reaching/grappling
 * - Fighter wing sweep on boost, parked cockpit canopy & empty seat
 * - Verified on the real battloid-lite glTF rig against local render/transform poses.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import { CRAFTS, PLAYER_CRAFT } from '../../core/craft';
import { defaultBattloidTuning, defaultGuardianTuning } from '../../core/guardian/mode';
import type { Pose } from '../../core/net/mp/messages';
import { GLASS_NODE, PILOT_NODES } from '../cockpit';
import { WING_PART } from '../craftPose';
import { createTransformView, type TransformView } from '../transform';
import { stepWeight, UPRIGHT } from '../weight';
import { WING_SWEEP } from '../wingSweep';
import { createRemoteSeats, type RemoteCraft } from './remoteCraft';
import { createRemoteCraftGait } from './remoteCraftGait';
import { veritechCopy } from './veritechCopy';

const DIR = 'public/assets/vermillion/battloid-lite/';
/** The rig's nodes and clip, no Draco meshes (same pattern as remoteArms.test.ts). */
function rigOnly(): string {
	const g = JSON.parse(readFileSync(`${DIR}scene.gltf`, 'utf8'));
	for (const n of g.nodes) delete n.mesh;
	for (const k of ['meshes', 'materials', 'textures', 'images', 'samplers']) delete g[k];
	g.extensionsRequired = [];
	g.extensionsUsed = [];
	const bin = readFileSync(`${DIR}scene.bin`).toString('base64');
	g.buffers[0].uri = `data:application/octet-stream;base64,${bin}`;
	return `data:${JSON.stringify(g)}`;
}

/** An AssetContainer holding the cockpit glass and seated pilot meshes as battloid-lite has them. */
function cockpitAsset(scene: Scene): AssetContainer {
	const c = new AssetContainer(scene);
	const top = new TransformNode('AssetRoot', scene);
	const glass = MeshBuilder.CreateBox(GLASS_NODE, { width: 1, height: 1, depth: 3 }, scene);
	glass.parent = top;
	const pilotA = MeshBuilder.CreateBox(PILOT_NODES[0], { size: 0.5 }, scene);
	pilotA.parent = top;
	const pilotB = MeshBuilder.CreateBox(PILOT_NODES[2], { size: 0.5 }, scene);
	pilotB.parent = top;
	for (const n of [top]) {
		scene.removeTransformNode(n);
		c.transformNodes.push(n);
		c.rootNodes.push(n);
	}
	for (const m of [glass, pilotA, pilotB]) {
		scene.removeMesh(m);
		c.meshes.push(m);
	}
	return c;
}

function mechPose(tick: number, x: number, z: number, heading = 0, over: Partial<Pose> = {}): Pose {
	return {
		tick,
		body: 'craft',
		form: 'battloid',
		progress: 1,
		stand: 1,
		park: 0,
		x,
		y: 11.37,
		z,
		qx: 0,
		qy: Math.sin(heading / 2),
		qz: 0,
		qw: Math.cos(heading / 2),
		...over
	};
}

describe("another player's Battloid and Guardian walking gait (#3646)", () => {
	it('leans and steps the way it goes, whatever way it faces, as its own page has it (#4078)', () => {
		const { strafeSpeed, reverseSpeed } = defaultBattloidTuning;
		for (const facing of [0, 1.1, -2.4])
			for (const [ahead, side] of [
				[0, strafeSpeed],
				[0, -strafeSpeed],
				[-reverseSpeed, 0]
			] as const) {
				const g = createRemoteCraftGait();
				const vx = ahead * Math.sin(facing) + side * Math.cos(facing);
				const vz = ahead * Math.cos(facing) - side * Math.sin(facing);
				let out = g.step(mechPose(0, 0, 0, facing));
				for (let t = 1; t <= 120; t++)
					out = g.step(mechPose(t, (vx * t) / 60, (vz * t) / 60, facing));
				let own = UPRIGHT;
				for (let t = 1; t <= 120; t++)
					own = stepWeight(own, {
						ahead,
						side,
						walk: 1,
						stand: 1,
						grounded: true,
						boost: false,
						busy: false,
						dtMs: 1000 / 60
					});
				expect(out.lean?.pitch).toBeCloseTo(own.pitch, 4);
				expect(out.lean?.roll).toBeCloseTo(own.roll, 4);
				expect(out.lift).toBeDefined();
				if (side) expect(Math.abs(out.right)).toBeLessThan(0.01);
			}
	});

	it('trails a skimming Guardian, and with ?weight=off neither leans nor turns its step (#4078)', () => {
		const dash = (weighs: boolean) => {
			const g = createRemoteCraftGait(weighs);
			let out = g.step(mechPose(0, 0, 0));
			for (let t = 1; t <= 30; t++)
				out = g.step(
					mechPose(t, 0, (55 * t) / 60, 0, { form: 'guardian', stand: 0, y: 6.47, boost: true })
				);
			return out;
		};
		expect(dash(true).trail).toBeGreaterThan(0.8);
		expect(dash(true).lean!.pitch).toBeGreaterThan(0.03);
		expect(dash(false)).toEqual({ right: 0, left: 0, bob: 0 });
	});

	it('lands on its knees, and `?battloidmoves=off` stands it straight through (#4079)', () => {
		const drop = (answers: boolean) => {
			const g = createRemoteCraftGait(true, answers);
			let deep = 0;
			for (let t = 0; t <= 60; t++) {
				const y = Math.max(0, 14 - (47 * t) / 60);
				const out = g.step(mechPose(t, 0, 0, 0, { y: 11.37 + y, ...(y > 0 && { air: true }) }));
				deep = Math.max(deep, out.bend?.sink ?? 0);
			}
			return deep;
		};
		expect(drop(true)).toBeGreaterThan(1.2);
		expect(drop(false)).toBe(0);
	});

	it('slides in from a change at speed (#4079)', () => {
		const g = createRemoteCraftGait();
		let z = 0;
		let v = 55;
		let back = 0;
		for (let t = 0; t <= 150; t++) {
			if (t > 60) v *= Math.exp(-1 / 60 / 0.6);
			z += v / 60;
			const stand = Math.min(1, Math.max(0, (t - 60) / 78));
			const form = t > 60 ? 'battloid' : 'guardian';
			const out = g.step(mechPose(t, 0, z, 0, { form, stand }));
			back = Math.min(back, out.lean?.pitch ?? 0);
		}
		expect(back).toBeLessThan(-0.1);
	});

	it('rocks from each new blow once, away from it whatever way it faces, and from none it had before it was seen (#4079)', () => {
		const blow = (atMs: number) => ({
			struck: { atMs, strength: 1, down: false, direction: { x: 1, y: 0, z: 0 } }
		});
		const g = createRemoteCraftGait();
		const roll = (from: number, to: number, atMs: number) => {
			let most = 0;
			for (let t = from; t < to; t++) {
				const r = g.step(mechPose(t, 0, 0, 0, blow(atMs))).lean?.roll ?? 0;
				if (Math.abs(r) > Math.abs(most)) most = r;
			}
			return most;
		};
		expect(roll(0, 30, 100)).toBe(0);
		expect(roll(30, 60, 900)).toBeLessThan(-0.1);
		roll(60, 200, 900);
		expect(roll(200, 230, 900)).toBe(0);
	});

	it('Battloid walking forward swings legs at movement pace, bobs, and settles smoothly to idle when stopped', () => {
		const g = createRemoteCraftGait();
		const speed = defaultBattloidTuning.walkSpeed;
		let maxSwing = 0;
		let minBob = 0;
		let signChanges = 0;
		let prevSign = 0;
		for (let t = 0; t <= 90; t++) {
			const out = g.step(mechPose(t, 0, (speed * t) / 60));
			maxSwing = Math.max(maxSwing, Math.abs(out.right));
			minBob = Math.min(minBob, out.bob);
			expect(out.left).toBeCloseTo(-out.right, 6);
			const s = Math.sign(out.right);
			if (s !== 0 && prevSign !== 0 && s !== prevSign) signChanges++;
			if (s !== 0) prevSign = s;
		}
		expect(maxSwing).toBeGreaterThan(defaultBattloidTuning.swing * 0.85);
		expect(minBob).toBeLessThan(-defaultBattloidTuning.bob * 0.6);
		expect(signChanges).toBeGreaterThanOrEqual(2);

		// Stop moving: gait eases smoothly back to idle (legs level, bob 0).
		const stopZ = (speed * 90) / 60;
		let afterStop = g.step(mechPose(91, 0, stopZ));
		// First tick after stopping is still easing, not snapping straight to 0.
		const mid = Math.abs(afterStop.right) + Math.abs(afterStop.bob);
		for (let t = 92; t <= 180; t++) afterStop = g.step(mechPose(t, 0, stopZ));
		expect(mid).toBeGreaterThan(0);
		expect(Math.abs(afterStop.right)).toBeLessThan(0.01);
		expect(Math.abs(afterStop.bob)).toBeLessThan(0.01);
	});

	it('Battloid turning in place stomps its legs and settles when turning stops', () => {
		const g = createRemoteCraftGait();
		const rate = (defaultBattloidTuning.turnRate * Math.PI) / 180;
		let maxSwing = 0;
		for (let t = 0; t <= 60; t++) {
			const out = g.step(mechPose(t, 0, 0, (rate * t) / 60));
			maxSwing = Math.max(maxSwing, Math.abs(out.right));
		}
		expect(maxSwing).toBeGreaterThan(defaultBattloidTuning.swing * 0.7);

		let settled = g.step(mechPose(61, 0, 0, rate));
		for (let t = 62; t <= 160; t++) settled = g.step(mechPose(t, 0, 0, rate));
		expect(Math.abs(settled.right)).toBeLessThan(0.01);
	});

	it('Guardian walks when moving on ground and suppresses leg swing as park plants feet', () => {
		const g = createRemoteCraftGait();
		const speed = defaultGuardianTuning.walkSpeed;
		let maxSwing = 0;
		for (let t = 0; t <= 60; t++) {
			const out = g.step(
				mechPose(t, 0, (speed * t) / 60, 0, { form: 'guardian', progress: 1, stand: 0, park: 0 })
			);
			maxSwing = Math.max(maxSwing, Math.abs(out.right));
		}
		expect(maxSwing).toBeGreaterThan(defaultGuardianTuning.swing * 0.8);

		// Planting feet (park = 1) suppresses walk swing immediately.
		const planted = g.step(
			mechPose(61, 0, speed, 0, { form: 'guardian', progress: 1, stand: 0, park: 1 })
		);
		expect(planted).toEqual({ right: 0, left: 0, bob: 0 });
	});

	it('stops walking while hopping (air), dashing (boost), or crouching, and resumes on landing', () => {
		const g = createRemoteCraftGait();
		const speed = defaultBattloidTuning.walkSpeed;
		let z = 0;
		let tick = 0;
		let walkSwing = 0;
		for (let i = 0; i < 45; i++) {
			z += speed / 60;
			walkSwing = Math.max(walkSwing, Math.abs(g.step(mechPose(++tick, 0, z)).right));
		}
		expect(walkSwing).toBeGreaterThan(0.25);

		// Hop into air: gait eases to 0 even while moving horizontally.
		let airOut = { right: 0, left: 0, bob: 0 };
		for (let i = 0; i < 60; i++) {
			z += speed / 60;
			airOut = g.step(mechPose(++tick, 0, z, 0, { y: 20, air: true }));
		}
		expect(Math.abs(airOut.right)).toBeLessThan(0.02);

		// Land and walk again.
		let resumedSwing = 0;
		for (let i = 0; i < 45; i++) {
			z += speed / 60;
			resumedSwing = Math.max(resumedSwing, Math.abs(g.step(mechPose(++tick, 0, z)).right));
		}
		expect(resumedSwing).toBeGreaterThan(0.25);

		// Dash/skate with boost: gait eases to 0.
		let dashOut = { right: 0, left: 0, bob: 0 };
		for (let i = 0; i < 60; i++) {
			z += defaultBattloidTuning.dashSpeed / 60;
			dashOut = g.step(mechPose(++tick, 0, z, 0, { boost: true }));
		}
		expect(Math.abs(dashOut.right)).toBeLessThan(0.02);

		// Walk, then kneel (crouch > 0) while turning: gait eases to 0.
		for (let i = 0; i < 30; i++) {
			z += speed / 60;
			g.step(mechPose(++tick, 0, z));
		}
		let kneelOut = { right: 0, left: 0, bob: 0 };
		for (let i = 0; i < 60; i++) {
			kneelOut = g.step(mechPose(++tick, 0, z, (i * 2) / 60, { crouch: 1 }));
		}
		expect(Math.abs(kneelOut.right)).toBeLessThan(0.02);
	});
});

describe('remote Veritech rig poses match local animations (#3646)', () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	const local = new TransformNode('local', scene);
	let mine: TransformView;
	let container: AssetContainer;
	let seats: RemoteCraft;

	const nodeOf = (root: TransformNode, re: RegExp) =>
		root.getChildTransformNodes().find((n) => re.test(n.name))!;

	const absPos = (root: TransformNode, re: RegExp): Vector3 => {
		const node = nodeOf(root, re);
		const chain: TransformNode[] = [];
		for (let n: TransformNode | null = node; n; n = n.parent as TransformNode | null)
			chain.unshift(n);
		for (const n of chain) n.computeWorldMatrix(true);
		return node.getAbsolutePosition().clone();
	};

	const remoteRoot = () =>
		scene.transformNodes.find((n) => n.name === 'mp-craft' && !n.parent && !n.isDisposed())!;

	beforeAll(async () => {
		container = await LoadAssetContainerAsync(rigOnly(), scene, { pluginExtension: '.gltf' });
		const { alignment } = CRAFTS[PLAYER_CRAFT];
		const own = veritechCopy(scene, container, alignment);
		own.root.parent = local;
		mine = createTransformView(
			scene.animationGroups.filter((g) =>
				g.targetedAnimations.some((t) => (t.target as TransformNode).isDescendantOf(local))
			)
		)!;
		seats = createRemoteSeats({
			craft: () => veritechCopy(scene, container, alignment),
			pilot: () => {
				const root = new TransformNode('mp-pilot', scene);
				return { root, meshes: [], dispose: () => root.dispose() };
			}
		});
	});
	afterAll(() => {
		seats?.dispose();
		engine.dispose();
	});

	it('remote walking Battloid swings its legs and bobs on the rig instead of sliding', () => {
		const speed = defaultBattloidTuning.walkSpeed;
		const footRe = /Exhaust\.LOWER\.R_/;
		const leftFootRe = /Exhaust\.LOWERx\.L_/;
		let maxSpread = 0;
		let minAlignY = 0;
		for (let t = 0; t <= 70; t++) {
			const pose = mechPose(t, 0, (speed * t) / 60);
			seats.update([{ id: 10, name: 'Walker', colour: '#ff0000', pose }]);
			const root = remoteRoot();
			const rFoot = absPos(root, footRe);
			const lFoot = absPos(root, leftFootRe);
			// Fore-aft spread between left and right feet in world Z.
			maxSpread = Math.max(maxSpread, Math.abs(rFoot.z - lFoot.z));
			const align = root.getChildTransformNodes().find((n) => n.name === 'mp-align')!;
			minAlignY = Math.min(minAlignY, align.position.y);
		}
		expect(maxSpread).toBeGreaterThan(2.5);
		expect(minAlignY).toBeLessThan(-0.2);
		seats.update([]);
	});

	it('remote kneeling Battloid (crouch: 1) bends onto one knee matching local transform.pose', () => {
		const pose = mechPose(1, 5, 10, 0, { y: 7.66, crouch: 1 });
		seats.update([{ id: 11, name: 'Kneeler', colour: '#00aa00', pose }]);
		const root = remoteRoot();
		local.position.set(pose.x, pose.y, pose.z);
		local.rotationQuaternion = new Quaternion(pose.qx, pose.qy, pose.qz, pose.qw);
		local.computeWorldMatrix(true);
		mine.pose(1, { right: 0, left: 0, bob: 0 }, 1, 0, 1);

		for (const re of [/LEG\.LOWER\.R_/, /LEG\.LOWERx\.L_/, /Exhaust\.LOWER\.R_/]) {
			const d = Vector3.Distance(absPos(root, re), absPos(local, re));
			expect(d, re.source).toBeLessThan(0.05);
		}
		seats.update([]);
	});

	it('remote Battloid reaching in leans forward and extends its left hand to the target', () => {
		const target = { x: 0, y: 12, z: 18 };
		const pose = mechPose(1, 0, 10, 0, {
			arms: { idle: false, fired: 0, reach: { amount: 1, target, lean: 2.5 } }
		});
		seats.update([{ id: 12, name: 'Reacher', colour: '#0000ff', pose }]);
		const root = remoteRoot();
		const align = root.getChildTransformNodes().find((n) => n.name === 'mp-align')!;
		expect(align.position.z).toBeCloseTo(2.5, 4);

		// Compare left wrist position against local transform.pose with the same reach + lean.
		const localAlign = local.getChildTransformNodes().find((n) => n.name === 'mp-align')!;
		local.position.set(pose.x, pose.y, pose.z);
		local.rotationQuaternion = new Quaternion(pose.qx, pose.qy, pose.qz, pose.qw);
		localAlign.position.set(0, 0, 2.5);
		local.computeWorldMatrix(true);
		localAlign.computeWorldMatrix(true);
		mine.pose(1, { right: 0, left: 0, bob: 0 }, 1, 0, 0, { amount: 1, target, lean: 2.5 }, 0);
		expect(
			Vector3.Distance(absPos(root, /Wrist_STATIC\.L_/), absPos(local, /Wrist_STATIC\.L_/))
		).toBeLessThan(0.05);
		localAlign.position.set(0, 0, 0);
		seats.update([]);
	});

	it('remote boosting Fighter sweeps its wings back and spreads them when boost ends', () => {
		const wingRe = WING_PART;
		const fighterAt = (tick: number, boost?: true): Pose => ({
			tick,
			body: 'craft',
			form: 'fighter',
			progress: 0,
			stand: 0,
			park: 0,
			x: 0,
			y: 80,
			z: tick * 3,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1,
			...(boost ? { boost } : {})
		});
		seats.update([{ id: 13, name: 'Ace', colour: '#ffaa00', pose: fighterAt(0) }]);
		const root = remoteRoot();
		const spreadQ = nodeOf(root, wingRe).rotationQuaternion!.clone();

		for (let t = 1; t <= 30; t++)
			seats.update([{ id: 13, name: 'Ace', colour: '#ffaa00', pose: fighterAt(t, true) }]);
		const sweptQ = nodeOf(root, wingRe).rotationQuaternion!.clone();
		const angle = 2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(spreadQ, sweptQ))));
		expect(angle).toBeCloseTo(WING_SWEEP.angle, 1);

		for (let t = 31; t <= 60; t++)
			seats.update([{ id: 13, name: 'Ace', colour: '#ffaa00', pose: fighterAt(t) }]);
		const backQ = nodeOf(root, wingRe).rotationQuaternion!.clone();
		const restAngle = 2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(spreadQ, backQ))));
		expect(restAngle).toBeLessThan(0.05);
		seats.update([]);
	});

	it('remote parked Veritech opens its canopy and hides the seated pilot, closing when reboarded', () => {
		const { alignment } = CRAFTS[PLAYER_CRAFT];
		const cContainer = cockpitAsset(scene);
		const cockpitSeats = createRemoteSeats({
			craft: () => veritechCopy(scene, cContainer, alignment),
			pilot: () => {
				const root = new TransformNode('mp-pilot', scene);
				return { root, meshes: [], dispose: () => root.dispose() };
			}
		});
		const parked = {
			form: 'fighter' as const,
			progress: 0,
			stand: 0,
			park: 0,
			x: 20,
			y: 7.9,
			z: 0,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1
		};
		// First seen already parked (joining while remote player is on foot): canopy open, pilot hidden.
		cockpitSeats.update([
			{
				id: 14,
				name: 'Walker',
				colour: '#22ccaa',
				pose: {
					tick: 10,
					body: 'pilot',
					form: 'fighter',
					progress: 0,
					stand: 0,
					park: 0,
					x: 25,
					y: 0,
					z: 0,
					qx: 0,
					qy: 0,
					qz: 0,
					qw: 1,
					parked
				}
			}
		]);
		const parkedRoot = remoteRoot();
		const glass = parkedRoot
			.getChildMeshes()
			.find((m) => m.name === GLASS_NODE || m.name.endsWith(GLASS_NODE))!;
		const pilotMeshes = parkedRoot
			.getChildMeshes()
			.filter((m) => PILOT_NODES.some((n) => m.name === n || m.name.endsWith(n)));
		expect(pilotMeshes.length).toBeGreaterThan(0);
		expect(pilotMeshes.every((m) => !m.isEnabled())).toBe(true);
		expect(glass.rotationQuaternion).not.toBeNull();
		const openAngle = 2 * Math.acos(Math.min(1, Math.abs(glass.rotationQuaternion!.w)));
		expect(openAngle).toBeGreaterThan(0.8);

		// Reboarding: seated pilot visible again and canopy shut.
		cockpitSeats.update([
			{
				id: 14,
				name: 'Walker',
				colour: '#22ccaa',
				pose: { tick: 120, body: 'craft', ...parked }
			}
		]);
		const boardedRoot = remoteRoot();
		const boardedPilot = boardedRoot
			.getChildMeshes()
			.filter((m) => PILOT_NODES.some((n) => m.name === n || m.name.endsWith(n)));
		expect(boardedPilot.every((m) => m.isEnabled())).toBe(true);
		cockpitSeats.dispose();
		cContainer.dispose();
	});
});
