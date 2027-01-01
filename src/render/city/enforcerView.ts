// The Invid Enforcer of the Earth town, drawn (#3426): the model (./enforcerModel) held as
// its core record says (./enforcerLive), the three rounds coming on in each of its big
// guns, and their two beams running together into one thick one, for as long as core has
// it on. It changes nothing: where it stands, what it fires at and what that hits are
// core's (core/earth/enforcer, enforcerStep), drawn between steps.
//
// The beam's colours and thickness are a guess (colour-lighting), not yet seen by David.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { chinOf, ENFORCER, lightsOf } from '../../core/earth/enforcer';
import { BEAM, type BeamLine } from '../../core/earth/enforcerBeam';
import { ENFORCER_FALL, into } from '../../core/earth/enforcerBody';
import { swell } from '../../core/earth/invidDiscs';
import type { RegisLine } from '../../core/earth/regis';
import { scoutUp, type Scout } from '../../core/earth/scout';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { barrelsOf } from './barrels';
import { createLatePoses, reachOf } from './latePose';
import { followRegard, mindsNothing, regardOf, type Minding } from './regard';
import { armsOf, followSays, saysNothing, type Says } from './regisGesture';
import { liveAt, type EnforcerLiving } from './enforcerLive';
import { createEnforcerModel, loadEnforcer, type EnforcerModel } from './enforcerModel';
import { ACTS, createEnforcerRig, poseAt, strike, type EnforcerRig } from './enforcerMoves';

const LOOK = {
	/** Its two beams run together this far ahead of its muzzles (m), each this thick to there. */
	merge: 7,
	thin: 0.28,
	/** The white of it, against how thick core has it, and the pink round that. */
	core: 0.62,
	halo: 1.3,
	/** The glare where it goes in, out and ends (m), and the ball at a chin gun. */
	glare: 1.5,
	ball: 0.4,
	white: [1, 0.93, 0.97],
	pink: [1, 0.22, 0.55],
	/** It comes on, and dies, in this long (ms). */
	onMs: 90,
	offMs: 160
} as const;
/** How soon it takes up its walk, brings its guns to bear and gets over a blow (ms); down: how long it lies before it sinks away, and that. */
const EASE = { walk: 320, aim: 500, hit: 260, shove: 700, gone: 12_000, sink: 2500 } as const;

/** What a body is still coming out of: eased here, never read by the rules. */
interface Motion {
	ahead: number;
	round: number;
	aim: number;
	bows: number;
	health: number;
	/** Ms since its beam came on; and since it fell, 0 while it is up. */
	fired: number;
	fallen: number;
	/** The Regis speaking through it (#3916). */
	readonly says: Says;
	/** What its eye is on, and what it was told (#4060). */
	readonly minds: Minding;
}
/** How much slower its eye is than a Soldier's: it is a great weight to bring round. */
const HEAVY = 2.4;
const settledOn = (s: Scout): Motion => ({
	ahead: 0,
	round: 0,
	aim: 0,
	bows: 0,
	health: s.health.left,
	fired: Infinity,
	fallen: scoutUp(s) || s.drop || s.enforcer?.fall?.hit === false ? 0 : EASE.gone,
	says: saysNothing(),
	minds: mindsNothing()
});

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const near = (v: number, to: number, by: number) =>
	v < to ? Math.min(to, v + by) : Math.max(to, v - by);
const smooth = (k: number) => k * k * (3 - 2 * k);

