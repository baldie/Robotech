// The Invid Soldiers of the Earth town, drawn (#3424): the model (./soldierModel) moved by
// what each one's core record says (./soldierMoves `liveAt`), the light at its fist as it
// calls, big enough to be seen up a street, and the thin line of its laser. It changes
// nothing: where one stands, what its arms do and what it hits are core's
// (core/earth/soldier), drawn between steps.
//
// The colours and the light's size are a guess (colour-lighting), not yet seen by David.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { RegisLine } from '../../core/earth/regis';
import { scoutUp, type Scout } from '../../core/earth/scout';
import { SOLDIER } from '../../core/earth/soldier';
import type { SoldierBeam } from '../../core/run';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { createLatePoses, reachOf } from './latePose';
import { followRegard, mindsNothing, regardOf, type Minding } from './regard';
import { saidBy } from './regisGesture';
import { createSoldierModel, loadSoldier, type SoldierModel } from './soldierModel';
import {
	createSoldierRig,
	liveAt,
	SIDLE,
	strike,
	type Living,
	type SoldierRig
} from './soldierMoves';

const LOOK = {
	/** The light at its fist: how wide as it comes on and at the end of the call (m), never less than this share of how far off it is, and its colour. */
	fist: { from: 0.18, to: 0.42, least: 0.017, colour: [1, 0.12, 0.5] },
	/** Its laser: how thick (m), how long it is seen (ms), and its colour. */
	beam: { thick: 0.045, ms: 170, colour: [1, 0.35, 0.5] }
} as const;
/** How soon it takes up its walk and gets over a blow (ms); an arm's way up and down (ms); down: how long it falls, and lies before it is gone. */
const EASE = { walk: 140, hit: 180 } as const;
/** While the Regis speaks through it (#3916): its arm up, then down on whoever it is about, over and over (ms). */
const SAYS = { everyMs: 2300, upMs: 800 } as const;
const ARM = { up: 330, down: 200, back: 550, aim: 380, lit: 120, kick: 380 } as const;
export const SOLDIER_FALL = { dropMs: 1200, goneMs: 8000 } as const;

/** What a body is still coming out of: eased here, never read by the rules. */
export interface Motion {
	walk: number;
	health: number;
	/** Its right arm, and its left. */
	up: number;
	down: number;
	aim: number;
	/** Ms since it fell; 0 while it is up. */
	fallen: number;
	/** What its eye is on, and what it was told (#4060). */
	readonly minds: Minding;
}

/** How much of its walk it is at: none of it off the ground (#4163), however fast it goes. */
const paceOf = (s: Scout) => (s.flight ? 0 : s.speed / SOLDIER.walk);
export const settledOn = (s: Scout): Motion => ({
	walk: paceOf(s),
	health: s.health.left,
	up: 0,
	down: 0,
	aim: 0,
	fallen: scoutUp(s) ? 0 : SOLDIER_FALL.goneMs,
	minds: mindsNothing()
});

const toward = (v: number, to: number, by: number) =>
	v < to ? Math.min(to, v + by) : Math.max(to, v - by);

/** `m` `ms` on, after `s`, the Regis speaking `line`, the colony at tick `mind`. */
export function follow(
	m: Motion,
	s: Scout,
	ms: number,
	line?: RegisLine | null,
	mind?: number
): void {
	// While the Regis speaks through it, it is hers.
	followRegard(m.minds, s, ms, line?.who === s.id ? undefined : mind);
	if (!scoutUp(s)) {
		m.fallen = Math.min(SOLDIER_FALL.goneMs, m.fallen + Math.max(1, ms));
		return;
	}
	const { point, laser } = s.soldier ?? {};
	m.walk += (paceOf(s) - m.walk) * (1 - Math.exp(-ms / EASE.walk));
	m.health += (s.health.left - m.health) * (1 - Math.exp(-ms / EASE.hit));
	const says = saidBy(line, s.id);
	// Its arm stays on the place a while after its order is given.
	const points = m.minds.following?.does === 'points';
	const beat = says ? says.ms % SAYS.everyMs : 0;
	const raised = says ? beat < SAYS.upMs : point?.phase === 'raise';
	const dropped = says ? beat >= SAYS.upMs : point?.phase === 'drop' || points;
	m.up = toward(m.up, raised ? 1 : 0, ms / (raised ? ARM.up : ARM.down));
	m.down = toward(m.down, dropped ? 1 : 0, ms / (dropped ? ARM.down : ARM.back));
	const aims = laser?.phase === 'aim' || (laser?.phase === 'rest' && laser.ms < ARM.kick);
	m.aim = toward(m.aim, aims ? 1 : 0, ms / ARM.aim);
}

