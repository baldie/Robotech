// The fighter's missile swarm (#221), drawn as the show's missile sequences
// draw it: each missile a pale body with a bright red nose cap (#4532), a small hot
// star at its tail and its own curling smoke trail behind, the smoke a flat cel ribbon, cream on its lit side, lilac-grey in
// shadow, inked at its edges (the city's pastel, inked look, #242), widening
// and fading as it ages. Where one bursts is a small boom (render/boom, #1303),
// main.ts's on the step's burst; before #1303 it was a flat star drawn here.
//
// Two draw calls while anything flies or fades, none otherwise: one mesh
// holds every trail, one every missile and its star. Where each is, curls and all, is
// core's (core/missile). Their vertices are
// preallocated and rewritten in place each frame on the CPU, a slot that is
// idle collapsing to a point; nothing is allocated per missile or per frame.
// Trail `i` belongs to core/missile's slot `i`, and starts over when the
// slot's `gen` turns over (a new launch into it).
import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../core/math';
import { MISSILE_SLOTS, type MissileState } from '../core/missile/missile';
import { WORLD_GROUP } from './groups';

/** The look, in one place (taste: colour-lighting, ship-and-log). Metres and ms. */
export const MISSILE_LOOK = {
	/** Ms a puff of smoke hangs once the missile has passed it. */
	smokeLife: 1500,
	/** Ms between the trail's points: the corkscrew's resolution. */
	sampleMs: 30,
	/** Smoke half-width leaving the motor, and how many times that it spreads to. */
	smokeWidth: 0.3,
	smokeSpread: 2.5,
	/** Never thinner than this many pixels: a far swarm still reads as trails. */
	smokeMinPixels: 1.3,
	/** Cream on the lit side, lilac-grey in shadow, ageing toward the city's haze; the ink at the edge. */
	smokeLit: [0.99, 0.97, 0.92],
	smokeShade: [0.84, 0.82, 0.9],
	smokeAged: [0.8, 0.82, 0.87],
	smokeInk: [0.36, 0.33, 0.46],
	/** Opacity fresh from the motor. */
	smokeAlpha: 0.92,
	/** The head: a radius in metres, never under this many pixels. */
	headRadius: 0.6,
	headMinPixels: 2.4,
	headRim: [1, 0.6, 0.3],
	headCore: [1, 1, 0.9],
	/**
	 * The missile itself (#4532), ahead of its star: how long, and its radius (m), which is never under
	 * so many pixels, the whole of it grown to suit. The cap is so much of its length, a little wider
	 * than the tube, and red enough to tell against the smoke and the sky.
	 */
	body: { long: 3.6, radius: 0.34, minPixels: 1.5, cap: 0.34, lip: 1.25 },
	bodyLit: [0.97, 0.96, 0.93],
	bodyShade: [0.62, 0.62, 0.72],
	capLit: [1, 0.07, 0.05],
	capShade: [0.72, 0.01, 0.03]
} as const;

/** Points a trail keeps: a little over the smoke's life at the sample rate. */
export const TRAIL_POINTS = 56;
const STARS = MISSILE_SLOTS;

/** A star's points, radius by turn, as the gun's (render/gun): uneven, hand-drawn. */
const STAR = [1, 0.45, 0.84, 0.5, 0.96, 0.42, 0.8, 0.52, 1, 0.46, 0.88, 0.4];
const STAR_CORE = 0.5;
const PER_STAR = (1 + STAR.length) * 2;

/** The body (#4532), rings of `SIDES` along it: the tube's two, the cap's two, and its point. */
const SIDES = 6;
const RINGS = 4;
const PER_BODY = SIDES * RINGS + 1;