/** `m` `ms` on, after `s`, the Regis speaking `line`, the colony at tick `mind`. */
function follow(m: Motion, s: Scout, ms: number, line?: RegisLine | null, mind?: number): void {
	// While the Regis speaks through it, it is hers.
	followRegard(m.minds, s, ms, line?.who === s.id ? undefined : mind, HEAVY);
	followSays(m.says, line, s.id, ms);
	if (!scoutUp(s)) {
		// Over as far as core has it, so it is down as its crash is heard (#4167); in the air it goes over sooner, and no further.
		const { hitMs, air } = ENFORCER_FALL;
		const by = Math.max(1, ms);
		const to = s.drop ? Math.min(hitMs, m.fallen + by * air) : m.fallen + by;
		m.fallen = Math.min(EASE.gone, Math.max(m.fallen, to, s.enforcer!.fall?.ms ?? 0));
		return;
	}
	const { phase, ms: into, gun, tread, treadBefore } = s.enforcer!;
	const trod = tread - treadBefore;
	const { position: a, heading } = s.before;
	const gone = Math.hypot(s.position.x - a.x, s.position.z - a.z);
	// How much of each footfall is a stride, and how much a turn on the spot.
	const to = {
		ahead: trod > 1e-6 ? Math.min(1, gone / (trod * ENFORCER.stride)) : 0,
		round: trod > 1e-6 ? wrap(s.heading - heading) / (trod * ENFORCER.pivot) : 0
	};
	const by = ms / EASE.walk;
	m.ahead = near(m.ahead, to.ahead, by);
	m.round = near(m.round, Math.max(-1, Math.min(1, to.round)), by);
	m.health += (s.health.left - m.health) * (1 - Math.exp(-ms / EASE.hit));
	m.aim = near(m.aim, phase === 'walk' ? 0 : 1, ms / EASE.aim);
	m.bows = near(m.bows, gun.heldMs === null ? 0 : 1, ms / EASE.aim);
	m.fired = phase === 'beam' ? into : phase === 'cool' ? into + ENFORCER.beam.beamMs : Infinity;
}

/** Where the two beams of `s` run together, from its own feet. */
export function mergeOf(s: Scout): EnforcerLiving['point'] {
	const { muzzle, at } = ENFORCER;
	const { aim, line } = s.enforcer!;
	const ahead = muzzle.z + LOOK.merge;
	const to = line?.to ?? (aim && { ...aim, y: aim.y + at });
	if (!to) return { up: muzzle.y - 1, ahead };
	const far = into(s, to);
	const slope = (far.y - muzzle.y) / Math.max(1, far.z - muzzle.z);
	return { up: muzzle.y + slope * LOOK.merge, ahead };
}

/** `s` as a body to pose, `alpha` of the way through the step. */
export function livingOf(m: Motion, s: Scout, alpha: number, point = mergeOf(s)): EnforcerLiving {
	const { tread, treadBefore, gun, phase } = s.enforcer!;
	const shoves = m.fired < ENFORCER.beam.beamMs ? 0.5 + 0.5 * Math.exp(-m.fired / 180) : 0;
	return {
		tread: treadBefore + (tread - treadBefore) * alpha,
		ahead: m.ahead,
		round: m.round,
		aim: smooth(m.aim),
		point,
		shove: Math.min(1, m.fired / 40) * shoves,
		ports: lightsOf(s.enforcer!),
		chin: swell(gun),
		bows: smooth(m.bows),
		struck: Math.min(1, ((m.health - s.health.left) / ENFORCER.health) * 12),
		look:
			phase === 'walk' && m.ahead < 0.1 ? 0.45 * Math.sin((s.mind.dwellMs / 1750) * Math.PI) : 0,
		says: armsOf(m.says),
		// Its guns and a blow come first.
		regard: regardOf(m.minds, s.knocked ? 1 : Math.max(m.aim, m.bows))
	};
}

export interface EnforcerView {
	/** The Enforcers among `invid` as they are `alpha` of the way through the step. `clock`: the effects' own (ms), which stands still when the game does; `line`: what the Regis says through one of them (#3916); `mind`: the colony's tick, where they show what they notice and are told (#4060). */
	frame(
		invid: readonly Scout[],
		alpha: number,
		clock: number,
		line?: RegisLine | null,
		mind?: number
	): void;
	/** Settles once there is something to draw them with. */
	readonly ready: Promise<void>;
	dispose(): void;
}

interface Drawn {
	readonly model: EnforcerModel;
	readonly rig: EnforcerRig;
	/** The most any of it is from its root (m). */
	readonly reach: number;
	readonly mouths: ReturnType<typeof barrelsOf>;
	motion: Motion;
	up: boolean;
	line: BeamLine | null;
	/** Ms its beam has left to die in. */
	dying: number;
}

