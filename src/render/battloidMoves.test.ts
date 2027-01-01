/**
 * A Battloid answering a landing, a change at speed, a blow and its end (#4079):
 * the moves off core's own walk, and drawn on the rigs the game loads
 * (public/assets/vermillion, not LFS), the desktop's and the phone's.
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
import { MIA_TIMELINE } from '../core/death/death';
import { defaultGuardianTuning as tuning } from '../core/guardian/mode';
import { approach } from '../core/math';
import {
	answeredGait,
	blowFrom,
	fallen,
	landSink,
	MOVES,
	pickBattloidMoves,
	pickShotBlow,
	stepMoves,
	UNMOVED,
	type Blow,
	type Moves,
	type MovesCue,
	type Stood
} from './battloidMoves';
import { legOf } from './craftPose';
import { createTransformView, type TransformView } from './transform';
import { leanOver, type CarriedGait } from './weight';

const DT = 1000 / 60;
const DEG = Math.PI / 180;
const STILL: CarriedGait = { right: 0, left: 0, bob: 0 };
const CUE: MovesCue = {
	ahead: 0,
	side: 0,
	stand: 1,
	battloid: true,
	grounded: true,
	landed: 0,
	blow: null,
	walk: 0,
	busy: false,
	dtMs: DT
};
const STOOD: Stood = { stand: 1, crouch: 0, walk: 0, grounded: true, downMs: null };
const FROM = {
	front: { ahead: 1, side: 0 },
	back: { ahead: -1, side: 0 },
	right: { ahead: 0, side: 1 },
	left: { ahead: 0, side: -1 }
} as const;
const hard = (from: keyof typeof FROM): Blow => ({ strength: 1, down: false, ...FROM[from] });

/** `first` for one frame, then `then` for the rest of `frames`. */
function play(frames: number, first: Partial<MovesCue>, then: Partial<MovesCue> = {}): Moves[] {
	const seen = [stepMoves(UNMOVED, { ...CUE, ...then, ...first })];
	while (seen.length < frames) seen.push(stepMoves(seen.at(-1)!, { ...CUE, ...then }));
	return seen;
}
const deepest = (of: Moves[]) => Math.max(...of.map((m) => m.sink));
const lean = (m: Moves, stood: Partial<Stood> = {}) =>
	answeredGait(STILL, m, { ...STOOD, ...stood }).lean ?? { pitch: 0, roll: 0 };

describe('landing (#4079)', () => {
	it('sinks deeper the harder it falls, then stands as it did', () => {
		const short = play(120, { landed: 24 });
		const full = play(120, { landed: 47 });
		const roof = play(120, { landed: 62 });
		expect(deepest(short)).toBeGreaterThan(0.6);
		expect(deepest(full)).toBeGreaterThan(1.7 * deepest(short));
		expect(deepest(roof)).toBeGreaterThan(deepest(full));
		for (const m of [short, full, roof]) expect(answeredGait(STILL, m.at(-1)!, STOOD)).toBe(STILL);
		// A ramp walked down is a run of small landings: it must not bob down it.
		expect(landSink(14.1)).toBe(0);
	});

	it('goes no faster down than the fall did, and no pop on the way up', () => {
		let was = 0;
		for (const { sink } of play(120, { landed: 47 })) {
			expect(sink - was).toBeLessThan((47 * 1.7 * DT) / 1000);
			expect(was - sink).toBeLessThan(0.5);
			was = sink;
		}
	});

	it('leaves a Guardian as it lands', () => {
		const m = play(5, { landed: 47, stand: 0, battloid: false }, { stand: 0, battloid: false });
		expect(answeredGait(STILL, m.at(-1)!, { ...STOOD, stand: 0 })).toBe(STILL);
	});
});

/** A Guardian that has gone that way a while. */
const going = (way: Partial<MovesCue>) =>
	play(120, {}, { ...way, stand: 0, battloid: false }).at(-1)!;