const SMOKE_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec4 color;
attribute float side;
uniform mat4 viewProjection;
varying vec4 vColor;
varying float vSide;
void main(void) {
	vColor = color;
	vSide = side;
	gl_Position = viewProjection * vec4(position, 1.0);
}`;
// Flat cel bands across the ribbon: ink, lit, shade, ink.
const SMOKE_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 shade;
uniform vec3 ink;
varying vec4 vColor;
varying float vSide;
void main(void) {
	float s = abs(vSide);
	if (vColor.a <= 0.003 || s > 1.0) discard;
	vec3 c = vSide < -0.2 ? mix(vColor.rgb, shade, 0.85) : vColor.rgb;
	if (s > 0.8) c = ink;
	gl_FragColor = vec4(c, vColor.a);
}`;
const FLAT_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 color;
uniform mat4 viewProjection;
varying vec3 vColor;
void main(void) {
	vColor = color;
	gl_Position = viewProjection * vec4(position, 1.0);
}`;
const FLAT_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vColor;
void main(void) {
	gl_FragColor = vec4(vColor, 1.0);
}`;
Effect.ShadersStore['missileSmokeVertexShader'] = SMOKE_VERTEX;
Effect.ShadersStore['missileSmokeFragmentShader'] = SMOKE_FRAGMENT;
Effect.ShadersStore['missileFlatVertexShader'] = FLAT_VERTEX;
Effect.ShadersStore['missileFlatFragmentShader'] = FLAT_FRAGMENT;

interface Trail {
	/** The core slot's `gen` this trail is drawing; -1 for none. */
	gen: number;
	/** Ring of points: xyz, and the clock (ms) each was laid at. */
	readonly xyz: Float32Array;
	readonly at: Float32Array;
	/** The newest point's index, and how many there are. */
	head: number;
	count: number;
}

export interface MissileView {
	/**
	 * Every frame: lay smoke behind every missile in `state` (null: none
	 * flying), drawn `alpha` of the way from their last step to this one,
	 * advance by `dtMs`, and redraw facing `eye`; `pixel` is radians a pixel.
	 * `size`: against the Veritech's own, for something smaller's (the Cyclone's, #2915).
	 */
	frame(
		state: MissileState | null,
		alpha: number,
		dtMs: number,
		eye: Vec3,
		pixel: number,
		size?: number
	): void;
	/** A restart: nothing left in the air. */
	reset(): void;
}

