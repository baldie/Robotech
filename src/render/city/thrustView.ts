// The ball of thrust an Invid Scout flies on (#3301), and the light it throws
// under it. David: "a large bright pink ball of thrust coming from their back".
// After a frame of the show he keeps: one ball, not a flame, at the middle of
// the back edge, white-hot nearly all the way out, then a soft pink glow; no
// trail, no sparks, no cone.
//
// All of them are two draws, however many fly: two pools of thin instances, made
// empty at load so their shaders are built behind the biome card (#3283). The
// ball takes no haze, so it stays bright through the sandstorm. The light is laid
// on what it stands or flies over (#2461's way: no lamp in every street shader);
// walls beside it are not lit.
//
// Render only reads: how big the ball is is core's (core/earth/scoutFly thrustOf).
// Taste call (silhouettes, colour-lighting): sizes and colours are guesses from
// David's picture, not yet seen by him.
import { Constants } from '@babylonjs/core/Engines/constants';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import { TROOPER_SCALE, type Scout } from '../../core/earth/scout';
import { thrustOf } from '../../core/earth/scoutFly';
import { ARRIVALS, skyLook } from '../../core/earth/arrivals';
import type { Vec3 } from '../../core/math';
import { coplanar } from '../coplanar';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { faceEye } from './softLight';

export const BALL = {
	/** Its radius (m), about a third of the shell's width across; its glow reaches this much further out, as a share of that. */
	r: 0.5,
	glow: 0.42,
	/** Where its middle is: over the Scout's feet, and behind its own middle (m). */
	up: 2.38,
	back: 1.45,
	/** The light under it: how far out it reaches (m), how strong at its middle, and the height it is lost from (m). */
	light: { wide: 5, strength: 0.6, high: 8 }
} as const;

/** A Soldier's (#3424), to come down on (#3431) and to fly (#4163): on its own back. */
const SOLDIER_BACK = { up: 1.35, back: 0.6 } as const;
/** ...and a Shock Trooper (#3425) the same. */
const TROOPER_BACK = { up: 4.6 * TROOPER_SCALE, back: 2.5 * TROOPER_SCALE } as const;
/** An Enforcer's as it flies over the town (#4163): between its engines, and this many times a Scout's. A guess. */
const ENFORCER_BACK = { up: 7.3, back: 3.6, big: 2.6 } as const;
/**
 * High in the sky (#3431) it is a star: never smaller, from its middle to the end
 * of its glow, than this share of how far off it is, as it comes on and at its
 * brightest, halfway down. There it is this big at the least (m), over the whole of
 * whoever it carries and this far before them, since that is when their body is
 * first drawn: it comes out of the light, never out of nothing. Guesses.
 */
export const STAR = {
	least: 0.004,
	most: 0.0065,
	covers: 3.4,
	before: 3,
	/** ...and as it touches down, this much of the first: still to be found from the street. */
	last: 0.65,
	/** Its white heart is this pink from this far off (m), or it is lost on a pale cloud; near by it is as white as ever. */
	tint: [1, 0.45, 0.68],
	pink: 250
} as const;

/** From its middle (0) to the end of its glow (1): how far out, its colour, and how much of what is behind it shows. */
const RIM = 1 / (1 + BALL.glow);
type Ring = readonly [out: number, r: number, g: number, b: number, a: number];
const RINGS: readonly Ring[] = [
	[0, 1, 1, 1, 1],
	[0.86 * RIM, 1, 0.93, 0.96, 1],
	[RIM, 1, 0.74, 0.84, 0.96],
	[RIM + 0.12 * (1 - RIM), 1, 0.42, 0.58, 0.72],
	[RIM + 0.45 * (1 - RIM), 1, 0.25, 0.42, 0.4],
	[RIM + 0.75 * (1 - RIM), 1, 0.18, 0.36, 0.13],
	[1, 1, 0.16, 0.34, 0]
];
const SHINE: readonly Ring[] = Array.from({ length: 7 }, (_, k) => {
	const out = k / 6;
	return [out, 1, 0.4, 0.62, (1 - out) ** 2];
});
const SIDES = 28;
/** The most that fly at once: more than the biggest wave (core/earth/waveCounts). */
const SLOTS = 20;
/** Metres the light lies over its floor. */
const LIFT = 0.05;

export interface ThrustView {
	/** The balls, then their light. */
	readonly meshes: readonly Mesh[];
	/**
	 * The Scouts as they are `alpha` of the way through the step; `floor` is how
	 * high what is under a place is.
	 */
	frame(scouts: readonly Scout[], alpha: number, floor: (p: Vec3) => number): void;
	/** How strong the `k`th light on the ground is now, 0 to 1: a test's. */
	lit(k: number): number;
	dispose(): void;
}

