/**
 * The Veritech carrying its weight (#4078): the lean and the way the legs step,
 * off core's own walk, on the rigs the game loads (public/assets/vermillion, not
 * LFS), the desktop's and the phone's.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import { CRAFTS, PLAYER_CRAFT } from '../core/craft';
import { gait as walk } from '../core/guardian/guardian';
import {
	createMode,
	defaultGuardianTuning as tuning,
	tuningAt,
	type ModeState
} from '../core/guardian/mode';
import { approach } from '../core/math';
import { legOf } from './craftPose';
import { createTransformView, type TransformView } from './transform';
import {
	carriedGait,
	leanOver,
	pickWeight,
	stepWeight,
	UPRIGHT,
	weightCue,
	type CarriedGait,
	type Weight
} from './weight';

const DT = 1000 / 60;
const DEG = Math.PI / 180;

/** A machine on the street, its speeds and its walk stepped as core's stepGuardian does. */
function machine(stand: 0 | 1) {
	const t = tuningAt(tuning, stand);
	let mode: ModeState = {
		...createMode(),
		form: stand ? 'battloid' : 'guardian',
		progress: 1,
		stand,
		grounded: true
	};
	let speed = 0;
	let weight: Weight = UPRIGHT;
	const step = (ahead: number, side: number, boost = false, over: Partial<ModeState> = {}) => {
		speed = approach(speed, ahead, DT, t.groundResponse);
		const across = approach(mode.side ?? 0, side, DT, t.groundResponse);
		const pace = Math.hypot(speed, across);
		const cadence = boost ? 0 : Math.min(pace / t.strideLength, t.maxCadence);
		mode = {
			...mode,
			side: across,
			stride: mode.stride + (cadence * DT) / 1000,
			gait: approach(mode.gait, !boost && pace > 0.5 ? 1 : 0, DT, 0.2),
			...over
		};
		weight = stepWeight(weight, weightCue(mode, speed, boost, 0, DT));
		return weight;
	};
	return {
		step,
		run(frames: number, ahead: number, side: number, boost = false) {
			const seen: Weight[] = [];
			for (let i = 0; i < frames; i++) seen.push(step(ahead, side, boost));
			return seen;
		},
		drawn: (): CarriedGait =>
			carriedGait(walk(mode, tuning), mode.stride, mode.gait, mode.stand, weight),
		walk: () => walk(mode, tuning),
		shows: () => mode.gait,
		velocity: () => ({ ahead: speed, side: mode.side ?? 0 })
	};
}
const { walkSpeed, reverseSpeed, strafeSpeed } = tuning.battloid;
const most = (of: Weight[], key: 'pitch' | 'roll') => Math.max(...of.map((w) => w[key]));
const least = (of: Weight[], key: 'pitch' | 'roll') => Math.min(...of.map((w) => w[key]));