export function createMissileView(scene: Scene, { lowPower = false } = {}): MissileView {
	const points = lowPower ? Math.ceil(TRAIL_POINTS / 2) : TRAIL_POINTS;
	const sampleMs = lowPower ? MISSILE_LOOK.sampleMs * 2 : MISSILE_LOOK.sampleMs;

	// Smoke: per trail, two vertices a point, oldest first, quads between.
	const smokeVerts = MISSILE_SLOTS * points * 2;
	const smokePositions = new Float32Array(smokeVerts * 3);
	const smokeColors = new Float32Array(smokeVerts * 4);
	const sides = new Float32Array(smokeVerts);
	const smokeIndices = new Uint16Array(MISSILE_SLOTS * (points - 1) * 6);
	for (let i = 0, k = 0; i < MISSILE_SLOTS; i++) {
		for (let j = 0; j < points; j++) {
			const v = (i * points + j) * 2;
			sides[v] = -1;
			sides[v + 1] = 1;
			if (j === points - 1) continue;
			smokeIndices.set([v, v + 1, v + 3, v, v + 3, v + 2], k);
			k += 6;
		}
	}
	const smokeMaterial = new ShaderMaterial('missile smoke', scene, 'missileSmoke', {
		attributes: ['position', 'color', 'side'],
		uniforms: ['viewProjection', 'shade', 'ink'],
		needAlphaBlending: true
	});
	smokeMaterial.alphaMode = Constants.ALPHA_COMBINE;
	smokeMaterial.backFaceCulling = false;
	smokeMaterial.disableDepthWrite = true;
	smokeMaterial.setColor3('shade', color3(MISSILE_LOOK.smokeShade));
	smokeMaterial.setColor3('ink', color3(MISSILE_LOOK.smokeInk));
	const smoke = new Mesh('missile smoke', scene);
	smoke.setVerticesData(VertexBuffer.PositionKind, smokePositions, true, 3);
	smoke.setVerticesData(VertexBuffer.ColorKind, smokeColors, true, 4);
	smoke.setVerticesData('side', sides, false, 1);
	smoke.setIndices(smokeIndices);
	smoke.material = smokeMaterial;
	prepare(smoke);

	// Heads: per star, a rim fan then a core fan.
	const starPositions = new Float32Array(STARS * (PER_STAR + PER_BODY) * 3);
	const starColors = new Float32Array(STARS * (PER_STAR + PER_BODY) * 3);
	const starIndices = new Uint16Array(STARS * 2 * STAR.length * 3);
	for (let s = 0, k = 0; s < STARS; s++) {
		for (let layer = 0; layer < 2; layer++) {
			const base = s * PER_STAR + layer * (1 + STAR.length);
			for (let i = 0; i < STAR.length; i++, k += 3)
				starIndices.set([base, base + 1 + i, base + 1 + ((i + 1) % STAR.length)], k);
		}
	}
	const heads = [...starIndices, ...bodyIndices(STARS * PER_STAR)];
	const flatMaterial = new ShaderMaterial('missile heads', scene, 'missileFlat', {
		attributes: ['position', 'color'],
		uniforms: ['viewProjection']
	});
	flatMaterial.backFaceCulling = false;
	const stars = new Mesh('missile heads', scene);
	stars.setVerticesData(VertexBuffer.PositionKind, starPositions, true, 3);
	stars.setVerticesData(VertexBuffer.ColorKind, starColors, true, 3);
	// Bodies, in the same mesh after the stars: no draw of their own.
	const bodyAt = STARS * PER_STAR * 3;
	stars.setIndices(heads);
	stars.material = flatMaterial;
	prepare(stars);

	function paint(slot: number, rim: readonly number[], core: readonly number[]) {
		const base = slot * PER_STAR;
		for (let v = 0; v < 1 + STAR.length; v++) {
			starColors.set(rim, (base + v) * 3);
			starColors.set(core, (base + 1 + STAR.length + v) * 3);
		}
	}
	for (let s = 0; s < MISSILE_SLOTS; s++) {
		paint(s, MISSILE_LOOK.headRim, MISSILE_LOOK.headCore);
		starColors.set(bodyColors(), bodyAt + s * PER_BODY * 3);
	}
	let colorsDirty = true;

	const trails: Trail[] = Array.from({ length: MISSILE_SLOTS }, () => ({
		gen: -1,
		xyz: new Float32Array(points * 3),
		at: new Float32Array(points),
		head: 0,
		count: 0
	}));
	/** The view's own clock, ms: the smoke ages on it. */
	let clock = 0;
	let scale = 1;

	// Scratch, reused every frame.
	const tip = { x: 0, y: 0, z: 0 };
	const along = { x: 0, y: 0, z: 0 };
	const toward = { x: 0, y: 0, z: 0 };
	const across = { x: 0, y: 0, z: 0 };
	const right = { x: 0, y: 0, z: 0 };
	const up = { x: 0, y: 0, z: 0 };

	/** Lays the missile's tip into its trail: the newest point follows it until the next is due. */
	function lay(trail: Trail) {
		const { xyz, at } = trail;
		const prev = (trail.head - 1 + points) % points;
		const follow = trail.count >= 2 && clock - at[prev]! < sampleMs;
		if (!follow) {
			trail.head = trail.count === 0 ? 0 : (trail.head + 1) % points;
			trail.count = Math.min(points, trail.count + 1);
		}
		const o = trail.head * 3;
		xyz[o] = tip.x;
		xyz[o + 1] = tip.y;
		xyz[o + 2] = tip.z;
		at[trail.head] = clock;
	}

	/** Writes trail `i`'s ribbon, oldest point first; false if nothing of it shows. */
	function drawTrail(i: number, eye: Vec3, pixel: number): boolean {
		const trail = trails[i]!;
		const base = i * points * 2;
		const { xyz, at } = trail;
		const oldest = (trail.head - trail.count + 1 + points) % points;
		// The oldest point still in the air: dead points collapse onto it.
		let first = -1;
		for (let j = 0; j < trail.count; j++) {
			const p = (oldest + j) % points;
			if (clock - at[p]! < MISSILE_LOOK.smokeLife) {
				first = j;
				break;
			}
		}
		if (first < 0) {
			trail.count = 0;
			collapse(smokePositions, smokeColors, base, points * 2);
			return false;
		}
		const firstP = (oldest + first) % points;
		const shown = trail.count - first;
		for (let j = 0; j < points; j++) {
			const v = base + j * 2;
			// The ribbon's rows run oldest first; rows past the live points sit on the oldest, unseen.
			const k = j - (points - shown);
			if (k < 0) {
				for (let side = 0; side < 2; side++) {
					const o = (v + side) * 3;
					smokePositions[o] = xyz[firstP * 3]!;
					smokePositions[o + 1] = xyz[firstP * 3 + 1]!;
					smokePositions[o + 2] = xyz[firstP * 3 + 2]!;
					smokeColors[(v + side) * 4 + 3] = 0;
				}
				continue;
			}
			const p = (firstP + k) % points;
			const before = k > 0 ? (p - 1 + points) % points : p;
			const after = k < shown - 1 ? (p + 1) % points : p;
			const x = xyz[p * 3]!,
				y = xyz[p * 3 + 1]!,
				z = xyz[p * 3 + 2]!;
			along.x = xyz[after * 3]! - xyz[before * 3]!;
			along.y = xyz[after * 3 + 1]! - xyz[before * 3 + 1]!;
			along.z = xyz[after * 3 + 2]! - xyz[before * 3 + 2]!;
			toward.x = eye.x - x;
			toward.y = eye.y - y;
			toward.z = eye.z - z;
			const distance = Math.hypot(toward.x, toward.y, toward.z);
			cross(across, along, toward);
			const n = Math.hypot(across.x, across.y, across.z);
			const age = Math.min(1, (clock - at[p]!) / MISSILE_LOOK.smokeLife);
			const width = Math.max(
				scale * MISSILE_LOOK.smokeWidth * (1 + (MISSILE_LOOK.smokeSpread - 1) * Math.sqrt(age)),
				distance * pixel * MISSILE_LOOK.smokeMinPixels
			);
			const w = n > 1e-9 ? width / n : 0;
			// Fades as it ages, and at the very tail.
			const alpha = MISSILE_LOOK.smokeAlpha * Math.pow(1 - age, 1.4);
			const lit = MISSILE_LOOK.smokeLit,
				aged = MISSILE_LOOK.smokeAged;
			for (let side = 0; side < 2; side++) {
				const sign = side === 0 ? -1 : 1;
				const o = (v + side) * 3;
				smokePositions[o] = x + across.x * w * sign;
				smokePositions[o + 1] = y + across.y * w * sign;
				smokePositions[o + 2] = z + across.z * w * sign;
				const c = (v + side) * 4;
				smokeColors[c] = lit[0] + (aged[0] - lit[0]) * age;
				smokeColors[c + 1] = lit[1] + (aged[1] - lit[1]) * age;
				smokeColors[c + 2] = lit[2] + (aged[2] - lit[2]) * age;
				smokeColors[c + 3] = alpha;
			}
		}
		return true;
	}

	function drawStar(
		slot: number,
		at: Vec3,
		radius: number,
		turn: number,
		eye: Vec3,
		pixel: number,
		minPixels: number
	): boolean {
		toward.x = eye.x - at.x;
		toward.y = eye.y - at.y;
		toward.z = eye.z - at.z;
		const distance = Math.hypot(toward.x, toward.y, toward.z);
		if (distance < 1e-6) return false;
		toward.x /= distance;
		toward.y /= distance;
		toward.z /= distance;
		cross(right, WORLD_UP, toward);
		if (!unit(right)) {
			right.x = 1;
			right.y = 0;
			right.z = 0;
		}
		cross(up, toward, right);
		const r = Math.max(radius, distance * pixel * minPixels);
		const spin = (turn / 12) * Math.PI * 2;
		const base = slot * PER_STAR;
		for (let layer = 0; layer < 2; layer++) {
			const size = layer === 0 ? r : r * STAR_CORE;
			const lift = layer * 0.15;
			const centre = (base + layer * (1 + STAR.length)) * 3;
			starPositions[centre] = at.x + toward.x * lift;
			starPositions[centre + 1] = at.y + toward.y * lift;
			starPositions[centre + 2] = at.z + toward.z * lift;
			for (let i = 0; i < STAR.length; i++) {
				const a = spin + (i / STAR.length) * Math.PI * 2;
				const cx = Math.cos(a) * STAR[i]! * size;
				const cy = Math.sin(a) * STAR[i]! * size;
				const o = centre + (1 + i) * 3;
				starPositions[o] = at.x + right.x * cx + up.x * cy + toward.x * lift;
				starPositions[o + 1] = at.y + right.y * cx + up.y * cy + toward.y * lift;
				starPositions[o + 2] = at.z + right.z * cx + up.z * cy + toward.z * lift;
			}
		}
		return true;
	}

	/** Missile `slot`'s body, its tail at `at`, along `way`: lit from above, its cap ahead. */
	function drawBody(slot: number, at: Vec3, way: Vec3, eye: Vec3, pixel: number): void {
		const { long, radius, minPixels, cap, lip } = MISSILE_LOOK.body;
		along.x = way.x;
		along.y = way.y;
		along.z = way.z;
		if (!unit(along)) along.z = 1;
		cross(right, WORLD_UP, along);
		if (!unit(right)) {
			right.x = 1;
			right.y = 0;
			right.z = 0;
		}
		cross(up, along, right);
		const far = Math.hypot(eye.x - at.x, eye.y - at.y, eye.z - at.z);
		const grow = Math.max(scale, (far * pixel * minPixels) / radius);
		const r = radius * grow;
		const neck = long * (1 - cap) * grow;
		let o = bodyAt + slot * PER_BODY * 3;
		const put = (ahead: number, out: number, turn: number) => {
			const [c, s] = [Math.cos(turn) * out, Math.sin(turn) * out];
			starPositions[o++] = at.x + along.x * ahead + right.x * c + up.x * s;
			starPositions[o++] = at.y + along.y * ahead + right.y * c + up.y * s;
			starPositions[o++] = at.z + along.z * ahead + right.z * c + up.z * s;
		};
		for (let ring = 0; ring < RINGS; ring++) {
			const ahead = ring === 0 ? 0 : ring < 3 ? neck : neck + long * cap * grow * 0.45;
			for (let i = 0; i < SIDES; i++)
				put(ahead, ring < 2 ? r : r * lip, ((i + 0.5) / SIDES) * Math.PI * 2);
		}
		put(long * grow, 0, 0);
	}

	return {
		frame(state, alpha, dtMs, eye, pixel, size = 1) {
			clock += dtMs;
			scale = size;
			let anyStar = false;
			let anySmoke = false;
			for (let i = 0; i < MISSILE_SLOTS; i++) {
				const m = state?.slots[i];
				const trail = trails[i]!;
				let head = false;
				if (m?.live) {
					if (trail.gen !== m.gen) {
						trail.gen = m.gen;
						trail.count = 0;
					}
					tip.x = m.before.x + (m.position.x - m.before.x) * alpha;
					tip.y = m.before.y + (m.position.y - m.before.y) * alpha;
					tip.z = m.before.z + (m.position.z - m.before.z) * alpha;
					lay(trail);
					drawBody(i, tip, m.velocity, eye, pixel);
					head = drawStar(
						i,
						tip,
						MISSILE_LOOK.headRadius * scale,
						(i * 5) % 12,
						eye,
						pixel,
						MISSILE_LOOK.headMinPixels
					);
				}
				if (!head) collapseStar(i);
				anyStar ||= head;
				if (trail.count > 0) anySmoke = drawTrail(i, eye, pixel) || anySmoke;
				else collapse(smokePositions, smokeColors, i * points * 2, points * 2);
			}
			smoke.setEnabled(anySmoke);
			stars.setEnabled(anyStar);
			if (anySmoke) {
				smoke.updateVerticesData(VertexBuffer.PositionKind, smokePositions);
				smoke.updateVerticesData(VertexBuffer.ColorKind, smokeColors);
			}
			if (anyStar) stars.updateVerticesData(VertexBuffer.PositionKind, starPositions);
			if (colorsDirty) {
				stars.updateVerticesData(VertexBuffer.ColorKind, starColors);
				colorsDirty = false;
			}
		},
		reset() {
			for (const t of trails) {
				t.gen = -1;
				t.count = 0;
			}
			smoke.setEnabled(false);
			stars.setEnabled(false);
		}
	};

	function collapseStar(slot: number) {
		starPositions.fill(0, slot * PER_STAR * 3, (slot + 1) * PER_STAR * 3);
		starPositions.fill(0, bodyAt + slot * PER_BODY * 3, bodyAt + (slot + 1) * PER_BODY * 3);
	}
}

