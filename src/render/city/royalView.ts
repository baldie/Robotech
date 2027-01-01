// The Royal Command Battloids of the Earth town, drawn (#3432): the model (./royalModel)
// held as each one's core record says (./royalLive), and its missiles in the air. It
// changes nothing: where one is, what it does and what it hits are core's
// (core/earth/royal, royalStep), drawn between steps. The ball at its gun's mouth is
// handed on (`balls`), to be drawn with the other Invid's (./discView).
//
// The missiles' look is a guess (colour-lighting, silhouettes), not yet seen by David.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { HUES, ROYAL, type RoyalHue } from '../../core/earth/royal';
import { SWARM, type SwarmMissile } from '../../core/earth/royalSwarm';
import { BODY_FALL, overBy } from '../../core/earth/bodyFall';
import type { RegisLine } from '../../core/earth/regis';
import { scoutUp, type Scout } from '../../core/earth/scout';
import { CAP_ROYALS } from '../../core/earth/waveCounts';
import { isSmoking } from '../../core/combat/damage';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { barrelsOf } from './barrels';
import { createLatePoses, reachOf } from './latePose';
import type { Ball } from './discView';
import { followRegard, mindsNothing, regardOf, type Minding } from './regard';
import { armsOf, followSays, saysNothing, type Says } from './regisGesture';
import { liveAt, type RoyalLiving } from './royalLive';
import { createRoyalModel, loadRoyal, type RoyalModel, type RoyalPaint } from './royalModel';
import { createRoyalRig, FLIGHT, strike, type RoyalRig } from './royalMoves';

/** How soon it takes up a pose and lets it go (ms); its gun coming half up and sinking again, over and over, as it waits; a kick; and down: how long it falls over, and lies before it is gone. */
const EASE = {
	arm: 380,
	guard: ROYAL.guard.reactMs,
	pods: 420,
	air: 650,
	crouch: 380,
	bank: 300,
	hit: 200,
	waverMs: 5200,
	kick: 260,
	// On its face at 0.88 of it (./royalMoves `down`), just as core has its body hit the ground (#4333).
	down: BODY_FALL.royalCommand.hitMs / 0.88,
	gone: 9000
} as const;
/** A missile: how long and thick it is, and the hot trail behind it (m); and their colours. */
const MISSILE = {
	long: 0.95,
	thick: 0.24,
	trail: 3.2,
	wide: 0.34,
	body: [0.16, 0.12, 0.26],
	hot: [1, 0.55, 0.78]
} as const;
/** Up to six Battloids' swarms in the air at once (#4360). */
const SLOTS = SWARM.count * 6;
/** Bodies pre-allocated at load by paint: 1 pink, 1 green, and up to `CAP_ROYALS` (4) black (#3716, #4360). */
const WAITING: Readonly<Record<RoyalHue, number>> = { pink: 1, green: 1, black: CAP_ROYALS };

/** What a body is still coming out of: eased here, never read by the rules. */
interface Motion {
	air: number;
	crouch: number;
	bank: number;
	point: number;
	aim: number;
	guard: number;
	pods: number;
	waver: number;
	waits: number;
	health: number;
	since: number;
	gone: number;
	/** Ms since it came to lie; 0 till then. */
	fallen: number;
	s: number;
	/** Its arm up to call, how far down the place it points at is (radians), and what its eye is on (#4060). */
	call: number;
	down: number;
	readonly says: Says;
	readonly minds: Minding;
}
/** How much slower its eye is than a Soldier's. */
const HEAVY = 1.2;
/** Its shoulder is this far over its feet, and its arm goes down no further than this (m, radians). */
const ARM = { high: 6, most: 0.8 } as const;
const settledOn = (s: Scout): Motion => ({
	air: s.flight ? 1 : 0,
	crouch: 0,
	bank: 0,
	point: 0,
	aim: 0,
	guard: 0,
	pods: 0,
	waver: 0,
	waits: 0,
	health: s.health.left,
	since: Infinity,
	gone: 0,
	fallen: scoutUp(s) ? 0 : EASE.gone,
	s: s.id * 1.7,
	call: 0,
	down: 0,
	says: saysNothing(),
	minds: mindsNothing()
});

const toward = (v: number, to: number, by: number) =>
	v < to ? Math.min(to, v + by) : Math.max(to, v - by);