describe('how the Veritech carries its weight (#4078)', () => {
	it('tips a Battloid forward as it sets off, back as it stops, and stands it up after', () => {
		const m = machine(1);
		expect(most(m.run(60, walkSpeed, 0), 'pitch')).toBeGreaterThan(4 * DEG);
		m.run(120, walkSpeed, 0);
		const stop = m.run(60, 0, 0);
		expect(least(stop, 'pitch')).toBeLessThan(-2 * DEG);
		expect(Math.abs(m.run(240, 0, 0).at(-1)!.pitch)).toBeLessThan(0.01 * DEG);
	});

	it('leans it into a strafe either way, and back as it reverses', () => {
		const right = machine(1).run(90, 0, strafeSpeed);
		const left = machine(1).run(90, 0, -strafeSpeed);
		expect(right.at(-1)!.roll).toBeGreaterThan(2 * DEG);
		expect(left.at(-1)!.roll).toBeCloseTo(-right.at(-1)!.roll, 9);
		expect(least(machine(1).run(60, -reverseSpeed, 0), 'pitch')).toBeLessThan(-2 * DEG);
	});

	it('keeps stepping sideways till a strafe has stopped, then stands ready to step ahead', () => {
		const m = machine(1);
		m.run(90, 0, strafeSpeed);
		for (let i = 0; i < 400; i++) {
			const { way } = m.step(0, 0);
			// What still shows of the walk goes its old way.
			if (m.shows() > 0.1) expect(way.side).toBeGreaterThan(0.95);
		}
		expect(m.step(0, 0).way).toEqual(UPRIGHT.way);
	});

	it('never pops, however quickly the way changes', () => {
		const m = machine(1);
		let was = m.step(0, 0);
		let drawn = m.drawn();
		const ways = [
			[walkSpeed, 0],
			[-reverseSpeed, 0],
			[0, strafeSpeed],
			[0, -strafeSpeed],
			[walkSpeed, strafeSpeed],
			[0, 0]
		] as const;
		for (let i = 0; i < 360; i++) {
			const [ahead, side] = ways[Math.floor(i / 9) % ways.length]!;
			const now = m.step(ahead, side);
			const next = m.drawn();
			expect(Math.abs(now.pitch - was.pitch)).toBeLessThan(0.7 * DEG);
			expect(Math.abs(now.roll - was.roll)).toBeLessThan(0.7 * DEG);
			for (const key of ['right', 'left', 'out'] as const)
				expect(Math.abs((next[key] ?? 0) - (drawn[key] ?? 0)), key).toBeLessThan(6 * DEG);
			was = now;
			drawn = next;
		}
	});

	it('dips a skimming Guardian, lifts it as it brakes, trails its legs, and never rolls it', () => {
		const m = machine(0);
		const off = m.run(120, tuning.dashSpeed, 0, true);
		expect(most(off, 'pitch')).toBeGreaterThan(7 * DEG);
		expect(m.drawn().trail).toBe(1);
		const brake = m.run(60, 0, strafeSpeed);
		expect(least(brake, 'pitch')).toBeLessThan(-7 * DEG);
		// Still up well into the stop, and level at a walk however long it lasts.
		expect(brake[30]!.pitch).toBeLessThan(-5 * DEG);
		m.run(60, tuning.dashSpeed, 0, true);
		expect(m.run(180, tuning.walkSpeed, 0).at(-1)!.skim).toBe(0);
		for (const w of [...off, ...brake]) expect(w.roll).toBeCloseTo(0, 12);
		m.run(120, 0, 0);
		expect(m.drawn().trail).toBeUndefined();
	});

	it("leaves a Guardian's stomp, and a Battloid's walk straight ahead, as they are", () => {
		const stomp = machine(0);
		stomp.run(50, tuning.walkSpeed, tuning.strafeSpeed);
		expect(stomp.drawn()).toEqual(stomp.walk());
		const m = machine(1);
		m.run(50, walkSpeed, 0);
		expect(m.drawn()).toMatchObject(m.walk());
		expect(m.drawn().out).toBeUndefined();
	});

	it('stands straight in the air, on its knee, folding, and with its hands full', () => {
		const cases: Partial<ModeState>[] = [
			{ grounded: false },
			{ crouch: 1 },
			{ form: 'fighter' },
			{ carry: {} as NonNullable<ModeState['carry']> }
		];
		for (const over of cases) {
			const m = machine(1);
			m.run(20, walkSpeed, strafeSpeed);
			for (let i = 0; i < 90; i++) m.step(walkSpeed, strafeSpeed, false, over);
			const { pitch, roll } = m.step(walkSpeed, strafeSpeed, false, over);
			expect(Math.abs(pitch) + Math.abs(roll), JSON.stringify(over)).toBe(0);
		}
	});

	it('holds still while the game does, and `?weight=off` is as before', () => {
		const w = machine(1).run(10, walkSpeed, 0).at(-1)!;
		expect(stepWeight(w, { ...weightCue(createMode(), 9, false, 0, 0) })).toBe(w);
		expect(pickWeight('')).toBe(true);
		expect(pickWeight('?weight=off')).toBe(false);
		const plain = { right: 0.2, left: -0.2, bob: -0.1 };
		expect(carriedGait(plain, 0.3, 1, 1, UPRIGHT)).toEqual(plain);
	});
});