/** Core's own ground speed from `from` m/s, making for `to`, as it stands up into a Battloid. */
function change(from: number, to: number, seconds = 4) {
	let m = going({ ahead: from });
	let speed = from;
	const seen: { m: Moves; speed: number }[] = [];
	for (let t = 0; t < seconds; t += DT / 1000) {
		speed = approach(speed, to, DT, tuning.battloid.groundResponse);
		const stand = Math.min(1, t / tuning.battloid.transformSeconds);
		m = stepMoves(m, { ...CUE, ahead: speed, stand });
		seen.push({ m, speed });
	}
	return seen;
}

describe('sliding in (#4079)', () => {
	it('slides from a change at speed, leaning back, until it has stopped', () => {
		const seen = change(tuning.dashSpeed, 0);
		expect(Math.max(...seen.map(({ m }) => m.slide))).toBe(1);
		for (const { m, speed } of seen)
			if (speed < 25 && speed > 3) expect(m.slide).toBeGreaterThan(0.9);
		expect(seen.at(-1)!.m.slide).toBe(0);
		expect(lean(seen[70]!.m).pitch).toBeLessThan(-8 * DEG);
	});

	it('slides when boost is let go a moment before the change begins, as a held button has it', () => {
		let m = going({ ahead: tuning.dashSpeed });
		let speed = tuning.dashSpeed;
		for (let i = 0; i < 30; i++) {
			speed = approach(speed, 0, DT, tuning.groundResponse);
			m = stepMoves(m, { ...CUE, ahead: speed, stand: 0, battloid: false });
		}
		expect(speed).toBeLessThan(MOVES.slide.fast);
		for (let i = 0; i < 24; i++) {
			speed = approach(speed, 0, DT, tuning.groundResponse);
			m = stepMoves(m, { ...CUE, ahead: speed, stand: (i * DT) / 1300 });
		}
		expect(m.slide).toBeGreaterThan(0.9);
	});

	it('does not from a walk, a stand, or a stop it makes later', () => {
		for (const from of [0, 15, tuning.walkSpeed])
			expect(Math.max(...change(from, 0).map(({ m }) => m.slide)), String(from)).toBe(0);
		let m = change(0, tuning.battloid.dashSpeed).at(-1)!.m;
		for (let v = tuning.battloid.dashSpeed; v > 0.5; v = approach(v, 0, DT, 0.6)) {
			m = stepMoves(m, { ...CUE, ahead: v });
			expect(m.slide).toBe(0);
		}
	});

	it('runs out of it when it is driven on, and its legs walk again', () => {
		const seen = change(tuning.dashSpeed, tuning.battloid.walkSpeed);
		expect(seen.at(-1)!.m.slide).toBe(0);
		expect(seen.at(-1)!.m.fast).toBe(false);
	});

	it('goes the way it is going, whichever way it faces', () => {
		let m = going({ side: 55 });
		for (let v = 55; v > 20; v = approach(v, 0, DT, 0.6))
			m = stepMoves(m, { ...CUE, side: v, stand: 0.9 });
		expect(lean(m).roll).toBeLessThan(-6 * DEG);
		expect(Math.abs(lean(m).pitch)).toBeLessThan(0.1 * DEG);
	});
});