const smooth = (k: number) => k * k * (3 - 2 * k);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** `m` `ms` on, after `s`, the Regis speaking `line`, the colony at tick `mind`. */
function follow(m: Motion, s: Scout, ms: number, line?: RegisLine | null, mind?: number): void {
	followRegard(m.minds, s, ms, line?.who === s.id ? undefined : mind, HEAVY);
	followSays(m.says, line, s.id, ms);
	m.s += ms / 1000;
	m.health += (s.health.left - m.health) * (1 - Math.exp(-ms / EASE.hit));
	if (!scoutUp(s)) {
		m.fallen = Math.min(EASE.gone, overBy(m.fallen, s, 'royalCommand', !!s.flight, ms));
		return;
	}
	const { phase, act, point, roused, ms: into } = s.royal!;
	const down = phase === 'ground' || phase === 'lifts';
	m.air = toward(m.air, down ? 0 : 1, ms / EASE.air);
	const bent = phase === 'lifts' || (phase === 'ground' && into < 450);
	m.crouch = toward(m.crouch, bent ? 1 : 0, ms / EASE.crouch);
	const turning = ms > 0 ? wrap(s.heading - s.before.heading) * 60 : 0;
	const bank = s.speed > 5 ? Math.max(-0.4, Math.min(0.4, -0.18 * turning)) : 0;
	m.bank += (bank - m.bank) * (1 - Math.exp(-ms / EASE.bank));
	const on = (v: number, up: boolean, over: number) => toward(v, up ? 1 : 0, ms / over);
	// Its call is one thing and where it sends them another; without the colony's mind both are one arm out.
	const { following } = m.minds;
	const calls = following?.does === 'calls';
	const points = mind === undefined ? !!point : following?.does === 'points';
	const free = act?.kind !== 'pods';
	m.call = on(m.call, calls && free, EASE.arm);
	m.point = on(m.point, points && free, EASE.arm);
	if (following?.at && points) {
		const { at } = following;
		const off = Math.hypot(at.x - s.position.x, at.z - s.position.z);
		const under = s.position.y + ARM.high - ('y' in at ? at.y : s.position.y);
		const to = Math.atan2(under, Math.max(1, off));
		m.down += (Math.max(0, Math.min(ARM.most, to)) - m.down) * (1 - Math.exp(-ms / EASE.hit));
	} else if (!m.point) m.down = 0;
	m.aim = on(m.aim, act?.kind === 'gun', EASE.arm);
	m.guard = on(m.guard, act?.kind === 'guard', EASE.guard);
	const opens =
		act?.kind === 'pods' &&
		act.ms < ROYAL.missiles.openMs + HUES[s.royal!.hue].missiles * ROYAL.missiles.everyMs + 100;
	m.pods = on(m.pods, opens, EASE.pods);
	// Waiting with them in its eye: up it comes, half way, and sinks again.
	const waits = !roused && s.alert.state === 'spotted' && s.alert.sees && !act;
	m.waits = waits ? m.waits + ms : 0;
	const k = (m.waits % EASE.waverMs) / EASE.waverMs;
	m.waver = on(m.waver, waits && k > 0.12 && k < 0.62, EASE.arm * 1.8);
	const count = act?.kind === 'pods' ? act.gone : act?.kind === 'gun' && act.fired ? 1 : 0;
	m.since = count > m.gone ? 0 : m.since + ms;
	m.gone = count;
}

/** `m` and `s` as a body to pose; null once it is gone. */
function livingOf(m: Motion, s: Scout): RoyalLiving | null {
	if (m.fallen >= EASE.gone) return null;
	const { act, lean, hue } = s.royal!;
	const warms = act?.kind === 'gun' && !act.fired ? act.ms / HUES[hue].warnMs : 0;
	const kick = Math.max(0, 1 - m.since / EASE.kick) ** 2;
	return {
		air: m.air,
		lean: smooth(lean),
		bank: m.bank,
		s: m.s,
		crouch: smooth(m.crouch),
		point: smooth(m.point),
		waver: smooth(m.waver),
		aim: smooth(m.aim),
		guard: smooth(m.guard),
		pods: smooth(m.pods),
		kick,
		lit: act?.kind === 'gun' ? Math.max(0.7 * warms, kick) : 0,
		struck: Math.min(1, ((m.health - s.health.left) / HUES[hue].health) * 6),
		hurt: isSmoking(s.health) || !scoutUp(s) ? 1 : 0,
		fallen: Math.min(1, m.fallen / EASE.down),
		call: smooth(m.call),
		down: m.down,
		says: armsOf(m.says),
		// Its gun, its shields, its pods, a blow and flat out flight come first.
		regard: regardOf(m.minds, s.knocked ? 1 : Math.max(m.aim, m.guard, m.pods, m.point))
	};
}

