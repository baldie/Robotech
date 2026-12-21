// Cel-inked wingtip condensation ribbons (#2143): thin pale-white cel ribbons
// streaming off both VF-1 wingtips (x = ±6.54 m on `public/assets/vermillion/slice`,
// `core/collision/fighterShape.ts`) on entry into Macross City's pressurized hold
// and during hard banks or boost at speed in Fighter mode.
//
// One dynamic trail mesh (2 ring buffers of 16 points each, halved to 8 on
// `isLowPower()`), disabled when empty or in space/non-Fighter modes, reusing
// the cel-ribbon shader pattern from `render/missiles.ts`.
import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { rotateVector, type Quat, type Vec3 } from '../core/math';
import { WORLD_GROUP } from './groups';

/** The look, in one place (taste: silhouettes, ship-and-log). Metres and ms. */
export const WINGTIP_LOOK = {
	/** Ms a condensation ribbon point hangs before fading cleanly away. */
	lifeMs: 350,
	/** Ms between trail points: ~16 points covers 350 ms. */
	sampleMs: 22,
	/** Ribbon half-width leaving the wingtip, and how much it spreads as it ages. */
	width: 0.16,
	spread: 1.6,
	/** Never thinner than this many pixels so the ribbon stays legible at chase distance. */
	minPixels: 1.0,
	/** Pale white on the lit side, cool pale-blue in shadow, inked at its edges. */
	lit: [0.97, 0.98, 1.0],
	shade: [0.85, 0.89, 0.96],
	aged: [0.88, 0.91, 0.97],
	ink: [0.36, 0.35, 0.48],
	/** Fresh opacity at the wingtip. */
	alpha: 0.78,
	/** Minimum Fighter speed (m/s) for condensation ribbons. */
	minSpeed: 110,
	/** Minimum |roll| demand to count as a hard bank. */
	rollThreshold: 0.35,
	/** Wingtip local coordinates on `public/assets/vermillion/slice` (`fighterShape.ts`). */
	tipX: 6.54,
	tipY: 0,
	tipZ: -4.4
} as const;

/** Points kept per wingtip trail (halved on low-power devices). */
export const WINGTIP_POINTS = 16;
const TIPS = 2;

const WINGTIP_VERTEX = /* glsl */ `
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

// Flat cel bands across the ribbon: ink, lit, shade, ink (same pattern as render/missiles.ts).
// With `soft` (#2270 B and D): a smooth lit-to-shade ramp, no ink, edges fading out.
const WINGTIP_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec3 shade;
uniform vec3 ink;
uniform float soft;
varying vec4 vColor;
varying float vSide;
void main(void) {
	float s = abs(vSide);
	if (vColor.a <= 0.003 || s > 1.0) discard;
	if (soft > 0.5) {
		vec3 sc = mix(vColor.rgb, shade, 0.85 * (1.0 - smoothstep(-1.0, 0.6, vSide)));
		float edge = 1.0 - smoothstep(0.35, 1.0, s);
		gl_FragColor = vec4(sc, vColor.a * edge);
		return;
	}
	vec3 c = vSide < -0.2 ? mix(vColor.rgb, shade, 0.85) : vColor.rgb;
	if (s > 0.8) c = ink;
	gl_FragColor = vec4(c, vColor.a);
}`;

Effect.ShadersStore['wingtipTrailVertexShader'] = WINGTIP_VERTEX;
Effect.ShadersStore['wingtipTrailFragmentShader'] = WINGTIP_FRAGMENT;

// view: `?wingtiptrails=on` (Experimental toggle, off by default until decided, #2143).
export function pickWingtipTrails(search: string): boolean {
	return new URLSearchParams(search).get('wingtiptrails')?.trim().toLowerCase() === 'on';
}

/**
 * The looks card #2270 compares (`?wingtiplook=`, Experimental choice): A `current`
 * cel-shaded ribbons; B `soft` smooth, no ink; C `thin` cel at half width; D
 * `softthin` both. Duration and flight path are the same in every look.
 */
export const WINGTIP_LOOKS = ['current', 'soft', 'thin', 'softthin'] as const;
export type WingtipLookName = (typeof WINGTIP_LOOKS)[number];

// view: `?wingtiplook=soft|thin|softthin` (Experimental choice, #2277; current by default until #2270 decides).
export function pickWingtipLook(search: string): WingtipLookName {
	const word = new URLSearchParams(search).get('wingtiplook')?.trim().toLowerCase();
	return (WINGTIP_LOOKS as readonly string[]).includes(word ?? '')
		? (word as WingtipLookName)
		: 'current';
}

