// Metal sparks (#2175): a port of the "metal_sparks" hit effect from EH98's
// Low Poly VFX Kit for Godot 4 (credited in CREDITS.md). The kit ships Godot
// scenes, which Babylon cannot load; nothing of it is copied. What is ported is
// its recipe, below in METAL_SPARKS: thin glowing slivers, each stretched
// along its own velocity, sprayed in a cone, slowed by drag and gravity, their
// colour running white-yellow to orange to a red that fades out, drawn
// additively so they never darken what is behind.
//
// One effect, two uses (the ticket's question): a burst (`burst`) throws a
// fixed number at once, as the kit does, for a ceiling panel dying; a scrape
// (`scrape`) emits a stream at a rate by the slide's speed for as long as core
// says the car is dragging along something, trailing behind it. Direction,
// scale and duration are the burst's arguments; the scrape is the same burst
// fed a few sparks every fixed step.
//
// Render only reads (CLAUDE.md "Loop features"): core decides when (the drive
// step's `scrape`, CeilingLights' `takeDarkened`); this only draws. Its random
// numbers come from `seeded()`, its motion from the frame's fx clock, as
// graze.ts's sparks. One dynamic mesh, one draw call, a fixed pool.
import { Effect } from '@babylonjs/core/Materials/effect';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Constants } from '@babylonjs/core/Engines/constants';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../core/breach/random';
import type { Vec3 } from '../core/math';
import type { DriveScrape } from '../core/drive';
import { WORLD_GROUP } from './groups';
import { noShadow } from './shadowPolicy';

/**
 * The kit's metal_sparks.tscn "Sparks" layer, in metres, seconds and m/s,
 * then this game's two uses. Colour-lighting guesses, not yet seen by David.
 */
export const METAL_SPARKS = {
	/** spark.tres: a 0.025 x 0.32 x 0.025 m box, long along its flight. */
	length: 0.32,
	width: 0.025,
	/** scale_min / scale_max. */
	scale: [0.6, 1.1],
	/** amount: sparks in one burst. */
	amount: 40,
	/** lifetime (s). */
	life: 0.6,
	/** spread: degrees off the burst's direction. */
	spread: 60,
	/** initial_velocity_min / max. */
	speed: [4, 8],
	/** damping_min / max, m/s². */
	damping: [0.5, 1.5],
	/** The kit's default gravity, m/s². */
	gravity: 9.8,
	/** color_ramp: white-yellow, orange at half, a red faded out. */
	ramp: [
		[1, 0.98, 0.85, 1],
		[1, 0.7, 0.25, 1],
		[1, 0.35, 0.05, 0]
	],
	/** vfx_add's glow: the colour's multiplier (the kit's 2.4 is for a bloom pass this game lacks). */
	glow: 1.6,
	/** A car scraping: sparks a second per m/s of slide, the cone tighter, trailing behind it. */
	scrape: { perSpeed: 9, most: 160, spread: 25, life: 0.45, scale: 1 },
	/** A ceiling panel dying: a short burst straight down, smaller than a hit's. */
	light: { amount: 18, spread: 40, life: 0.5, scale: 0.8 }
} as const;

export type MetalSparksUse = 'off' | 'scrapes' | 'lights' | 'both';

/** `view`: `?metalsparks=` (Experimental choice, #2175): off today; scrapes, lights or both. */
export function pickMetalSparks(search: string): MetalSparksUse {
	const raw = new URLSearchParams(search).get('metalsparks')?.trim().toLowerCase();
	return raw === 'scrapes' || raw === 'lights' || raw === 'both' ? raw : 'off';
}

export interface SparkBurst {
	/** Sparks thrown. */
	readonly amount: number;
	/** Degrees off `dir`. */
	readonly spread: number;
	/** Seconds each lives. */
	readonly life: number;
	/** Size and speed together: 1 is the kit's. */
	readonly scale: number;
}