export interface RoyalView {
	/**
	 * The Royal Command Battloids among `invid` as they are `alpha` of the way through the
	 * step, and the `swarm` in the air. `clock`: the effects' own (ms), which stands still when the game does.
	 * `mind`: the colony's tick, where they show what they notice and say (#4060).
	 * `line`: what the Regis says through a black Battloid (#3916, #4360).
	 */
	frame(
		invid: readonly Scout[],
		swarm: readonly SwarmMissile[] | undefined,
		alpha: number,
		clock: number,
		mind?: number,
		line?: RegisLine | null
	): void;
	/** The balls at their guns' mouths, as last drawn. */
	balls(): readonly Ball[];
	/** Settles once there is something to draw them with. */
	readonly ready: Promise<void>;
	dispose(): void;
}

interface Drawn {
	readonly model: RoyalModel;
	readonly rig: RoyalRig;
	/** The most any of it is from its root (m). */
	readonly reach: number;
	readonly mouth: ReturnType<typeof barrelsOf>;
	readonly hue: RoyalHue;
	motion: Motion;
	up: boolean;
}
/** Whose paint each is in. */
const PAINT = { pink: 'Sera', green: 'Corg', black: 'Black' } as const satisfies Record<
	RoyalHue,
	RoyalPaint
>;
/** The files read, and which are drawn from each: the black ones (#4359) from Sera's, whose sheet is theirs. */
const FILES = [
	['Sera', ['pink', 'black']],
	['Corg', ['green']]
] as const satisfies readonly (readonly [RoyalPaint, readonly RoyalHue[]])[];

/** `load` is a test's; the game fetches them. */
export function createRoyalView(
	scene: Scene,
	load: (paint: RoyalPaint) => Promise<AssetContainer> = (paint) => loadRoyal(scene, paint)
): RoyalView {
	const from = new Map<RoyalHue, AssetContainer>();
	let disposed = false;
	let last: number | null = null;
	let balls: Ball[] = [];
	const drawn = new Map<number, Drawn>();
	/** Dead Battloid ids that have finished fading out and returned their body to `spare` mid-wave (#4360). */
	const retired = new Set<number>();
	/** Bodies let go of, in each paint. */
	const spare: Record<RoyalHue, Drawn[]> = { pink: [], green: [], black: [] };
	const ready = Promise.all(
		FILES.map(([paint, hues]) =>
			load(paint).then(
				(it) => {
					if (disposed) it.dispose();
					else
						for (const hue of hues) {
							from.set(hue, it);
							// Copied now, and not in the frame each first flies in (#3716, #4360).
							for (let k = 0; k < WAITING[hue]; k++) {
								const body = make(hue, it);
								body.model.root.setEnabled(false);
								spare[hue].push({ ...body, motion: null!, up: false });
							}
						}
				},
				(error: unknown) => console.error('The Royal Command Battloid could not load', error)
			)
		)
	).then(() => undefined);
	const missiles = createMissiles(scene);
	const poses = createLatePoses(scene);
	const make = (hue: RoyalHue, container: AssetContainer) => {
		const model = createRoyalModel(scene, container, PAINT[hue]);
		return {
			hue,
			model,
			rig: createRoyalRig(model),
			reach: reachOf(model.meshes),
			mouth: barrelsOf(model, 'muzzle', ['Fore.R'])
		};
	};
	const bodyFor = (s: Scout, container: AssetContainer): Drawn => {
		const { hue } = s.royal!;
		const body = spare[hue].pop() ?? make(hue, container);
		return Object.assign(body, { motion: settledOn(s), up: scoutUp(s) });
	};
	return {
		ready,
		balls: () => balls,
		frame(invid, swarm, alpha, clock, mind, said) {
			const ms = last === null ? 0 : Math.min(250, Math.max(0, clock - last));
			last = clock;
			missiles.frame(swarm ?? [], alpha);
			balls = [];
			const royals = invid.filter((s) => s.royal);
			for (const id of retired) if (!royals.some((s) => s.id === id)) retired.delete(id);
			for (const [id, d] of drawn)
				if (!royals.some((s) => s.id === id)) {
					d.model.root.setEnabled(false);
					spare[d.hue].push(d);
					drawn.delete(id);
				}
			for (const s of royals) {
				const up = scoutUp(s);
				if (retired.has(s.id)) {
					if (!up) continue;
					retired.delete(s.id);
				}
				let d = drawn.get(s.id);
				const file = from.get(s.royal!.hue);
				if (!d && !file) continue;
				if (!d) drawn.set(s.id, (d = bodyFor(s, file!)));
				if (up && (!d.up || s.health.left > d.motion.health + 1e-6)) d.motion = settledOn(s);
				d.up = up;
				follow(d.motion, s, ms, said, mind);
				const { model, rig } = d;
				const { root } = model;
				const living = livingOf(d.motion, s);
				if (root.isEnabled(false) !== !!living) root.setEnabled(!!living);
				if (!living) {
					if (!up) {
						spare[d.hue].push(d);
						drawn.delete(s.id);
						retired.add(s.id);
					}
					continue;
				}
				const { position: a, heading: h } = s.before;
				const { position: b } = s;
				// In the air the model hangs this far over its own middle; core has its feet.
				const hangs = living.fallen > 0 ? 0 : FLIGHT.high * living.air;
				root.position.set(
					a.x + (b.x - a.x) * alpha,
					a.y + (b.y - a.y) * alpha - hangs,
					a.z + (b.z - a.z) * alpha
				);
				root.rotation.y = h + wrap(s.heading - h) * alpha;
				poses.hold(root, d.reach, () => strike(model, liveAt(living), rig));
				const act = s.royal!.act;
				if (up && act?.kind === 'gun' && !act.fired) {
					poses.settle(root);
					balls.push(
						...d
							.mouth()
							.map((at) => ({ at, swell: Math.min(1, act.ms / HUES[s.royal!.hue].warnMs) }))
					);
				}
			}
		},
		dispose() {
			disposed = true;
			poses.dispose();
			for (const { model } of [...drawn.values(), ...Object.values(spare).flat()]) model.dispose();
			drawn.clear();
			for (const bodies of Object.values(spare)) bodies.length = 0;
			missiles.dispose();
			for (const it of from.values()) it.dispose();
		}
	};
}