/** Every body's triangles, the first's points from `first` on: a tube, its cap's lip and side, and its point. */
function bodyIndices(first: number): number[] {
	const out: number[] = [];
	for (let s = 0; s < STARS; s++) {
		const base = first + s * PER_BODY;
		for (let i = 0; i < SIDES; i++) {
			const j = (i + 1) % SIDES;
			for (let ring = 0; ring < RINGS - 1; ring++) {
				const [a, b] = [base + ring * SIDES, base + (ring + 1) * SIDES];
				out.push(a + i, a + j, b + j, a + i, b + j, b + i);
			}
			const top = base + (RINGS - 1) * SIDES;
			out.push(top + i, top + j, base + RINGS * SIDES);
		}
	}
	return out;
}

/** One body's colours, its points as `drawBody` lays them: the tube's pale, the cap's red, each lit above and in shade under. */
function bodyColors(): number[] {
	const { bodyLit, bodyShade, capLit, capShade } = MISSILE_LOOK;
	const out: number[] = [];
	for (let ring = 0; ring < RINGS; ring++)
		for (let i = 0; i < SIDES; i++) {
			const lit = i < SIDES / 2;
			out.push(...(ring < 2 ? (lit ? bodyLit : bodyShade) : lit ? capLit : capShade));
		}
	return [...out, ...capLit];
}

const WORLD_UP: Vec3 = { x: 0, y: 1, z: 0 };

function prepare(mesh: Mesh) {
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);
}

const color3 = (c: readonly number[]) => new Color3(c[0], c[1], c[2]);

function collapse(positions: Float32Array, colors: Float32Array, from: number, count: number) {
	positions.fill(0, from * 3, (from + count) * 3);
	colors.fill(0, from * 4, (from + count) * 4);
}

function cross(out: Vec3, a: Vec3, b: Vec3) {
	const x = a.y * b.z - a.z * b.y;
	const y = a.z * b.x - a.x * b.z;
	const z = a.x * b.y - a.y * b.x;
	out.x = x;
	out.y = y;
	out.z = z;
}

function unit(v: Vec3): boolean {
	const n = Math.hypot(v.x, v.y, v.z);
	if (n < 1e-9) return false;
	v.x /= n;
	v.y /= n;
	v.z /= n;
	return true;
}