describe('hit (#4079)', () => {
	const peak = (from: keyof typeof FROM) => {
		const at = play(12, { blow: hard(from) }).at(-1)!;
		return { ...lean(at), step: at.step };
	};

	it('rocks away from the side it came from, four different ways, and steps that way', () => {
		const { front, back, right, left } = {
			front: peak('front'),
			back: peak('back'),
			right: peak('right'),
			left: peak('left')
		};
		expect(front.pitch).toBeLessThan(-6 * DEG);
		expect(back.pitch).toBeGreaterThan(6 * DEG);
		expect(right.roll).toBeLessThan(-6 * DEG);
		expect(left.roll).toBeGreaterThan(6 * DEG);
		expect(front.step).toMatchObject({ ahead: -1 });
		expect(right.step).toMatchObject({ side: -1, foot: 'left' });
		expect(left.step).toMatchObject({ side: 1, foot: 'right' });
	});

	it('is only nudged by a light one, and stands as it did after either', () => {
		const light = play(120, { blow: { ...hard('front'), strength: 0.5 } });
		expect(Math.min(...light.map((m) => lean(m).pitch))).toBeGreaterThan(-1.5 * DEG);
		expect(light.every((m) => !m.step)).toBe(true);
		for (const seen of [light, play(120, { blow: hard('back') })])
			expect(answeredGait(STILL, seen.at(-1)!, STOOD)).toBe(STILL);
	});

	it('is not left shaking by a run of them', () => {
		let m = UNMOVED;
		const swing: number[] = [];
		for (let i = 0; i < 300; i++) {
			m = stepMoves(m, { ...CUE, blow: i % 9 === 0 ? hard('front') : null });
			if (i > 90) swing.push(lean(m).pitch);
		}
		expect(Math.max(...swing) - Math.min(...swing)).toBeLessThan(1.5 * DEG);
	});

	it('knows where it came from whichever way it faces', () => {
		const direction = { x: 1, y: 0, z: 0 };
		const at = (heading: number) => blowFrom({ strength: 1, direction, down: false }, heading);
		expect(at(0).side).toBeCloseTo(1, 9);
		expect(at(Math.PI / 2).ahead).toBeCloseTo(1, 9);
		expect(at(-Math.PI / 2).ahead).toBeCloseTo(-1, 9);
	});

	it('keeps its feet to itself while it walks or holds something', () => {
		const m = play(12, { blow: hard('left') }).at(-1)!;
		const walking = answeredGait(STILL, m, { ...STOOD, walk: 1 });
		expect(walking.lean!.roll).toBeGreaterThan(6 * DEG);
		expect(walking.bend!.right).toEqual([0, 0, 0]);
		expect(play(12, { blow: hard('left'), busy: true }).at(-1)!.rock).toEqual(UNMOVED.rock);
	});
});

describe('going down (#4079)', () => {
	it('is on its knee, its head down, before the MIA picture holds, and still after', () => {
		const at = (ms: number) => answeredGait(STILL, UNMOVED, { ...STOOD, downMs: ms });
		expect(at(0).fall!.knee).toBe(0);
		expect(at(300).fall!.knee).toBeGreaterThan(0.3);
		const held = at(MIA_TIMELINE.slowMs);
		expect(held.fall).toEqual({ knee: 1, nod: MOVES.fall.nod });
		expect(at(60_000)).toEqual(held);
		expect(fallen(MIA_TIMELINE.slowMs).bow).toBe(MOVES.fall.bow);
	});

	it('stops its walk as it goes, and only hangs its head in the air', () => {
		const stride = { right: 0.4, left: -0.4, bob: -0.3 };
		const down = answeredGait(stride, UNMOVED, { ...STOOD, walk: 1, downMs: 2000 });
		expect(Math.abs(down.right) + Math.abs(down.left) + Math.abs(down.bob)).toBe(0);
		const air = answeredGait(STILL, UNMOVED, { ...STOOD, grounded: false, downMs: 2000 });
		expect(air.fall).toEqual({ knee: 0, nod: MOVES.fall.nod });
	});
});

it('holds still while the game does, and its words are read', () => {
	const m = play(5, { landed: 47 }).at(-1)!;
	expect(stepMoves(m, { ...CUE, dtMs: 0 })).toBe(m);
	expect(['', '?battloidmoves=on', '?battloidmoves=off'].map(pickBattloidMoves)).toEqual([
		true,
		true,
		false
	]);
	expect(pickShotBlow('?shotblow=left')).toMatchObject({ side: -1 });
	expect(pickShotBlow('?shotblow=down')).toBe('down');
	expect(pickShotBlow('?shotblow=up')).toBeNull();
});