export function createThrustView(scene: Scene): ThrustView {
	const paints: StandardMaterial[] = [];
	/** A disc a metre from its middle to its edge, facing -z or up, and room for as many as can fly. */
	const pool = (name: string, rings: readonly Ring[], flat: boolean, blend: number) => {
		const positions: number[] = [];
		const colors: number[] = [];
		const indices: number[] = [];
		rings.forEach(([out, r, g, b, a], n) => {
			for (let k = 0; k < SIDES; k++) {
				const turn = (k / SIDES) * 2 * Math.PI;
				const [x, y] = [Math.cos(turn) * out, Math.sin(turn) * out];
				positions.push(x, flat ? 0 : y, flat ? y : 0);
				colors.push(r, g, b, a);
				if (!n) continue;
				const [here, next] = [n * SIDES + k, n * SIDES + ((k + 1) % SIDES)];
				indices.push(here - SIDES, here, next, here - SIDES, next, next - SIDES);
			}
		});
		const mesh = new Mesh(name, scene);
		const data = new VertexData();
		Object.assign(data, { positions, colors, indices });
		data.applyToMesh(mesh);
		const paint = new StandardMaterial(name, scene);
		paint.diffuseColor = Color3.Black();
		paint.specularColor = Color3.Black();
		paint.emissiveColor = Color3.White();
		paint.disableLighting = true;
		paint.backFaceCulling = false;
		paint.disableDepthWrite = true;
		paint.alphaMode = blend;
		// Its colours as they are: the film curve would have its white grey.
		if (!flat) paint.imageProcessingConfiguration = new ImageProcessingConfiguration();
		paints.push(paint);
		mesh.material = paint;
		mesh.hasVertexAlpha = true;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.alwaysSelectAsActiveMesh = true;
		const at = new Float32Array(SLOTS * 16);
		const strength = new Float32Array(SLOTS * 4).fill(1);
		mesh.thinInstanceSetBuffer('matrix', at, 16, false);
		mesh.thinInstanceSetBuffer('color', strength, 4, false);
		mesh.thinInstanceCount = 0;
		mesh.setEnabled(false);
		return { mesh, at, strength };
	};
	// Laid over what is behind it, not added to it: added light is lost on a bright sky.
	const balls = pool('Invid thrust', RINGS, false, Constants.ALPHA_COMBINE);
	const lights = pool('Invid thrust: light', SHINE, true, Constants.ALPHA_ADD);
	coplanar(lights.mesh.material!, 'thrustLight');
	noShadow([balls.mesh, lights.mesh], 'vfx');

	const [at, size, turn, matrix] = [new Vector3(), new Vector3(), new Quaternion(), new Matrix()];
	const level = Quaternion.Identity();
	const show = ({ mesh }: { mesh: Mesh }, n: number) => {
		mesh.thinInstanceCount = n;
		if (n) mesh.thinInstanceBufferUpdated('matrix');
		if (mesh.isEnabled(false) !== n > 0) mesh.setEnabled(n > 0);
	};
	return {
		meshes: [balls.mesh, lights.mesh],
		frame(scouts, alpha, floor) {
			const eye = scene.activeCamera?.globalPosition ?? Vector3.ZeroReadOnly;
			let flying = 0;
			let lit = 0;
			for (const s of scouts) {
				// A Royal Command Battloid's (#3432) are its own model's.
				if (s.royal) continue;
				const sky = skyLook(s);
				const k = sky ? sky.on : thrustOf(s.flight);
				if (k <= 0 || flying === SLOTS) continue;
				const { position: a, heading: h } = s.before;
				const { position: b } = s;
				const by = s.heading - h;
				const heading = h + Math.atan2(Math.sin(by), Math.cos(by)) * alpha;
				const feet = {
					x: a.x + (b.x - a.x) * alpha,
					y: a.y + (b.y - a.y) * alpha,
					z: a.z + (b.z - a.z) * alpha
				};
				const giant = !!s.enforcer && !sky;
				const on = giant ? ENFORCER_BACK : s.trooper ? TROOPER_BACK : s.kind ? SOLDIER_BACK : BALL;
				at.set(
					feet.x - Math.sin(heading) * on.back,
					feet.y + on.up,
					feet.z - Math.cos(heading) * on.back
				);
				let r = BALL.r * (1 + BALL.glow) * (giant ? ENFORCER_BACK.big : 1);
				let pink = 0;
				if (sky) {
					// Coming down out of the sky (#3431).
					const off = Vector3.Distance(at, eye);
					pink = Math.min(1, off / STAR.pink);
					const { least, most, covers, before, last } = STAR;
					const star = off * (least + (most - least) * sky.flare) * (last + (1 - last) * sky.star);
					r = Math.max(r, star, covers * sky.flare) * ARRIVALS[s.kind ?? 'scout'].light;
					if (off > before) {
						Vector3.LerpToRef(at, eye, (before * sky.flare) / off, at);
						at.y += (1 - on.up) * sky.flare;
					}
				}
				faceEye(at, eye, turn);
				size.setAll(r * k);
				Matrix.ComposeToRef(size, turn, at, matrix);
				STAR.tint.forEach((c, n) => {
					balls.strength[flying * 4 + n] = 1 + (c - 1) * pink;
				});
				matrix.copyToArray(balls.at, flying++ * 16);

				const ground = floor({ x: at.x, y: feet.y, z: at.z });
				const near = 1 - (at.y - ground - on.up) / BALL.light.high;
				if (near < 1e-3) continue;
				const strong = BALL.light.strength * k * Math.min(1, near) ** 2;
				size.setAll(BALL.light.wide);
				at.y = ground + LIFT;
				Matrix.ComposeToRef(size, level, at, matrix);
				matrix.copyToArray(lights.at, lit * 16);
				lights.strength[lit++ * 4 + 3] = strong;
			}
			show(balls, flying);
			if (flying) balls.mesh.thinInstanceBufferUpdated('color');
			show(lights, lit);
			if (lit) lights.mesh.thinInstanceBufferUpdated('color');
		},
		lit: (k) => (k < lights.mesh.thinInstanceCount ? lights.strength[k * 4 + 3]! : 0),
		dispose() {
			balls.mesh.dispose();
			lights.mesh.dispose();
			for (const paint of paints) paint.dispose();
		}
	};
}