/** What a look changes: smooth shading without ink, and the ribbon's width scale. */
export function wingtipLookStyle(look: WingtipLookName): { soft: boolean; widthScale: number } {
	return {
		soft: look === 'soft' || look === 'softthin',
		widthScale: look === 'thin' || look === 'softthin' ? 0.5 : 1
	};
}

export function wingtipPointCount(lowPower: boolean): number {
	return lowPower ? Math.ceil(WINGTIP_POINTS / 2) : WINGTIP_POINTS;
}

export interface WingtipTrailConditions {
	readonly inCity: boolean;
	readonly form: 'fighter' | 'guardian' | 'battloid' | 'foot';
	readonly arriving: boolean;
	readonly speed: number;
	readonly roll: number;
	readonly boost: boolean;
	readonly reducedMotion: boolean;
}

/** Whether wingtip condensation ribbons should emit new points this frame. */
export function wingtipTrailsActive(c: WingtipTrailConditions): boolean {
	if (c.reducedMotion || !c.inCity || c.form !== 'fighter') return false;
	if (c.speed < WINGTIP_LOOK.minSpeed) return false;
	return c.arriving || c.boost || Math.abs(c.roll) >= WINGTIP_LOOK.rollThreshold;
}

const LEFT_TIP: Vec3 = { x: -WINGTIP_LOOK.tipX, y: WINGTIP_LOOK.tipY, z: WINGTIP_LOOK.tipZ };
const RIGHT_TIP: Vec3 = { x: WINGTIP_LOOK.tipX, y: WINGTIP_LOOK.tipY, z: WINGTIP_LOOK.tipZ };

/** World-space left and right wingtip positions for a Fighter pose. */
export function wingtipWorldPositions(position: Vec3, orientation: Quat): [Vec3, Vec3] {
	const left = rotateVector(orientation, LEFT_TIP);
	const right = rotateVector(orientation, RIGHT_TIP);
	return [
		{ x: position.x + left.x, y: position.y + left.y, z: position.z + left.z },
		{ x: position.x + right.x, y: position.y + right.y, z: position.z + right.z }
	];
}

export interface WingtipTrailFrame extends WingtipTrailConditions {
	readonly position: Vec3;
	readonly orientation: Quat;
	readonly dtMs: number;
	readonly eye: Vec3;
	readonly pixel: number;
}

export interface WingtipTrailsView {
	frame(input: WingtipTrailFrame): void;
	reset(): void;
}

interface TipRing {
	readonly xyz: Float32Array;
	readonly at: Float32Array;
	head: number;
	count: number;
}