describe.each(['battloid', 'battloid-lite'])('its feet on the street (#4078), %s', (v) => {
	const dir = `public/assets/vermillion/${v}/`;
	const engine = new NullEngine();
	const { alignment } = CRAFTS[PLAYER_CRAFT];
	let rig: AssetContainer;
	let view: TransformView;
	let align: TransformNode;
	const parts: { leg: 'R' | 'L'; foot: boolean; node: TransformNode; at: Vector3[] }[] = [];

	beforeAll(async () => {
		const io = new NodeIO()
			.registerExtensions(ALL_EXTENSIONS)
			.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
		const g = JSON.parse(readFileSync(`${dir}scene.gltf`, 'utf8'));
		for (const n of g.nodes) delete n.mesh;
		for (const k of ['meshes', 'materials', 'textures', 'images', 'samplers']) delete g[k];
		g.extensionsRequired = [];
		g.extensionsUsed = [];
		const bin = readFileSync(`${dir}scene.bin`).toString('base64');
		g.buffers[0].uri = `data:application/octet-stream;base64,${bin}`;
		const scene = new Scene(engine);
		rig = await LoadAssetContainerAsync(`data:${JSON.stringify(g)}`, scene, {
			pluginExtension: '.gltf'
		});
		rig.addAllToScene();
		align = new TransformNode('align', scene);
		align.rotationQuaternion = Quaternion.Identity();
		for (const n of rig.rootNodes) n.parent = align;
		view = createTransformView(rig.animationGroups)!;
		for (const n of (await io.read(`${dir}scene.gltf`)).getRoot().listNodes()) {
			const owner = n.getParentNode()?.getName() ?? '';
			const leg = legOf(owner);
			if (!n.getMesh() || !leg) continue;
			const at: Vector3[] = [];
			for (const p of n.getMesh()!.listPrimitives()) {
				const pos = p.getAttribute('POSITION')!;
				for (let i = 0; i < pos.getCount(); i += 4)
					at.push(Vector3.FromArray(pos.getElement(i, [])));
			}
			const node = rig.transformNodes.find((t) => t.name === n.getName())!;
			parts.push({ leg, foot: /Exhaust\./.test(owner), node, at });
		}
	});
	afterAll(() => engine.dispose());

	/** Every leg vertex in the flight frame (nose +z, right +x) as `gait` draws it at `stand`. */
	const place = (gait: CarriedGait, stand: number) => {
		leanOver(align, alignment, gait.lean);
		view.pose(1, gait, stand);
		align.position.y += gait.bob;
		align.computeWorldMatrix(true);
		for (const n of align.getDescendants(false)) (n as TransformNode).computeWorldMatrix(true);
		const legs = { R: [] as Vector3[], L: [] as Vector3[] };
		const feet = { R: new Vector3(), L: new Vector3() };
		const count = { R: 0, L: 0 };
		for (const { leg, foot, node, at } of parts)
			for (const p of at) {
				const w = Vector3.TransformCoordinates(p, node.getWorldMatrix());
				legs[leg].push(w);
				if (!foot) continue;
				feet[leg].addInPlace(w);
				count[leg]++;
			}
		feet.R.scaleInPlace(1 / count.R);
		feet.L.scaleInPlace(1 / count.L);
		return { legs, feet };
	};

	it.each([
		['right', 0, strafeSpeed],
		['left', 0, -strafeSpeed],
		['back', -reverseSpeed, 0]
	])(
		'going %s, the raised foot travels that way and the other slides less than it did',
		(_, ahead, side) => {
			const m = machine(1);
			m.run(150, ahead, side);
			const slid = { now: 0, before: 0 };
			let travelled = 0;
			let wasNow = place(m.drawn(), 1).feet;
			let wasOld = place(m.walk(), 1).feet;
			for (let i = 0; i < 80; i++) {
				m.step(ahead, side);
				const drawn = m.drawn();
				const { feet, legs } = place(drawn, 1);
				const old = place(m.walk(), 1).feet;
				const v = m.velocity();
				const planted = drawn.lift!.right > 0 ? 'L' : 'R';
				const raised = planted === 'R' ? 'L' : 'R';
				/** How far a foot went over the street this step. */
				const over = (now: Vector3, was: Vector3) =>
					Math.hypot(now.x - was.x + (v.side * DT) / 1000, now.z - was.z + (v.ahead * DT) / 1000);
				slid.now += over(feet[planted], wasNow[planted]);
				slid.before += over(old[planted], wasOld[planted]);
				const d = feet[raised].subtract(wasNow[raised]);
				travelled += d.x * Math.sign(side) + d.z * Math.sign(ahead);
				// Its feet in the street no deeper than its walk ahead goes, and its legs clear of each other.
				for (const p of [...legs.R, ...legs.L])
					if (p.y < -tuning.battloid.footHeight - 0.5)
						expect(p.y).toBeGreaterThan(-tuning.battloid.footHeight - 0.5);
				expect(Math.min(...legs.R.map((p) => p.x))).toBeGreaterThan(
					Math.max(...legs.L.map((p) => p.x))
				);
				wasNow = feet;
				wasOld = old;
			}
			expect(travelled).toBeGreaterThan(1);
			expect(slid.now).toBeLessThanOrEqual(slid.before * 1.001);
		}
	);

	it('leans the way it says, over soles that stay where they are', () => {
		const still = { right: 0, left: 0, bob: 0 };
		const about = tuning.battloid.footHeight;
		const up = place(still, 1);
		const head = () => rig.transformNodes.find((n) => /Bone\.Head_\d+$/.test(n.name))!;
		const at = head().getAbsolutePosition().clone();
		const tipped = place({ ...still, lean: { pitch: 5 * DEG, roll: 3 * DEG, about } }, 1);
		expect(head().getAbsolutePosition().z).toBeGreaterThan(at.z + 0.8);
		expect(head().getAbsolutePosition().x).toBeGreaterThan(at.x + 0.4);
		for (const leg of ['R', 'L'] as const)
			expect(Vector3.Distance(tipped.feet[leg], up.feet[leg])).toBeLessThan(0.3);
	});

	it("trails a skimming Guardian's feet behind where they were, none of it in the street", () => {
		const still = { right: 0, left: 0, bob: 0 };
		const before = place(still, 0).feet;
		const { feet, legs } = place({ ...still, trail: 1 }, 0);
		expect(feet.R.z).toBeLessThan(before.R.z - 1);
		expect(feet.L.z).toBeLessThan(before.L.z - 1);
		const low = Math.min(...[...legs.R, ...legs.L].map((p) => p.y));
		expect(low).toBeGreaterThan(-tuning.footHeight - 0.3);
	});
});