/** `m` and `s` as a body to pose, `alpha` of the way through the step; null once it is gone. */
export function livingOf(m: Motion, s: Scout, alpha: number): Living | null {
	if (m.fallen >= SOLDIER_FALL.goneMs) return null;
	const { position: a } = s.before;
	const back = Math.hypot(s.position.x - a.x, s.position.z - a.z) * (1 - alpha);
	const rest = s.soldier?.laser?.phase === 'rest' ? s.soldier.laser.ms : Infinity;
	const smooth = (k: number) => k * k * (3 - 2 * k);
	const down = Math.min(1, m.fallen / SOLDIER_FALL.dropMs);
	return {
		steps: (s.walked - (s.flight ? 0 : back)) / SOLDIER.stride,
		walk: Math.min(1, m.walk),
		up: smooth(m.up),
		down: smooth(m.down),
		aim: smooth(m.aim),
		lit: rest < ARM.lit ? 1 : 0,
		kick: Math.max(0, 1 - rest / ARM.kick) ** 2,
		struck: Math.max(
			Math.min(1, ((m.health - s.health.left) / SOLDIER.health) * 4),
			s.knocked ? Math.min(1, s.knocked.ms / 700) : 0
		),
		fallen: down ** 2.4,
		duck: smooth(s.soldier?.duck ?? 0),
		// A shot, a blow and a doorway come first.
		regard: regardOf(m.minds, Math.max(m.aim, s.knocked ? 1 : 0, s.soldier?.duck ?? 0))
	};
}

export interface SoldierView {
	/** The Soldiers among `invid` as they are `alpha` of the way through the step. `clock`: the effects' own (ms), which stands still when the game does; `line`: what the Regis says through one of them (#3916); `mind`: the colony's tick, where they show what they notice and are told (#4060). */
	frame(
		invid: readonly Scout[],
		alpha: number,
		clock: number,
		line?: RegisLine | null,
		mind?: number
	): void;
	/** A laser fired. */
	fire(beam: SoldierBeam): void;
	/** Settles once there is something to draw them with. */
	readonly ready: Promise<void>;
	dispose(): void;
}

/** Bodies made at the load: as many as a wave ever has (core/earth/waveCounts `soldierCount`). */
const WAITING = 2;

interface Drawn {
	readonly model: SoldierModel;
	readonly rig: SoldierRig;
	/** The most any of it is from its root (m). */
	readonly reach: number;
	readonly light: Mesh;
	/** Where its right fist's light is, as its forearm has it. */
	readonly fist: { readonly node: TransformNode; readonly at: Vector3 } | null;
	/** Where its left forearm's muzzle is, which the laser comes out of. */
	readonly muzzle: { readonly node: TransformNode; readonly at: Vector3 } | null;
	motion: Motion;
	up: boolean;
}

