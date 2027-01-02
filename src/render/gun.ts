// The gun pod's fire (#220), drawn as the show draws it: flat cel shapes, no
// glow sprites. Since #588 it is drawn the Kanada way by default (core/gun/fx):
// each bolt its own length with ragged sides, lopsided spiky bursts redrawn on
// an irregular clock of ones and twos, and a kill that holds, then releases.
// `?gunfx=clean` (the kill switch since #608 A) is #220's look: Each round is a tracer, a long amber dash with a pale core,
// that flies from the pod's muzzle to where core/gun says it lands; the
// muzzle flashes a jagged star on every round; where a round lands, a smaller
// star pops for a few frames (white-hot and red-rimmed on the intruder), and
// the round that brings the intruder down blooms into a big one.
//
// Two draw calls, whatever is firing: one mesh holds every tracer slot, one
// every star. Their vertices are preallocated and rewritten in place each
// frame on the CPU; an idle slot collapses to a point. Nothing is allocated
// per shot or per frame. Flat colours from a tiny shader, opaque and
// depth-tested, so buildings hide them and the city's haze does not wash them.
import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Shot } from '../core/gun/gun';
import {
	BOLT_CORE,
	BOLT_RIM,
	BURST_POINTS,
	BURSTS,
	boltOutline,
	burstOutline,
	createDrawingClock,
	KANADA,
	killPhase,
	noise,
	tickDrawing,
	type BurstShape,
	type GunFx
} from '../core/gun/fx';
import type { Vec3 } from '../core/math';
import { WORLD_GROUP } from './groups';

/** The look, in one place (taste: colour-lighting, ship-and-log). Metres and ms. */
export const GUN_LOOK = {
	/** A tracer's dash: metres long, half-width, and never thinner than this many pixels. */
	tracerLength: 16,
	tracerWidth: 0.35,
	tracerMinPixels: 1.6,
	/** Amber rim (the HUD's amber), pale core. */
	tracerRim: [1, 0.71, 0.24],
	tracerCore: [1, 0.98, 0.84],
	/** The muzzle's star: radius, and how long it shows after each round (of the 50 between). */
	flashRadius: 2.4,
	flashMs: 34,
	flashRim: [1, 0.55, 0.16],
	flashCore: [1, 0.96, 0.7],
	/** A round landing on a building or the street. */
	impactRadius: 2.2,
	impactMs: 100,
	impactRim: [1, 0.8, 0.35],
	impactCore: [1, 1, 0.92],
	/** A round landing on the intruder: bigger, red-rimmed, white-hot. */
	hitRadius: 4.5,
	hitMs: 90,
	hitRim: [1, 0.33, 0.2],
	hitCore: [1, 1, 1],
	/** The round that brings it down: a star that blooms out and is gone. */
	killRadius: 26,
	killMs: 600,
	killRim: [1, 0.48, 0.14],
	killCore: [1, 0.95, 0.68]
} as const;

/**
 * The pod's rounds at each damage upgrade level (#1822: "would also change
 * the color"), level 0 today's amber. Taste call (colour-lighting, a guess
 * not yet seen by David): up the warm-to-cool ladder, amber, gold, green,
 * electric blue, so each level reads at a glance in the inked, banded look;
 * every one a pale core in a saturated rim, and none near the intruder's
 * magenta (INTRUDER_GUN_LOOK), the hit's red or the dolls' pale aqua glint.
 */
export const DAMAGE_TRACERS: readonly {
	readonly rim: readonly number[];
	readonly core: readonly number[];
}[] = [
	{ rim: GUN_LOOK.tracerRim, core: GUN_LOOK.tracerCore },
	{ rim: [1, 0.9, 0.12], core: [1, 1, 0.82] },
	{ rim: [0.3, 1, 0.28], core: [0.9, 1, 0.86] },
	{ rim: [0.25, 0.62, 1], core: [0.88, 0.95, 1] }
];