export function createWingtipTrailsView(
	scene: Scene,
	{ lowPower = false, look = 'current' as WingtipLookName } = {}
): WingtipTrailsView {
	const style = wingtipLookStyle(look);
	const baseWidth = WINGTIP_LOOK.width * style.widthScale;
	const points = wingtipPointCount(lowPower);
	const sampleMs = lowPower ? WINGTIP_LOOK.sampleMs * 2 : WINGTIP_LOOK.sampleMs;

	const verts = TIPS * points * 2;
	const positions = new Float32Array(verts * 3);
	const colors = new Float32Array(verts * 4);
	const sides = new Float32Array(verts);
	const indices = new Uint16Array(TIPS * (points - 1) * 6);
	for (let i = 0, k = 0; i < TIPS; i++) {
		for (let j = 0; j < points; j++) {
			const v = (i * points + j) * 2;
			sides[v] = -1;
			sides[v + 1] = 1;
			if (j === points - 1) continue;
			indices.set([v, v + 1, v + 3, v, v + 3, v + 2], k);
			k += 6;
		}
	}

	const material = new ShaderMaterial('wingtip trails', scene, 'wingtipTrail', {
		attributes: ['position', 'color', 'side'],
		uniforms: ['viewProjection', 'shade', 'ink', 'soft'],
		needAlphaBlending: true
	});
	material.alphaMode = Constants.ALPHA_COMBINE;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	material.setColor3('shade', color3(WINGTIP_LOOK.shade));
	material.setColor3('ink', color3(WINGTIP_LOOK.ink));
	material.setFloat('soft', style.soft ? 1 : 0);

	const mesh = new Mesh('wingtip trails', scene);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, true, 3);
	mesh.setVerticesData(VertexBuffer.ColorKind, colors, true, 4);
	mesh.setVerticesData('side', sides, false, 1);
	mesh.setIndices(indices);
	mesh.material = material;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);

	const rings: [TipRing, TipRing] = [
		{ xyz: new Float32Array(points * 3), at: new Float32Array(points), head: 0, count: 0 },
		{ xyz: new Float32Array(points * 3), at: new Float32Array(points), head: 0, count: 0 }
	];
	let clock = 0;
	let emitting = false;

	const along = { x: 0, y: 0, z: 0 };
	const toward = { x: 0, y: 0, z: 0 };
	const across = { x: 0, y: 0, z: 0 };

	function lay(ring: TipRing, tip: Vec3, startFresh: boolean) {
		if (startFresh) {
			ring.head = 0;
			ring.count = 1;
			ring.xyz[0] = tip.x;
			ring.xyz[1] = tip.y;
			ring.xyz[2] = tip.z;
			ring.at[0] = clock;
			return;
		}
		const prev = (ring.head - 1 + points) % points;
		const follow = ring.count >= 2 && clock - ring.at[prev]! < sampleMs;
		if (!follow) {
			ring.head = ring.count === 0 ? 0 : (ring.head + 1) % points;
			ring.count = Math.min(points, ring.count + 1);
		}
		const o = ring.head * 3;
		ring.xyz[o] = tip.x;
		ring.xyz[o + 1] = tip.y;
		ring.xyz[o + 2] = tip.z;
		ring.at[ring.head] = clock;
	}

	function drawRing(i: number, eye: Vec3, pixel: number): boolean {
		const ring = rings[i]!;
		const base = i * points * 2;
		const { xyz, at } = ring;
		const oldest = (ring.head - ring.count + 1 + points) % points;
		let first = -1;
		for (let j = 0; j < ring.count; j++) {
			const p = (oldest + j) % points;
			if (clock - at[p]! < WINGTIP_LOOK.lifeMs) {
				first = j;
				break;
			}
		}
		if (first < 0) {
			ring.count = 0;
			collapse(positions, colors, base, points * 2);
			return false;
		}
		const firstP = (oldest + first) % points;
		const shown = ring.count - first;
		if (shown < 2) {
			collapse(positions, colors, base, points * 2);
			return false;
		}
		for (let j = 0; j < points; j++) {
			const v = base + j * 2;
			const k = j - (points - shown);
			if (k < 0) {
				for (let side = 0; side < 2; side++) {
					const o = (v + side) * 3;
					positions[o] = xyz[firstP * 3]!;
					positions[o + 1] = xyz[firstP * 3 + 1]!;
					positions[o + 2] = xyz[firstP * 3 + 2]!;
					colors[(v + side) * 4 + 3] = 0;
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
			const age = Math.min(1, (clock - at[p]!) / WINGTIP_LOOK.lifeMs);
			const width = Math.max(
				baseWidth * (1 + (WINGTIP_LOOK.spread - 1) * Math.sqrt(age)),
				distance * pixel * WINGTIP_LOOK.minPixels
			);
			const w = n > 1e-9 ? width / n : 0;
			const alpha = WINGTIP_LOOK.alpha * Math.pow(1 - age, 1.4);
			const lit = WINGTIP_LOOK.lit,
				aged = WINGTIP_LOOK.aged;
			for (let side = 0; side < 2; side++) {
				const sign = side === 0 ? -1 : 1;
				const o = (v + side) * 3;
				positions[o] = x + across.x * w * sign;
				positions[o + 1] = y + across.y * w * sign;
				positions[o + 2] = z + across.z * w * sign;
				const c = (v + side) * 4;
				colors[c] = lit[0] + (aged[0] - lit[0]) * age;
				colors[c + 1] = lit[1] + (aged[1] - lit[1]) * age;
				colors[c + 2] = lit[2] + (aged[2] - lit[2]) * age;
				colors[c + 3] = alpha;
			}
		}
		return true;
	}

	function clear() {
		rings[0].count = 0;
		rings[1].count = 0;
		emitting = false;
		mesh.setEnabled(false);
	}

	return {
		frame(input: WingtipTrailFrame) {
			if (input.reducedMotion || !input.inCity || input.form !== 'fighter') {
				clear();
				return;
			}
			clock += input.dtMs;
			const active = wingtipTrailsActive(input);
			if (active) {
				const [left, right] = wingtipWorldPositions(input.position, input.orientation);
				const startFresh = !emitting;
				lay(rings[0], left, startFresh);
				lay(rings[1], right, startFresh);
			}
			emitting = active;

			const showLeft = drawRing(0, input.eye, input.pixel);
			const showRight = drawRing(1, input.eye, input.pixel);
			const any = showLeft || showRight;
			mesh.setEnabled(any);
			if (any) {
				mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
				mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
			}
		},
		reset: clear
	};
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