/** `file` is a test's; the game fetches it. */
export function createEnforcerView(scene: Scene, file = loadEnforcer(scene)): EnforcerView {
	let from: AssetContainer | null = null;
	let disposed = false;
	let last: number | null = null;
	const drawn = new Map<number, Drawn>();
	const spare: Drawn[] = [];
	const poses = createLatePoses(scene);
	const glowing = (name: string, colour: readonly [number, number, number], alpha: number) => {
		const paint = new StandardMaterial(name, scene);
		paint.diffuseColor = Color3.Black();
		paint.specularColor = Color3.Black();
		paint.emissiveColor = new Color3(...colour);
		paint.disableLighting = true;
		paint.disableDepthWrite = true;
		paint.alphaMode = Constants.ALPHA_COMBINE;
		paint.alpha = alpha;
		return paint;
	};
	const white = glowing('Invid Enforcer beam', LOOK.white, 0.95);
	const pink = glowing('Invid Enforcer beam halo', LOOK.pink, 0.5);
	const vfx = (mesh: Mesh, paint: StandardMaterial) => {
		mesh.material = paint;
		mesh.renderingGroupId = WORLD_GROUP;
		// The white of it over the pink.
		mesh.alphaIndex = paint === white ? 2 : 1;
		mesh.isPickable = false;
		mesh.setEnabled(false);
		noShadow([mesh], 'vfx');
		// Built now, so the first beam builds no shader.
		void paint.forceCompilationAsync(mesh).catch(() => undefined);
		return mesh;
	};
	const rods: Mesh[] = [];
	const balls: Mesh[] = [];
	const rod = (k: number, paint: StandardMaterial): Mesh => {
		const old = rods[k];
		if (old) return old;
		const mesh = CreateCylinder(
			'Invid Enforcer beam',
			{ height: 1, diameter: 1, tessellation: 12 },
			scene
		);
		// Stretched before its shader is built (#3625): Babylon builds another for a mesh
		// scaled unevenly, as every rod of the beam is once it is laid (as ./gazeView, #3283).
		mesh.scaling.set(1, 2, 1);
		mesh.computeWorldMatrix(true);
		return (rods[k] = vfx(mesh, paint));
	};
	const ball = (k: number) =>
		(balls[k] ??= vfx(
			CreateSphere('Invid Enforcer glare', { diameter: 2, segments: 10 }, scene),
			pink
		));
	for (let k = 0; k < 12; k++) rod(k, k % 2 ? pink : white);
	for (let k = 0; k < 10; k++) ball(k);
	const [a, b] = [new Vector3(), new Vector3()];
	const lay = (mesh: Mesh, p: Vec3, q: Vec3, thick: number) => {
		a.set(p.x, p.y, p.z);
		b.set(q.x, q.y, q.z);
		const long = Vector3.Distance(a, b);
		mesh.setEnabled(long > 0.01);
		mesh.position.copyFrom(a).addInPlace(b).scaleInPlace(0.5);
		mesh.scaling.set(thick, long, thick);
		mesh.rotation.set(
			Math.acos(Math.max(-1, Math.min(1, (q.y - p.y) / Math.max(1e-6, long)))),
			Math.atan2(q.x - p.x, q.z - p.z),
			0
		);
	};
	/** The beam of `d` along `line`, `k` (0 to 1) of its thickness; how many balls of light it took. */
	const shines = (
		d: Drawn,
		line: BeamLine,
		k: number,
		clock: number,
		lit: number,
		beamIndex: number
	): number => {
		const base = beamIndex * 6;
		const thick = 2 * BEAM.radius * k * (1 + 0.07 * Math.sin(clock * 0.09));
		const [dx, dy, dz] = [
			line.to.x - line.from.x,
			line.to.y - line.from.y,
			line.to.z - line.from.z
		];
		const long = Math.hypot(dx, dy, dz) || 1;
		const m = Math.min(LOOK.merge, long * 0.6) / long;
		const merge = { x: line.from.x + dx * m, y: line.from.y + dy * m, z: line.from.z + dz * m };
		lay(rod(base, white), merge, line.to, thick * LOOK.core);
		lay(rod(base + 1, pink), merge, line.to, thick * LOOK.halo);
		d.mouths().forEach((mouth, side) => {
			lay(rod(base + 2 + side * 2, white), mouth, merge, 2 * LOOK.thin * k);
			lay(rod(base + 3 + side * 2, pink), mouth, merge, 4 * LOOK.thin * k);
		});
		const mesh = ball(lit++);
		mesh.setEnabled(true);
		mesh.position.set(line.to.x, line.to.y, line.to.z);
		mesh.scaling.setAll(LOOK.glare * k * (0.85 + 0.15 * Math.sin(clock * 0.05 + lit)));
		return lit;
	};
	const bodyFor = (s: Scout | null, container: AssetContainer): Drawn => {
		const motion = s ? settledOn(s) : null!;
		const fresh = { motion, up: !!s && scoutUp(s), line: null, dying: 0 };
		const old = s && spare.pop();
		if (old) return Object.assign(old, fresh);
		const model = createEnforcerModel(scene, container);
		const mouths = barrelsOf(model, 'port2', ['Gun.L', 'Gun.R']);
		return {
			model,
			rig: createEnforcerRig(model),
			reach: reachOf(model.meshes),
			mouths,
			...fresh
		};
	};
	const ready = file.then(
		(it) => {
			if (disposed) return it.dispose();
			from = it;
			// Made now (up to two in waves 12..15, #4360), not as each comes out of its light.
			for (let k = 0; k < 2; k++) {
				const body = bodyFor(null, it);
				body.model.root.setEnabled(false);
				spare.push(body);
			}
		},
		(error: unknown) => console.error('The Invid Enforcer could not load', error)
	);
	return {
		ready,
		frame(invid, alpha, clock, said, mind) {
			const ms = last === null ? 0 : Math.min(250, Math.max(0, clock - last));
			last = clock;
			if (!from) return;
			const giants = invid.filter((s) => s.enforcer);
			for (const [id, d] of drawn)
				if (!giants.some((s) => s.id === id)) {
					d.model.root.setEnabled(false);
					spare.push(d);
					drawn.delete(id);
				}
			let lit = 0;
			let beams = 0;
			for (const s of giants) {
				let d = drawn.get(s.id);
				if (!d) drawn.set(s.id, (d = bodyFor(s, from)));
				const up = scoutUp(s);
				if (up && (!d.up || s.health.left > d.motion.health + 1e-6)) d.motion = settledOn(s);
				d.up = up;
				follow(d.motion, s, ms, said, mind);
				const { fallen } = d.motion;
				const { model, rig, motion } = d;
				const { root } = model;
				const seen = fallen < EASE.gone;
				if (root.isEnabled(false) !== seen) root.setEnabled(seen);
				if (!seen) continue;
				const { position: p, heading: h } = s.before;
				const { position: q } = s;
				const away = Math.max(0, fallen - (EASE.gone - EASE.sink)) / EASE.sink;
				root.position.set(
					p.x + (q.x - p.x) * alpha,
					p.y + (q.y - p.y) * alpha - away * 7,
					p.z + (q.z - p.z) * alpha
				);
				root.rotation.y = h + wrap(s.heading - h) * alpha;
				const falls = fallen / 1000 / ACTS.down;
				poses.hold(root, d.reach, () => {
					const pose = up
						? liveAt(livingOf(motion, s, alpha))
						: falls < 1
							? poseAt('down', falls)
							: poseAt('wreck', 0.5);
					strike(model, pose, rig);
				});
				// Its beam as core has it; gone, it thins away where it was.
				const { line, phase, ms: on, gun } = s.enforcer!;
				if (phase === 'beam' && line) [d.line, d.dying] = [line, LOOK.offMs];
				else d.dying = Math.max(0, d.dying - ms);
				if (d.line && d.dying > 0) {
					// Its beam leaves its own two mouths, wherever it is looked at from.
					poses.settle(root);
					const k = phase === 'beam' ? Math.min(1, 0.25 + on / LOOK.onMs) : d.dying / LOOK.offMs;
					lit = shines(d, d.line, k, clock, lit, beams);
					beams++;
				}
				// The balls its discs come out of, under its chin (#3296).
				if (up && gun.heldMs !== null)
					for (const at of chinOf({ position: root.position, heading: root.rotation.y })) {
						const mesh = ball(lit++);
						mesh.setEnabled(true);
						mesh.position.set(at.x, at.y, at.z);
						mesh.scaling.setAll(LOOK.ball * swell(gun));
					}
			}
			for (const mesh of rods.slice(beams * 6)) if (mesh.isEnabled(false)) mesh.setEnabled(false);
			for (const mesh of balls.slice(lit)) if (mesh.isEnabled(false)) mesh.setEnabled(false);
		},
		dispose() {
			disposed = true;
			poses.dispose();
			for (const { model } of [...drawn.values(), ...spare]) model.dispose();
			for (const mesh of [...rods, ...balls]) mesh.dispose();
			drawn.clear();
			spare.length = rods.length = balls.length = 0;
			white.dispose();
			pink.dispose();
			from?.dispose();
		}
	};
}