/** The missiles in the air: a dark body each, and the hot tail behind it. Two draws, and none while there are none. */
function createMissiles(scene: Scene) {
	const paint = (name: string, colour: readonly [number, number, number]) => {
		const it = new StandardMaterial(name, scene);
		it.diffuseColor = Color3.Black();
		it.specularColor = Color3.Black();
		it.emissiveColor = new Color3(...colour);
		it.disableLighting = true;
		return it;
	};
	const pool = (name: string, colour: readonly [number, number, number], mesh: Mesh) => {
		// Along its own way: its top end ahead, its middle at 0.
		mesh.rotation.x = Math.PI / 2;
		mesh.bakeCurrentTransformIntoVertices();
		mesh.material = paint(name, colour);
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.alwaysSelectAsActiveMesh = true;
		const at = new Float32Array(SLOTS * 16);
		mesh.thinInstanceSetBuffer('matrix', at, 16, false);
		mesh.thinInstanceCount = 0;
		mesh.setEnabled(false);
		noShadow([mesh], 'vfx');
		return { mesh, at };
	};
	const { long, thick, trail, wide, body, hot } = MISSILE;
	const cone = (name: string, height: number, front: number, back: number) =>
		CreateCylinder(
			name,
			{ height, diameterTop: front, diameterBottom: back, tessellation: 7 },
			scene
		);
	const bodies = pool('Royal missile', body, cone('Royal missile', long, thick * 0.3, thick));
	const tails = pool('Royal missile tail', hot, cone('Royal missile tail', 1, wide, 0.02));
	const [at, way, size, turn, one] = [
		new Vector3(),
		new Vector3(),
		new Vector3(),
		new Quaternion(),
		new Matrix()
	];
	return {
		frame(swarm: readonly SwarmMissile[], alpha: number) {
			const n = Math.min(SLOTS, swarm.length);
			for (let k = 0; k < n; k++) {
				const m = swarm[k]!;
				const on = (c: 'x' | 'y' | 'z') => m.before[c] + (m.at[c] - m.before[c]) * alpha;
				way.set(m.dir.x, m.dir.y, m.dir.z);
				Quaternion.RotationYawPitchRollToRef(
					Math.atan2(m.dir.x, m.dir.z),
					-Math.asin(Math.max(-1, Math.min(1, m.dir.y))),
					0,
					turn
				);
				at.set(on('x'), on('y'), on('z'));
				size.setAll(1);
				Matrix.ComposeToRef(size, turn, at, one);
				one.copyToArray(bodies.at, k * 16);
				// It grows out behind as it gathers speed.
				const tail = trail * Math.min(1, 0.25 + m.ageMs / 700);
				at.subtractInPlace(way.scaleInPlace((long + tail) / 2));
				size.set(1, 1, tail);
				Matrix.ComposeToRef(size, turn, at, one);
				one.copyToArray(tails.at, k * 16);
			}
			for (const { mesh } of [bodies, tails]) {
				mesh.thinInstanceCount = n;
				if (n) mesh.thinInstanceBufferUpdated('matrix');
				if (mesh.isEnabled(false) !== n > 0) mesh.setEnabled(n > 0);
			}
		},
		dispose() {
			for (const { mesh } of [bodies, tails]) {
				mesh.material?.dispose();
				mesh.dispose();
			}
		}
	};
}