/** `file` is a test's; the game fetches it. */
export function createSoldierView(scene: Scene, file = loadSoldier(scene)): SoldierView {
	let from: AssetContainer | null = null;
	let disposed = false;
	let last: number | null = null;
	const drawn = new Map<number, Drawn>();
	const spare: Drawn[] = [];
	const poses = createLatePoses(scene);
	const glowing = (name: string, colour: readonly [number, number, number]) => {
		const paint = new StandardMaterial(name, scene);
		paint.diffuseColor = Color3.Black();
		paint.specularColor = Color3.Black();
		paint.emissiveColor = new Color3(...colour);
		paint.disableLighting = true;
		paint.disableDepthWrite = true;
		paint.alphaMode = Constants.ALPHA_ADD;
		paint.alpha = 0.99;
		return paint;
	};
	const hidden = (mesh: Mesh, paint: StandardMaterial) => {
		mesh.material = paint;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.setEnabled(false);
		noShadow([mesh], 'vfx');
		return mesh;
	};
	const lightPaint = glowing('Invid Soldier light', LOOK.fist.colour);
	// Solid, not added to what is behind it: against the pale sand that would be white on white.
	lightPaint.alphaMode = Constants.ALPHA_COMBINE;
	const beamPaint = glowing('Invid Soldier laser', LOOK.beam.colour);
	const beams: { readonly mesh: Mesh; left: number }[] = [];
	const ready = file.then(
		(loaded) => {
			if (disposed) return loaded.dispose();
			from = loaded;
			// Copied and measured now, and not in the frame each first lands (#4134).
			for (let k = 0; k < WAITING; k++) {
				const body = make(loaded);
				body.model.root.setEnabled(false);
				spare.push({ ...body, motion: null!, up: false });
			}
		},
		(error: unknown) => console.error('The Invid Soldier could not load', error)
	);
	const fistOf = (model: SoldierModel, side: 'L' | 'R' = 'R'): Drawn['fist'] => {
		const node = model.root.getChildTransformNodes(false).find((n) => n.name === `Fore.${side}`);
		const at = model.meshes
			.find((m) => m.name.endsWith(`flash${side}`))
			?.getVerticesData(VertexBuffer.PositionKind);
		if (!node || !at?.length) return null;
		const middle = Vector3.Zero();
		for (let i = 0; i < at.length; i += 3)
			middle.addInPlaceFromFloats(at[i]!, at[i + 1]!, at[i + 2]!);
		middle.scaleInPlace(3 / at.length);
		return { node, at: middle.subtractInPlace(model.stands(`Fore.${side}`).at) };
	};
	let measured: SoldierRig | undefined;
	const make = (container: AssetContainer): Omit<Drawn, 'motion' | 'up'> => {
		const model = createSoldierModel(scene, container);
		const light = CreateSphere('Invid Soldier light', { diameter: 1, segments: 8 }, scene);
		return {
			model,
			rig: (measured = createSoldierRig(model, measured)),
			reach: reachOf(model.meshes),
			light: hidden(light, lightPaint),
			fist: fistOf(model),
			muzzle: fistOf(model, 'L')
		};
	};
	const bodyFor = (s: Scout, container: AssetContainer): Drawn =>
		Object.assign(spare.pop() ?? make(container), { motion: settledOn(s), up: scoutUp(s) });
	const lit = (d: Drawn, s: Scout) => {
		const point = s.soldier?.point;
		const on = scoutUp(s) && point?.phase === 'raise' && d.motion.up > 0.5 && !!d.fist;
		if (d.light.isEnabled(false) !== on) d.light.setEnabled(on);
		if (!on || !d.fist || !point) return;
		poses.settle(d.model.root);
		d.model.root.computeWorldMatrix(true);
		// Its forearm and all that carries it.
		const chain: TransformNode[] = [];
		for (let n: TransformNode | null = d.fist.node; n; n = n.parent as TransformNode | null)
			chain.unshift(n);
		for (const n of chain) n.computeWorldMatrix(true);
		Vector3.TransformCoordinatesToRef(d.fist.at, d.fist.node.getWorldMatrix(), d.light.position);
		const { from: a, to: b, least } = LOOK.fist;
		const eye = scene.activeCamera?.globalPosition;
		const off = eye ? Vector3.Distance(eye, d.light.position) : 0;
		const k = Math.min(1, point.ms / SOLDIER.point.raiseMs);
		d.light.scaling.setAll(Math.max(a + (b - a) * k, off * least));
	};
	/** Where the left muzzle of the Soldier that fired (the nearest to `at`, which is on its centre line) is now. */
	const muzzleOf = (at: { x: number; z: number }): Vector3 | null => {
		let best: Drawn | null = null;
		let near = Infinity;
		for (const d of drawn.values()) {
			if (!d.muzzle || !d.model.root.isEnabled(false)) continue;
			const { x, z } = d.model.root.position;
			const gap = (x - at.x) ** 2 + (z - at.z) ** 2;
			if (gap < near) [best, near] = [d, gap];
		}
		if (!best?.muzzle) return null;
		poses.settle(best.model.root);
		best.model.root.computeWorldMatrix(true);
		const chain: TransformNode[] = [];
		for (let n: TransformNode | null = best.muzzle.node; n; n = n.parent as TransformNode | null)
			chain.unshift(n);
		for (const n of chain) n.computeWorldMatrix(true);
		return Vector3.TransformCoordinates(best.muzzle.at, best.muzzle.node.getWorldMatrix());
	};
	return {
		ready,
		fire({ from: a, to: b }) {
			let beam = beams.find((x) => x.left <= 0);
			if (!beam) {
				const mesh = CreateCylinder(
					'Invid Soldier laser',
					{ height: 1, diameter: 1, tessellation: 6 },
					scene
				);
				beams.push((beam = { mesh: hidden(mesh, beamPaint), left: 0 }));
			}
			const end = new Vector3(b.x, b.y, b.z);
			// Out of its raised left forearm, where the muzzle lights: what it hits is the core's, not this.
			const start = muzzleOf(a) ?? new Vector3(a.x, a.y, a.z);
			const way = end.subtract(start);
			const long = way.length();
			beam.mesh.position.copyFrom(start.add(end).scaleInPlace(0.5));
			beam.mesh.scaling.set(LOOK.beam.thick, Vector3.Distance(start, end), LOOK.beam.thick);
			beam.mesh.rotation.set(
				Math.acos(Math.max(-1, Math.min(1, way.y / Math.max(1e-6, long)))),
				Math.atan2(way.x, way.z),
				0
			);
			beam.mesh.setEnabled(true);
			beam.left = LOOK.beam.ms;
		},
		frame(invid, alpha, clock, line, mind) {
			const ms = last === null ? 0 : Math.min(250, Math.max(0, clock - last));
			last = clock;
			for (const b of beams) {
				if (b.left <= 0) continue;
				b.left -= ms;
				const k = Math.max(0, b.left / LOOK.beam.ms);
				b.mesh.scaling.x = b.mesh.scaling.z = LOOK.beam.thick * k;
				if (b.left <= 0) b.mesh.setEnabled(false);
			}
			if (!from) return;
			const soldiers = invid.filter((s) => s.kind === 'soldier');
			for (const [id, d] of drawn)
				if (!soldiers.some((s) => s.id === id)) {
					d.model.root.setEnabled(false);
					d.light.setEnabled(false);
					spare.push(d);
					drawn.delete(id);
				}
			for (const s of soldiers) {
				let d = drawn.get(s.id);
				if (!d) drawn.set(s.id, (d = bodyFor(s, from)));
				const up = scoutUp(s);
				if (up && (!d.up || s.health.left > d.motion.health + 1e-6)) d.motion = settledOn(s);
				d.up = up;
				follow(d.motion, s, ms, line, mind);
				const { model, rig } = d;
				const { root } = model;
				const { position: a, heading: h } = s.before;
				const { position: b } = s;
				root.position.set(
					a.x + (b.x - a.x) * alpha,
					a.y + (b.y - a.y) * alpha,
					a.z + (b.z - a.z) * alpha
				);
				const turn = s.heading - h;
				root.rotation.y = h + Math.atan2(Math.sin(turn), Math.cos(turn)) * alpha;
				const living = livingOf(d.motion, s, alpha);
				// A shoulder first through a doorway.
				if (living && up) root.rotation.y += SIDLE.turn * (living.duck ?? 0);
				if (root.isEnabled(false) !== !!living) root.setEnabled(!!living);
				if (living)
					poses.hold(root, d.reach, () => strike(model, liveAt(living, SOLDIER.stride), rig));
				lit(d, s);
			}
		},
		dispose() {
			disposed = true;
			poses.dispose();
			for (const { model, light } of [...drawn.values(), ...spare]) {
				model.dispose();
				light.dispose();
			}
			for (const { mesh } of beams) mesh.dispose();
			drawn.clear();
			spare.length = beams.length = 0;
			lightPaint.dispose();
			beamPaint.dispose();
			from?.dispose();
		}
	};
}