/** Tracer slots: 20 a second for up to 0.6 s of flight, and some over. */
export const TRACER_SLOTS = 28;
/** Star slots: the muzzle, the kill, and impacts (a slot lives 0.1 s; 20 rounds a second land 2). */
const IMPACT_SLOTS = 12;
const STAR_SLOTS = 2 + IMPACT_SLOTS;
const MUZZLE = 0;
const KILL = 1;

/** A tracer's outline, (along, across): an elongated hexagon, pointed at the head (+). */
const DASH: readonly (readonly [number, number])[] = [
	[-0.5, 0],
	[-0.32, 1],
	[0.38, 1],
	[0.5, 0],
	[0.38, -1],
	[-0.32, -1]
];
const DASH_CORE = { along: 0.86, across: 0.42 };

/** A star's points, radius by turn: uneven, like a hand-drawn flash. */
const STAR = [1, 0.42, 0.82, 0.48, 0.95, 0.4, 0.78, 0.5, 1, 0.44, 0.86, 0.38];
const STAR_CORE = 0.52;
/** How far (m) a core sits in front of its rim, toward the eye. */
const LIFT = 0.04;

const PER_STAR = (1 + STAR.length) * 2;

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 color;
uniform mat4 viewProjection;
varying vec3 vColor;
void main(void) {
	vColor = color;
	gl_Position = viewProjection * vec4(position, 1.0);
}`;
const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vColor;
void main(void) {
	gl_FragColor = vec4(vColor, 1.0);
}`;
Effect.ShadersStore['gunFireVertexShader'] = VERTEX;
Effect.ShadersStore['gunFireFragmentShader'] = FRAGMENT;

function flatMaterial(scene: Scene): ShaderMaterial {
	const m = new ShaderMaterial('gun fire', scene, 'gunFire', {
		attributes: ['position', 'color'],
		uniforms: ['viewProjection']
	});
	m.backFaceCulling = false;
	return m;
}

function buildMesh(
	scene: Scene,
	name: string,
	vertices: number,
	indices: Uint16Array,
	colors: Float32Array,
	material: ShaderMaterial
): { mesh: Mesh; positions: Float32Array } {
	const positions = new Float32Array(vertices * 3);
	const mesh = new Mesh(name, scene);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, true, 3);
	mesh.setVerticesData(VertexBuffer.ColorKind, colors, true, 3);
	mesh.setIndices(indices);
	mesh.material = material;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);
	return { mesh, positions };
}

interface Tracer {
	live: boolean;
	from: Vec3;
	to: Vec3;
	/** Ms since it fired, and its whole flight. */
	age: number;
	flight: number;
	/** What it lands on, to pop there. */
	lands: Shot['lands'];
	/** Drawn at least once: a round faster than a slow frame still shows, at its end. */
	shown: boolean;
	/** Kanada (#588): the round's own seed, and its length and width against the look's. */
	seed: number;
	lengthK: number;
	widthK: number;
}

interface Star {
	live: boolean;
	at: Vec3;
	age: number;
	life: number;
	radius: number;
	/** Grows from a quarter to full over its life (the kill), or pops at full. */
	grows: boolean;
	turn: number;
	/** Popped since the last frame: it shows on this one before it ages. */
	fresh: boolean;
	/** Kanada (#588): its seed, and how it is drawn. */
	seed: number;
	shape: BurstShape;
}

const vec = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const lerp = ([lo, hi]: readonly [number, number], n: number) => lo + (hi - lo) * n;
const WORLD_UP: Vec3 = { x: 0, y: 1, z: 0 };
const copy = (into: Vec3, from: Vec3) => {
	into.x = from.x;
	into.y = from.y;
	into.z = from.z;
};

/** A round going within this (m) of a place is the one going there. */
const CUT_NEAR = 0.05;