describe.each(['battloid', 'battloid-lite'])('its legs (#4079), %s', (v) => {
	const dir = `public/assets/vermillion/${v}/`;
	const engine = new NullEngine();
	const { alignment } = CRAFTS[PLAYER_CRAFT];
	const FOOT = tuning.battloid.footHeight;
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

	const node = (re: RegExp) =>
		rig.transformNodes
			.find((n) => re.test(n.name))!
			.getAbsolutePosition()
			.clone();
	/** The machine in the flight frame (nose +z, right +x) as `gait` draws it. */
	const place = (gait: CarriedGait, stand = 1) => {
		leanOver(align, alignment, gait.lean);
		view.pose(1, gait, stand);
		align.position.y += gait.bob - view.sink();
		align.computeWorldMatrix(true);
		for (const n of align.getDescendants(false)) (n as TransformNode).computeWorldMatrix(true);
		const feet = { R: [] as Vector3[], L: [] as Vector3[] };
		let low = Infinity;
		for (const { leg, foot, node, at } of parts)
			for (const p of at) {
				const w = Vector3.TransformCoordinates(p, node.getWorldMatrix());
				low = Math.min(low, w.y);
				if (foot) feet[leg].push(w);
			}
		const mid = (of: Vector3[]) =>
			of.reduce((a, b) => a.add(b), new Vector3()).scaleInPlace(1 / of.length);
		return {
			low,
			feet: { R: mid(feet.R), L: mid(feet.L) },
			head: node(/Bone\.Head_\d+$/),
			knee: { R: node(/LEG\.LOWER\.R_/), L: node(/LEG\.LOWERx\.L_/) }
		};
	};

	it('takes a landing on its knees, forward, its feet where they were', () => {
		const up = place(STILL);
		for (const m of play(40, { landed: 62 })) {
			const at = place(answeredGait(STILL, m, STOOD));
			for (const leg of ['R', 'L'] as const) {
				expect(Vector3.Distance(at.feet[leg], up.feet[leg])).toBeLessThan(0.35);
				if (m.sink > 1.5) expect(at.knee[leg].z).toBeGreaterThan(up.knee[leg].z + 0.8);
			}
			expect(at.head.y).toBeLessThan(up.head.y - 0.8 * m.sink + 0.05);
			expect(at.low).toBeGreaterThan(-FOOT - 0.5);
		}
	});

	it('steps out the way a blow sends it, the other foot staying, none of it in the street', () => {
		const up = place(STILL);
		for (const from of ['front', 'back', 'left', 'right'] as const) {
			let far = 0;
			for (const m of play(60, { blow: hard(from) })) {
				const { feet, low } = place(answeredGait(STILL, m, STOOD));
				expect(low, from).toBeGreaterThan(-FOOT - 0.65);
				if (!m.step) continue;
				const [goes, stays] =
					m.step.foot === 'right' ? (['R', 'L'] as const) : (['L', 'R'] as const);
				const d = feet[goes].subtract(up.feet[goes]);
				far = Math.max(far, d.x * m.step.side + d.z * m.step.ahead);
				expect(Vector3.Distance(feet[stays], up.feet[stays]), from).toBeLessThan(0.6);
			}
			expect(far, from).toBeGreaterThan(1.2);
		}
	});

	it('slides with its feet out ahead of it and its head back, on the street', () => {
		for (const stand of [0.4, 0.7, 1]) {
			const m = { ...UNMOVED, slide: 1 };
			const was = place(STILL, stand);
			const at = place(answeredGait(STILL, m, { ...STOOD, stand }), stand);
			expect(at.feet.R.z, String(stand)).toBeGreaterThan(was.feet.R.z + 0.4);
			expect(at.head.z, String(stand)).toBeLessThan(was.head.z - 0.6);
			expect(at.low, String(stand)).toBeGreaterThan(was.low - 0.6);
		}
	});

	it('comes down onto one knee on the street and its head falls', () => {
		const up = place(STILL);
		const at = place(answeredGait(STILL, UNMOVED, { ...STOOD, downMs: 5000 }));
		expect(up.head.y - at.head.y).toBeGreaterThan(3);
		expect(Math.abs(at.knee.R.y - at.knee.L.y)).toBeGreaterThan(1.5);
		expect(at.low).toBeGreaterThan(-FOOT - 0.7);
		expect(at.low).toBeLessThan(-FOOT + 0.5);
	});
});