export interface MetalSparksView {
	/** A one-off burst at `at` along `dir` (unit), the kit's look by default. */
	burst(at: Vec3, dir: Vec3, opts?: Partial<SparkBurst>): void;
	/** One fixed step (`stepMs`) of a car's side dragged along something: a few sparks trailing it. */
	scrape(s: DriveScrape, stepMs: number): void;
	/** Moves and draws them, `dtMs` of the fx clock on. */
	frame(dtMs: number): void;
	/** Sparks alive now, for the cost check. */
	live(): number;
	readonly mesh: Mesh;
	dispose(): void;
}

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec4 color;
uniform mat4 viewProjection;
varying vec4 vColor;
void main(void) {
	vColor = color;
	gl_Position = viewProjection * vec4(position, 1.0);
}`;

// vfx_add: rgb * glow * alpha, added; never darkens.
const FRAGMENT = /* glsl */ `
precision highp float;
uniform float glow;
varying vec4 vColor;
void main(void) {
	if (vColor.a <= 0.003) discard;
	gl_FragColor = vec4(vColor.rgb * glow * vColor.a, 1.0);
}`;

Effect.ShadersStore['metalSparksVertexShader'] = VERTEX;
Effect.ShadersStore['metalSparksFragmentShader'] = FRAGMENT;

/** Each spark: a four-sided sliver, 8 corners, its 4 sides 8 triangles. */
const CORNERS = 8;
const SIDES = [0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];

/** The ramp's colour at `t` (0..1 of its life), into `out`. */
export function rampAt(t: number, out: number[] = [0, 0, 0, 0]): number[] {
	const r = METAL_SPARKS.ramp;
	const u = Math.min(1, Math.max(0, t)) * 2;
	const a = u < 1 ? r[0] : r[1],
		b = u < 1 ? r[1] : r[2],
		f = u < 1 ? u : u - 1;
	for (let i = 0; i < 4; i++) out[i] = a[i]! + (b[i]! - a[i]!) * f;
	return out;
}

/** The pool's size: a ceiling's burst and a couple of scrapes at once, halved on a low-power device. */
export function sparkPool(lowPower: boolean): number {
	return lowPower ? 128 : 256;
}

export function createMetalSparksView(
	scene: Scene,
	{ lowPower = false, seed = 2175 } = {}
): MetalSparksView {
	const size = sparkPool(lowPower);
	const random = seeded(seed);
	const between = (r: readonly [number, number] | readonly number[]) =>
		r[0]! + (r[1]! - r[0]!) * random();
	// Per spark: position, velocity, age and life (s), damping, size.
	const pos = new Float32Array(size * 3);
	const vel = new Float32Array(size * 3);
	const age = new Float32Array(size).fill(Infinity);
	const life = new Float32Array(size).fill(1);
	const damp = new Float32Array(size);
	const scale = new Float32Array(size);
	let next = 0;
	let alive = 0;
	let carry = 0;

	const positions = new Float32Array(size * CORNERS * 3);
	const colors = new Float32Array(size * CORNERS * 4);
	const indices = new Uint16Array(size * SIDES.length);
	for (let i = 0; i < size; i++)
		for (let k = 0; k < SIDES.length; k++) indices[i * SIDES.length + k] = i * CORNERS + SIDES[k]!;

	const material = new ShaderMaterial('metal sparks', scene, 'metalSparks', {
		attributes: ['position', 'color'],
		uniforms: ['viewProjection', 'glow'],
		needAlphaBlending: true
	});
	material.alphaMode = Constants.ALPHA_ONEONE;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	material.setFloat('glow', METAL_SPARKS.glow);

	const mesh = new Mesh('metal sparks', scene);
	mesh.setVerticesData(VertexBuffer.PositionKind, positions, true, 3);
	mesh.setVerticesData(VertexBuffer.ColorKind, colors, true, 4);
	mesh.setIndices(indices);
	mesh.material = material;
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.setEnabled(false);
	// Glowing slivers a hand long that live half a second: light, not a body.
	noShadow([mesh], 'vfx');

	/** A random unit vector within `spread` degrees of `dir`. */
	function cone(dir: Vec3, spread: number): Vec3 {
		// Two axes across dir.
		const ax = Math.abs(dir.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
		let ux = dir.y * ax.z - dir.z * ax.y,
			uy = dir.z * ax.x - dir.x * ax.z,
			uz = dir.x * ax.y - dir.y * ax.x;
		const ul = Math.hypot(ux, uy, uz) || 1;
		ux /= ul;
		uy /= ul;
		uz /= ul;
		const wx = dir.y * uz - dir.z * uy,
			wy = dir.z * ux - dir.x * uz,
			wz = dir.x * uy - dir.y * ux;
		// Uniform over the cone's cap.
		const cosMax = Math.cos((spread * Math.PI) / 180);
		const c = 1 - random() * (1 - cosMax);
		const s = Math.sqrt(Math.max(0, 1 - c * c));
		const phi = random() * Math.PI * 2;
		const a = Math.cos(phi) * s,
			b = Math.sin(phi) * s;
		return {
			x: dir.x * c + ux * a + wx * b,
			y: dir.y * c + uy * a + wy * b,
			z: dir.z * c + uz * a + wz * b
		};
	}

	function emit(at: Vec3, dir: Vec3, spread: number, lifeS: number, k: number, speedScale = 1) {
		const i = next;
		next = (next + 1) % size;
		const v = cone(dir, spread);
		const speed = between(METAL_SPARKS.speed) * k * speedScale;
		pos[i * 3] = at.x;
		pos[i * 3 + 1] = at.y;
		pos[i * 3 + 2] = at.z;
		vel[i * 3] = v.x * speed;
		vel[i * 3 + 1] = v.y * speed;
		vel[i * 3 + 2] = v.z * speed;
		age[i] = 0;
		life[i] = lifeS * (0.75 + 0.5 * random());
		damp[i] = between(METAL_SPARKS.damping);
		scale[i] = between(METAL_SPARKS.scale) * k;
		mesh.setEnabled(true);
	}

	const color = [0, 0, 0, 0];
	function draw() {
		alive = 0;
		for (let i = 0; i < size; i++) {
			const o = i * CORNERS;
			if (!(age[i]! < life[i]!)) {
				// Collapsed to a point, alpha 0: drawn as nothing.
				for (let c = 0; c < CORNERS; c++) colors[(o + c) * 4 + 3] = 0;
				for (let c = 0; c < CORNERS * 3; c++) positions[o * 3 + c] = pos[i * 3 + (c % 3)]!;
				continue;
			}
			alive++;
			rampAt(age[i]! / life[i]!, color);
			const vx = vel[i * 3]!,
				vy = vel[i * 3 + 1]!,
				vz = vel[i * 3 + 2]!;
			const vl = Math.hypot(vx, vy, vz) || 1;
			// Along its flight (particle_flag_align_y), the sliver's tail behind its head.
			const fx = vx / vl,
				fy = vy / vl,
				fz = vz / vl;
			const len = METAL_SPARKS.length * scale[i]!;
			const w = (METAL_SPARKS.width * scale[i]!) / 2;
			// Two axes across the flight.
			const up = Math.abs(fy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
			let ax = fy * up[2]! - fz * up[1]!,
				ay = fz * up[0]! - fx * up[2]!,
				az = fx * up[1]! - fy * up[0]!;
			const al = Math.hypot(ax, ay, az) || 1;
			ax = (ax / al) * w;
			ay = (ay / al) * w;
			az = (az / al) * w;
			const bx = fy * az - fz * ay,
				by = fz * ax - fx * az,
				bz = fx * ay - fy * ax;
			const px = pos[i * 3]!,
				py = pos[i * 3 + 1]!,
				pz = pos[i * 3 + 2]!;
			for (let end = 0; end < 2; end++) {
				const t = end === 0 ? -len / 2 : len / 2;
				const cx = px + fx * t,
					cy = py + fy * t,
					cz = pz + fz * t;
				const ring = [
					[ax, ay, az],
					[bx, by, bz],
					[-ax, -ay, -az],
					[-bx, -by, -bz]
				];
				for (let r = 0; r < 4; r++) {
					const v = o + end * 4 + r;
					positions[v * 3] = cx + ring[r]![0]!;
					positions[v * 3 + 1] = cy + ring[r]![1]!;
					positions[v * 3 + 2] = cz + ring[r]![2]!;
					colors[v * 4] = color[0]!;
					colors[v * 4 + 1] = color[1]!;
					colors[v * 4 + 2] = color[2]!;
					colors[v * 4 + 3] = color[3]!;
				}
			}
		}
		mesh.updateVerticesData(VertexBuffer.PositionKind, positions);
		mesh.updateVerticesData(VertexBuffer.ColorKind, colors);
		if (!alive) mesh.setEnabled(false);
	}

	return {
		mesh,
		burst(at, dir, opts = {}) {
			const b = {
				amount: METAL_SPARKS.amount,
				spread: METAL_SPARKS.spread,
				life: METAL_SPARKS.life,
				scale: 1,
				...opts
			};
			for (let n = 0; n < b.amount; n++) emit(at, dir, b.spread, b.life, b.scale);
		},
		scrape(s, stepMs) {
			const k = METAL_SPARKS.scrape;
			carry += Math.min(k.most, k.perSpeed * s.speed) * (stepMs / 1000);
			// Thrown back along the slide, off the face and a little up: they trail the car.
			const dx = -s.ax * 0.8 + s.nx * 0.5,
				dy = 0.35,
				dz = -s.az * 0.8 + s.nz * 0.5;
			const dl = Math.hypot(dx, dy, dz);
			const dir = { x: dx / dl, y: dy / dl, z: dz / dl };
			// Faster slides throw them faster, within the kit's range doubled.
			const speedScale = Math.min(2, 0.5 + s.speed / 12);
			while (carry >= 1) {
				carry -= 1;
				emit(s.at, dir, k.spread, k.life, k.scale, speedScale);
			}
		},
		frame(dtMs) {
			if (!mesh.isEnabled()) return;
			const dt = Math.min(0.1, dtMs / 1000);
			for (let i = 0; i < size; i++) {
				if (!(age[i]! < life[i]!)) continue;
				age[i]! += dt;
				const vx = vel[i * 3]!,
					vy = vel[i * 3 + 1]!,
					vz = vel[i * 3 + 2]!;
				const vl = Math.hypot(vx, vy, vz);
				// Damping takes m/s² off the speed, never past still.
				const keep = vl > 0 ? Math.max(0, vl - damp[i]! * dt) / vl : 0;
				vel[i * 3] = vx * keep;
				vel[i * 3 + 1] = vy * keep - METAL_SPARKS.gravity * dt;
				vel[i * 3 + 2] = vz * keep;
				pos[i * 3]! += vel[i * 3]! * dt;
				pos[i * 3 + 1]! += vel[i * 3 + 1]! * dt;
				pos[i * 3 + 2]! += vel[i * 3 + 2]! * dt;
			}
			draw();
		},
		live: () => alive,
		dispose() {
			mesh.dispose();
			material.dispose();
		}
	};
}