export interface GunView {
	/** The rounds core/gun fired this step, from the pod's muzzle (null: the craft's centre). */
	fire(shots: readonly Shot[], muzzle: Vec3 | null): void;
	/** The round on its way to `to` is gone (#4532): a boss's missile met in the air. It lands on nothing. */
	cut(to: Vec3): void;
	/** The intruder is down (core/combat/damage 'killed'), where it fell; `size` scales the star (1 is the intruder's). */
	kill(at: Vec3, size?: number): void;
	/**
	 * Every frame: advance by `dtMs` and redraw, facing `eye`; `pixel` is radians per pixel.
	 * With `muzzle`, where the barrels are now: a flash still showing goes with them (#4386).
	 */
	frame(dtMs: number, eye: Vec3, pixel: number, muzzle?: Vec3 | null): void;
	/** A restart: nothing left in the air. */
	reset(): void;
	/**
	 * The tracers' rim and core colours from now on (#1822: the damage
	 * upgrade's rounds change colour a level). Repaints only on a change.
	 */
	tint(rim: readonly number[], core: readonly number[]): void;
}

/** A gun's whole look: the pod's (GUN_LOOK), or the intruder's (INTRUDER_GUN_LOOK, #411). */
export type GunLook = {
	readonly [K in keyof typeof GUN_LOOK]: (typeof GUN_LOOK)[K] extends readonly number[]
		? readonly number[]
		: number;
};

/**
 * The city intruder's fire (#411): its tri-barrel laser pulse guns and impact
 * cannon (Canon.md, the Female Power Armor), drawn like the pod's but in a
 * hot magenta rim, so a pilot reads at a glance whose fire it is. Taste call
 * (colour-lighting): a guess, not yet seen by David.
 */
export const INTRUDER_GUN_LOOK: GunLook = {
	...GUN_LOOK,
	tracerLength: 22,
	tracerWidth: 0.45,
	tracerRim: [1, 0.3, 0.62],
	tracerCore: [1, 0.9, 0.96],
	flashRadius: 3,
	flashRim: [1, 0.35, 0.65],
	flashCore: [1, 0.93, 0.97],
	impactRadius: 2.8,
	impactRim: [1, 0.5, 0.72],
	impactCore: [1, 0.97, 0.98]
};

export interface GunViewOptions {
	/** How it is drawn (#588): Kanada, the default, or #220's clean look. */
	readonly fx?: GunFx;
	/** prefers-reduced-motion, asked each frame: the drawings then change on twos and threes. */
	readonly reducedMotion?: () => boolean;
}

/** Triangles the view draws with every slot full: the tracers' mesh, and the stars'. */
export function gunTriangles(fx: GunFx = 'kanada'): { tracers: number; stars: number } {
	const rim = fx === 'kanada' ? BOLT_RIM : DASH.length;
	const core = fx === 'kanada' ? BOLT_CORE : DASH.length;
	return { tracers: TRACER_SLOTS * (rim - 2 + core - 2), stars: STAR_SLOTS * 2 * STAR.length };
}

export function createGunView(
	scene: Scene,
	look: GunLook = GUN_LOOK,
	options: GunViewOptions = {}
): GunView {
	const material = flatMaterial(scene);
	const kanada = (options.fx ?? 'kanada') === 'kanada';
	const reducedMotion = options.reducedMotion ?? (() => false);
	const clock = createDrawingClock();
	/** Scratch outlines, rewritten in place. */
	const bolt = new Float32Array((BOLT_RIM + BOLT_CORE) * 2);
	const burst = new Float32Array(BURST_POINTS * 2);
	let rounds = 0;
	let pops = 0;
	let muzzleSeed = 0;

	// Tracers: per slot, a rim outline then a core outline, each fanned from its first point.
	const dashRim = kanada ? BOLT_RIM : DASH.length;
	const dashCore = kanada ? BOLT_CORE : DASH.length;
	const PER_DASH = dashRim + dashCore;
	const dashIndices = new Uint16Array(TRACER_SLOTS * (dashRim - 2 + dashCore - 2) * 3);
	const dashColors = new Float32Array(TRACER_SLOTS * PER_DASH * 3);
	for (let s = 0, k = 0; s < TRACER_SLOTS; s++) {
		for (let layer = 0; layer < 2; layer++) {
			const n = layer === 0 ? dashRim : dashCore;
			const base = s * PER_DASH + layer * dashRim;
			for (let i = 1; i < n - 1; i++, k += 3) dashIndices.set([base, base + i, base + i + 1], k);
			const c = layer === 0 ? look.tracerRim : look.tracerCore;
			for (let v = 0; v < n; v++) dashColors.set(c, (base + v) * 3);
		}
	}
	let tinted = `${look.tracerRim}|${look.tracerCore}`;
	let dashDirty = false;
	const dashes = buildMesh(
		scene,
		'gun tracers',
		TRACER_SLOTS * PER_DASH,
		dashIndices,
		dashColors,
		material
	);

	// Stars: per slot, a rim star then a core star, each a fan round its centre.
	const starIndices = new Uint16Array(STAR_SLOTS * 2 * STAR.length * 3);
	const starColors = new Float32Array(STAR_SLOTS * PER_STAR * 3);
	for (let s = 0, k = 0; s < STAR_SLOTS; s++) {
		for (let layer = 0; layer < 2; layer++) {
			const base = s * PER_STAR + layer * (1 + STAR.length);
			for (let i = 0; i < STAR.length; i++, k += 3) {
				starIndices.set([base, base + 1 + i, base + 1 + ((i + 1) % STAR.length)], k);
			}
		}
	}
	const stars = buildMesh(
		scene,
		'gun flashes',
		STAR_SLOTS * PER_STAR,
		starIndices,
		starColors,
		material
	);

	const tracers: Tracer[] = Array.from({ length: TRACER_SLOTS }, () => ({
		live: false,
		from: vec(),
		to: vec(),
		age: 0,
		flight: 1,
		lands: 'none',
		shown: false,
		seed: 0,
		lengthK: 1,
		widthK: 1
	}));
	const flashes: Star[] = Array.from({ length: STAR_SLOTS }, () => ({
		live: false,
		at: vec(),
		age: 0,
		life: 1,
		radius: 1,
		grows: false,
		turn: 0,
		fresh: false,
		seed: 0,
		shape: BURSTS.impact
	}));
	let nextTracer = 0;
	let nextImpact = 0;
	let turns = 0;
	let colorsDirty = true;
	/** Which look each impact slot is painted in now: repainted only when it changes. */
	const painted = new Array<boolean | null>(STAR_SLOTS).fill(null);

	function paint(slot: number, rim: readonly number[], core: readonly number[]) {
		const base = slot * PER_STAR;
		for (let v = 0; v < 1 + STAR.length; v++) {
			starColors.set(rim, (base + v) * 3);
			starColors.set(core, (base + 1 + STAR.length + v) * 3);
		}
		colorsDirty = true;
	}
	paint(MUZZLE, look.flashRim, look.flashCore);
	paint(KILL, look.killRim, look.killCore);

	function pop(
		slot: number,
		at: Vec3,
		radius: number,
		life: number,
		grows: boolean,
		shape: BurstShape = BURSTS.impact
	) {
		const star = flashes[slot]!;
		star.seed = ++pops;
		star.shape = shape;
		star.live = true;
		copy(star.at, at);
		star.age = 0;
		star.life = life;
		star.radius = radius;
		star.grows = grows;
		star.fresh = true;
		star.turn = turns = (turns + 5) % 12;
	}

	function impact(at: Vec3, onTarget: boolean) {
		const slot = 2 + nextImpact;
		nextImpact = (nextImpact + 1) % IMPACT_SLOTS;
		if (painted[slot] !== onTarget) {
			if (onTarget) paint(slot, look.hitRim, look.hitCore);
			else paint(slot, look.impactRim, look.impactCore);
			painted[slot] = onTarget;
		}
		if (onTarget) pop(slot, at, look.hitRadius, look.hitMs, false);
		else pop(slot, at, look.impactRadius, look.impactMs, false);
	}

	// Scratch, reused every frame.
	const head = vec();
	const tail = vec();
	const dir = vec();
	const side = vec();
	const toward = vec();
	const right = vec();
	const up = vec();

	/** Sets `out` to the unit vector of `v`; false if it has no length. */
	function unit(out: Vec3, v: Vec3): boolean {
		const l = Math.hypot(v.x, v.y, v.z);
		if (l < 1e-9) return false;
		out.x = v.x / l;
		out.y = v.y / l;
		out.z = v.z / l;
		return true;
	}
	function cross(out: Vec3, a: Vec3, b: Vec3) {
		const x = a.y * b.z - a.z * b.y;
		const y = a.z * b.x - a.x * b.z;
		const z = a.x * b.y - a.y * b.x;
		out.x = x;
		out.y = y;
		out.z = z;
	}

	function collapse(positions: Float32Array, from: number, count: number) {
		positions.fill(0, from * 3, (from + count) * 3);
	}

	function drawDash(slot: number, t: Tracer, eye: Vec3, pixel: number): boolean {
		const p = dashes.positions;
		const k = Math.min(1, t.age / t.flight);
		head.x = t.from.x + (t.to.x - t.from.x) * k;
		head.y = t.from.y + (t.to.y - t.from.y) * k;
		head.z = t.from.z + (t.to.z - t.from.z) * k;
		dir.x = t.to.x - t.from.x;
		dir.y = t.to.y - t.from.y;
		dir.z = t.to.z - t.from.z;
		const total = Math.hypot(dir.x, dir.y, dir.z);
		if (!unit(dir, dir)) return false;
		// Never longer than it has flown: it leaves the muzzle, not behind it.
		const length = Math.min(look.tracerLength * t.lengthK, total * k);
		if (length < 0.5) return false;
		tail.x = head.x - dir.x * length;
		tail.y = head.y - dir.y * length;
		tail.z = head.z - dir.z * length;
		// Midpoint, facing the eye.
		const mx = (head.x + tail.x) / 2;
		const my = (head.y + tail.y) / 2;
		const mz = (head.z + tail.z) / 2;
		toward.x = eye.x - mx;
		toward.y = eye.y - my;
		toward.z = eye.z - mz;
		const distance = Math.hypot(toward.x, toward.y, toward.z);
		cross(side, dir, toward);
		if (!unit(side, side)) return false;
		unit(toward, toward);
		const width = Math.max(
			look.tracerWidth * t.widthK,
			distance * pixel * look.tracerMinPixels * t.widthK
		);
		const base = slot * PER_DASH;
		if (kanada) {
			// A new drawing of this round whenever the clock turns over.
			boltOutline(bolt, (noise(t.seed, clock.drawing) * 0x7fffffff) | 0);
			for (let v = 0; v < PER_DASH; v++) {
				const u = bolt[v * 2]! * length;
				const w = bolt[v * 2 + 1]! * width;
				const lift = v < dashRim ? 0 : LIFT;
				const o = (base + v) * 3;
				p[o] = mx + dir.x * u + side.x * w + toward.x * lift;
				p[o + 1] = my + dir.y * u + side.y * w + toward.y * lift;
				p[o + 2] = mz + dir.z * u + side.z * w + toward.z * lift;
			}
			return true;
		}
		for (let layer = 0; layer < 2; layer++) {
			const along = layer === 0 ? 1 : DASH_CORE.along;
			const across = layer === 0 ? 1 : DASH_CORE.across;
			const lift = layer * LIFT;
			for (let v = 0; v < DASH.length; v++) {
				const [a, c] = DASH[v]!;
				const u = a * along * length;
				const w = c * across * width;
				const o = (base + layer * DASH.length + v) * 3;
				p[o] = mx + dir.x * u + side.x * w + toward.x * lift;
				p[o + 1] = my + dir.y * u + side.y * w + toward.y * lift;
				p[o + 2] = mz + dir.z * u + side.z * w + toward.z * lift;
			}
		}
		return true;
	}

	/**
	 * A Kanada burst (#588), across the view `drawStar` set up: the muzzle one
	 * drawing a round (held now and then), an impact redrawn as the clock turns,
	 * and the kill held, then released and redrawn.
	 */
	function drawBurst(slot: number, s: Star): boolean {
		const p = stars.positions;
		let radius = s.radius;
		let seed: number;
		let shape = s.shape;
		let thin = false;
		if (slot === MUZZLE) seed = muzzleSeed;
		else if (s.grows) {
			const kill = killPhase(s.age, s.life);
			radius *= kill.radius;
			thin = kill.thin;
			shape = kill.phase === 'hold' ? BURSTS.hold : BURSTS.release;
			seed = kill.phase === 'hold' ? s.seed : (noise(s.seed, clock.drawing) * 0x7fffffff) | 0;
		} else seed = (noise(s.seed, clock.drawing) * 0x7fffffff) | 0;
		burstOutline(burst, seed, shape);
		const base = slot * PER_STAR;
		for (let layer = 0; layer < 2; layer++) {
			const lift = layer * LIFT * 4;
			const centre = (base + layer * (1 + STAR.length)) * 3;
			p[centre] = s.at.x + toward.x * lift;
			p[centre + 1] = s.at.y + toward.y * lift;
			p[centre + 2] = s.at.z + toward.z * lift;
			for (let i = 0; i < BURST_POINTS; i++) {
				const a = burst[i * 2]!;
				const valley = i % 2 === 1;
				let r = burst[i * 2 + 1]! * radius;
				// Burning out: the body thins to its spikes.
				if (thin && valley) r *= 0.55;
				if (layer === 1) r *= valley ? KANADA.coreValley : KANADA.coreSpike;
				const cx = Math.cos(a) * r;
				const cy = Math.sin(a) * r;
				const o = centre + (1 + i) * 3;
				p[o] = s.at.x + right.x * cx + up.x * cy + toward.x * lift;
				p[o + 1] = s.at.y + right.y * cx + up.y * cy + toward.y * lift;
				p[o + 2] = s.at.z + right.z * cx + up.z * cy + toward.z * lift;
			}
		}
		return true;
	}

	function drawStar(slot: number, s: Star, eye: Vec3) {
		const p = stars.positions;
		toward.x = eye.x - s.at.x;
		toward.y = eye.y - s.at.y;
		toward.z = eye.z - s.at.z;
		if (!unit(toward, toward)) return false;
		// Right and up across the view.
		cross(right, WORLD_UP, toward);
		if (!unit(right, right)) {
			right.x = 1;
			right.y = 0;
			right.z = 0;
		}
		cross(up, toward, right);
		if (kanada) return drawBurst(slot, s);
		const k = s.age / s.life;
		// Held on twos, like the cels: the kill steps out in four sizes.
		const grow = s.grows ? 0.25 + 0.75 * (Math.floor(k * 4 + 1) / 4) : 1;
		const radius = s.radius * grow;
		const base = slot * PER_STAR;
		const spin = (s.turn / 12) * Math.PI * 2;
		for (let layer = 0; layer < 2; layer++) {
			const size = layer === 0 ? radius : radius * STAR_CORE;
			const lift = layer * LIFT * 4;
			const centre = (base + layer * (1 + STAR.length)) * 3;
			p[centre] = s.at.x + toward.x * lift;
			p[centre + 1] = s.at.y + toward.y * lift;
			p[centre + 2] = s.at.z + toward.z * lift;
			for (let i = 0; i < STAR.length; i++) {
				const a = spin + (i / STAR.length) * Math.PI * 2;
				const r = STAR[i]! * size;
				const cx = Math.cos(a) * r;
				const cy = Math.sin(a) * r;
				const o = centre + (1 + i) * 3;
				p[o] = s.at.x + right.x * cx + up.x * cy + toward.x * lift;
				p[o + 1] = s.at.y + right.y * cx + up.y * cy + toward.y * lift;
				p[o + 2] = s.at.z + right.z * cx + up.z * cy + toward.z * lift;
			}
		}
		return true;
	}

	return {
		fire(shots, muzzle) {
			if (shots.length === 0) return;
			for (const shot of shots) {
				const t = tracers[nextTracer]!;
				nextTracer = (nextTracer + 1) % TRACER_SLOTS;
				// A round still in the slot lands where it was going.
				if (t.live && t.lands !== 'none') impact(t.to, t.lands === 'target');
				t.live = true;
				copy(t.from, muzzle ?? shot.to);
				copy(t.to, shot.to);
				t.age = 0;
				t.flight = Math.max(1, shot.travelMs);
				t.lands = shot.lands;
				t.shown = false;
				// Kanada (#588): this round's own length, width and drawings.
				t.seed = ++rounds;
				t.lengthK = kanada ? lerp(KANADA.boltLength, noise(rounds, 1)) : 1;
				t.widthK = kanada ? lerp(KANADA.boltWidth, noise(rounds, 2)) : 1;
			}
			if (muzzle) {
				pop(MUZZLE, muzzle, look.flashRadius, look.flashMs, false, BURSTS.muzzle);
				// A new drawing of the flare each round, but now and then the last one again: twos.
				if (noise(rounds, 3) >= KANADA.muzzleHolds) muzzleSeed = rounds;
			}
		},
		cut(to) {
			for (const t of tracers)
				if (t.live && Math.hypot(t.to.x - to.x, t.to.y - to.y, t.to.z - to.z) < CUT_NEAR)
					t.live = false;
		},
		kill(at, size = 1) {
			pop(KILL, at, look.killRadius * size, look.killMs, true);
		},
		frame(dtMs, eye, pixel, muzzle) {
			if (muzzle) copy(flashes[MUZZLE]!.at, muzzle);
			if (kanada) tickDrawing(clock, dtMs, reducedMotion());
			let anyDash = false;
			for (let i = 0; i < TRACER_SLOTS; i++) {
				const t = tracers[i]!;
				let last = false;
				if (t.live) {
					t.age += dtMs;
					if (t.age >= t.flight) {
						t.live = false;
						if (t.lands !== 'none') impact(t.to, t.lands === 'target');
						// Never seen: one frame at the end of its flight, so every round shows.
						last = !t.shown;
					}
				}
				const drawn = (t.live || last) && drawDash(i, t, eye, pixel);
				if (drawn) t.shown = true;
				if (!drawn) collapse(dashes.positions, i * PER_DASH, PER_DASH);
				anyDash ||= drawn;
			}
			let anyStar = false;
			for (let i = 0; i < STAR_SLOTS; i++) {
				const s = flashes[i]!;
				if (s.live && !s.fresh) {
					s.age += dtMs;
					if (s.age >= s.life) s.live = false;
				}
				s.fresh = false;
				const drawn = s.live && drawStar(i, s, eye);
				if (!drawn) collapse(stars.positions, i * PER_STAR, PER_STAR);
				anyStar ||= drawn;
			}
			dashes.mesh.setEnabled(anyDash);
			stars.mesh.setEnabled(anyStar);
			if (anyDash) dashes.mesh.updateVerticesData(VertexBuffer.PositionKind, dashes.positions);
			if (anyStar) stars.mesh.updateVerticesData(VertexBuffer.PositionKind, stars.positions);
			if (colorsDirty) {
				stars.mesh.updateVerticesData(VertexBuffer.ColorKind, starColors);
				colorsDirty = false;
			}
			if (dashDirty) {
				dashes.mesh.updateVerticesData(VertexBuffer.ColorKind, dashColors);
				dashDirty = false;
			}
		},
		tint(rim, core) {
			const key = `${rim}|${core}`;
			if (key === tinted) return;
			tinted = key;
			for (let s = 0; s < TRACER_SLOTS; s++)
				for (let layer = 0; layer < 2; layer++) {
					const n = layer === 0 ? dashRim : dashCore;
					const base = s * PER_DASH + layer * dashRim;
					const c = layer === 0 ? rim : core;
					for (let v = 0; v < n; v++) dashColors.set(c, (base + v) * 3);
				}
			dashDirty = true;
		},
		reset() {
			for (const t of tracers) t.live = false;
			for (const s of flashes) s.live = false;
			dashes.mesh.setEnabled(false);
			stars.mesh.setEnabled(false);
		}
	};
}
