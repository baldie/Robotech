/**
 * Afterburner plumes and thrust diamonds (#78). One mesh per craft, parented
 * to the node its nozzles are measured in, so it flies with the craft for
 * free. Each nozzle is a handful of quads: an axial streak for the plume body
 * (seen from the side), a glow over the exit, and DIAMOND_SLOTS camera-facing
 * diamonds along the thrust axis (seen from behind they stack into rings). The
 * CPU works out the shapes per nozzle group in src/core/exhaust and uploads
 * them as a small uniform table; the shaders only place and shade quads.
 *
 * Additive, no depth write, never a shadow caster: lighting (#77) adds only
 * the meshes the model loader returns, and these are made separately.
 * ShaderMaterial skips the scene's image processing, so ACES tone mapping
 * (#86) does not change these colours.
 */
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color3, Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { Nozzle, NozzleGroup } from '../../core/exhaust/nozzles';
import {
	DIAMOND_SLOTS,
	plumeShape,
	SPOOL_SECONDS,
	stepThrust,
	type BurnerLook,
	type CraftPlume,
	type PlumeShape
} from '../../core/exhaust/plume';
import { jetHeat, type Jet } from '../../core/exhaust/scorch';
import type { ProjectedPlume } from '../../core/exhaust/shimmer';
import { WORLD_GROUP } from '../groups';

const GROUPS: readonly NozzleGroup[] = ['main', 'boost', 'vernier', 'foot'];
/** Body, exit glow, then the diamonds. */
const SLOTS = 2 + DIAMOND_SLOTS;

const vertex = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 axis;
attribute vec2 corner;
attribute vec3 slot; // slot index, group index, nozzle radius
uniform mat4 worldView;
uniform mat4 projection;
uniform vec4 shape[${GROUPS.length * SLOTS}];
uniform float time;
varying vec2 vUv;
varying float vKind;
varying float vBright;
varying float vSide;
varying float vFoot;
void main() {
	vFoot = slot.y > 2.5 ? 1.0 : 0.0;
	vec4 s = shape[int(slot.y) * ${SLOTS} + int(slot.x)];
	float r = slot.z;
	vec3 origin = (worldView * vec4(position, 1.0)).xyz;
	vec3 a = normalize(mat3(worldView) * axis);
	vec3 toEye = normalize(-origin);
	// How side-on the plume is: 1 seen from the side, 0 looking down the axis.
	vec3 across = a - toEye * dot(a, toEye);
	float sideOn = clamp(length(across), 0.0, 1.0);
	vec3 along = sideOn > 1e-3 ? across / sideOn : vec3(0.0, 1.0, 0.0);
	vec3 perp = normalize(cross(along, toEye));
	vec3 p;
	vUv = corner;
	vSide = sideOn;
	float flicker = 0.93 + 0.07 * sin(time * 53.0 + slot.x * 1.7 + position.x * 3.0);
	if (slot.x < 0.5) {
		// Body: a streak from the exit down the axis, tapering, faded end-on.
		float len = s.x * r;
		float w = s.y * r * mix(1.0, 0.45, corner.y);
		p = origin + a * len * corner.y + perp * w * corner.x;
		vKind = 0.0;
		vBright = s.z * flicker * smoothstep(0.04, 0.45, sideOn);
	} else {
		// Glow (slot 1) and diamonds: camera-facing, stretched along the axis
		// as the plume turns side-on, so a diamond reads as a rhombus from the
		// side and a disc from behind.
		vec3 centre = origin + a * s.x * r;
		float size = s.y * r;
		float stretch = slot.x < 1.5 ? 1.0 : 1.0 + 0.9 * sideOn;
		p = centre + along * corner.y * size * stretch + perp * corner.x * size;
		vKind = slot.x < 1.5 ? 1.0 : 2.0;
		vBright = s.z * flicker;
		vUv = corner;
	}
	if (vBright <= 0.0) p = vec3(0.0, 0.0, -1.0); // collapse behind the eye: culled
	gl_Position = projection * vec4(p, 1.0);
}`;

const fragment = /* glsl */ `
precision highp float;
uniform vec3 core;
uniform vec3 edge;
uniform vec3 diamond;
uniform vec3 footCore;
uniform vec3 footEdge;
uniform vec3 footDiamond;
varying vec2 vUv;
varying float vKind;
varying float vBright;
varying float vSide;
varying float vFoot;
void main() {
	// The feet may burn in their own colours (#785, CraftPlume.foot).
	vec3 hot = mix(core, footCore, vFoot);
	vec3 rim = mix(edge, footEdge, vFoot);
	vec3 cell = mix(diamond, footDiamond, vFoot);
	vec3 colour;
	float k;
	if (vKind < 0.5) {
		float v = clamp(vUv.y, 0.0, 1.0);
		float u = abs(vUv.x);
		float fall = pow(1.0 - v, 1.6);
		float width = exp(-u * u * 4.0);
		float centre = exp(-u * u * 25.0) * (1.0 - v);
		colour = mix(rim, hot, centre);
		k = fall * width;
	} else if (vKind < 1.5) {
		float d = length(vUv);
		k = exp(-d * d * 5.0);
		colour = mix(rim, hot, exp(-d * d * 12.0));
	} else {
		// Rhombus side-on, disc end-on.
		float d = mix(length(vUv), abs(vUv.x) + abs(vUv.y), vSide);
		k = smoothstep(1.0, 0.15, d);
		k *= k;
		colour = mix(cell, vec3(1.0), 0.35 * k);
	}
	k *= vBright;
	if (k <= 0.002) discard;
	gl_FragColor = vec4(colour * k, 1.0);
}`;

/** One craft's burners. */
export interface CraftBurner {
	/** Ease the plume toward `target` thrust (0-1, see thrustTarget). */
	drive(target: number, dtMs: number): void;
	readonly thrust: number;
	/**
	 * Eases the `foot` nozzles alone toward `target` (a foe's feet, #785,
	 * core/exhaust/footJets). Until it is called they burn with `drive`, as the
	 * player's feet do (#398).
	 */
	driveFeet(target: number, dtMs: number): void;
	/** The feet's thrust: their own once driveFeet is called, else `thrust`. */
	readonly feet: number;
	readonly mesh: Mesh;
	/**
	 * Settles once the plume shader is compiled. It is compiled when the burner
	 * is built, so the first frame the plume shows (the intruder's, at contact)
	 * does not stall on it (#91 review). Always resolves.
	 */
	readonly compiled: Promise<void>;
	/**
	 * Moves and turns the nozzles (#2979, render/feetSteer): the same ones in the
	 * same order. Until it is called they stay where they were made.
	 */
	aim(nozzles: readonly Nozzle[]): void;
	/** Plumes projected for the shimmer mask; `into` is appended to. */
	project(scene: Scene, into: ProjectedPlume[]): void;
	/**
	 * Each nozzle's jet in world space as last drawn, for the scorch marks
	 * (#414); `into` is appended to. `burst` is the transform's (core/exhaust
	 * scorch transformBurst). Nothing while the plume is hidden.
	 */
	jets(into: Jet[], burst: number): void;
}

export interface Exhaust {
	readonly look: BurnerLook | null;
	craft(
		name: string,
		parent: TransformNode,
		nozzles: readonly Nozzle[],
		plume: CraftPlume
	): CraftBurner;
	/** Every burner made so far, for the shimmer. */
	readonly burners: readonly CraftBurner[];
}

/** Every quad corner of a nozzle sits on its exit and knows its axis: the shader does the rest. */
function placeNozzles(nozzles: readonly Nozzle[], position: Float32Array, axis: Float32Array) {
	nozzles.forEach(({ position: p, direction: d }, n) => {
		for (let v = n * SLOTS * 4; v < (n + 1) * SLOTS * 4; v++) {
			position.set([p.x, p.y, p.z], v * 3);
			axis.set([d.x, d.y, d.z], v * 3);
		}
	});
}

function buildMesh(name: string, scene: Scene, nozzles: readonly Nozzle[]): Mesh {
	const quads = nozzles.length * SLOTS;
	const position = new Float32Array(quads * 12);
	const axis = new Float32Array(quads * 12);
	const corner = new Float32Array(quads * 8);
	const slot = new Float32Array(quads * 12);
	const indices = new Uint16Array(quads * 6);
	placeNozzles(nozzles, position, axis);
	let q = 0;
	for (const n of nozzles) {
		const group = GROUPS.indexOf(n.group);
		for (let s = 0; s < SLOTS; s++, q++) {
			// The body runs 0..1 along its length; sprites are centred.
			const corners = s === 0 ? [-1, 0, 1, 0, 1, 1, -1, 1] : [-1, -1, 1, -1, 1, 1, -1, 1];
			for (let v = 0; v < 4; v++) {
				const i = q * 4 + v;
				corner.set([corners[v * 2]!, corners[v * 2 + 1]!], i * 2);
				slot.set([s, group, n.radius], i * 3);
			}
			indices.set(
				[0, 1, 2, 0, 2, 3].map((k) => q * 4 + k),
				q * 6
			);
		}
	}
	const mesh = new Mesh(name, scene);
	mesh.setVerticesData('position', position, false, 3);
	mesh.setVerticesData('axis', axis, false, 3);
	mesh.setVerticesData('corner', corner, false, 2);
	mesh.setVerticesData('slot', slot, false, 3);
	mesh.setIndices(indices);
	// Every vertex sits on a nozzle, so the bounding box is a point: never cull.
	mesh.alwaysSelectAsActiveMesh = true;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.receiveShadows = false;
	return mesh;
}

/** Writes one vec4 of the shape table in place. */
function put(table: number[], at: number, x: number, y: number, z: number) {
	table[at] = x;
	table[at + 1] = y;
	table[at + 2] = z;
	table[at + 3] = 0;
}

function writeShape(table: number[], group: number, shape: PlumeShape) {
	const base = group * SLOTS * 4;
	put(table, base, shape.length, shape.width, shape.brightness);
	put(table, base + 4, 0, 1.6 * shape.width, shape.glow);
	shape.diamonds.forEach((d, i) => put(table, base + (2 + i) * 4, d.offset, d.size, d.brightness));
}

/** `look` null (`?burner=off`) builds nothing and returns burners that only track thrust. */
export function createExhaust(scene: Scene, look: BurnerLook | null): Exhaust {
	const burners: CraftBurner[] = [];
	let time = 0;
	if (look) {
		scene.onBeforeRenderObservable.add(() => {
			time = (time + Math.min(scene.getEngine().getDeltaTime(), 100) / 1000) % 600;
		});
	}
	return {
		look,
		burners,
		craft(name, parent, made, plume) {
			let nozzles = made;
			let aimed: { position: Float32Array; axis: Float32Array } | null = null;
			const mesh = buildMesh(name + ' afterburners', scene, look ? nozzles : []);
			mesh.parent = parent;
			mesh.setEnabled(!!look);
			// One array for the material's life: reshape writes it in place and
			// the material uploads it at every bind, so a frame allocates nothing.
			const table: number[] = new Array<number>(GROUPS.length * SLOTS * 4).fill(0);
			const shapes = new Map<NozzleGroup, PlumeShape>();
			let thrust = 0;
			let feet: number | null = null;
			const reshape = () => {
				GROUPS.forEach((g, i) => {
					const shape = plumeShape(g === 'foot' ? (feet ?? thrust) : thrust, g, plume);
					shapes.set(g, shape);
					writeShape(table, i, shape);
				});
			};
			reshape();
			let compiled: Promise<void> = Promise.resolve();
			if (look) {
				const material = new ShaderMaterial(
					name + ' afterburner',
					scene,
					{ vertexSource: vertex, fragmentSource: fragment },
					{
						attributes: ['position', 'axis', 'corner', 'slot'],
						uniforms: [
							'worldView',
							'projection',
							'shape',
							'time',
							'core',
							'edge',
							'diamond',
							'footCore',
							'footEdge',
							'footDiamond'
						],
						needAlphaBlending: true
					}
				);
				material.alphaMode = Constants.ALPHA_ONEONE;
				material.backFaceCulling = false;
				material.disableDepthWrite = true;
				material.setColor3('core', toColor(plume.core));
				material.setColor3('edge', toColor(plume.edge));
				material.setColor3('diamond', toColor(plume.diamond));
				const feet = plume.foot ?? plume;
				material.setColor3('footCore', toColor(feet.core));
				material.setColor3('footEdge', toColor(feet.edge));
				material.setColor3('footDiamond', toColor(feet.diamond));
				material.setArray4('shape', table);
				mesh.material = material;
				compiled = material.forceCompilationAsync(mesh).catch(() => undefined);
				// Values set before the frame land in this frame (see battle/index.ts).
				scene.onBeforeRenderObservable.add(() => material.setFloat('time', time));
			}
			const world = new Vector3(),
				end = new Vector3(),
				view = new Vector3(),
				ndc = new Vector3();
			const axis = new Vector3();
			const burner: CraftBurner = {
				mesh,
				compiled,
				get thrust() {
					return thrust;
				},
				get feet() {
					return feet ?? thrust;
				},
				drive(target, dtMs) {
					const next = stepThrust(thrust, target, dtMs, SPOOL_SECONDS);
					if (next === thrust) return;
					thrust = next;
					reshape();
				},
				driveFeet(target, dtMs) {
					const was = feet ?? 0;
					const next = stepThrust(was, target, dtMs, SPOOL_SECONDS);
					if (next === feet) return;
					feet = next;
					reshape();
				},
				aim(next) {
					nozzles = next;
					if (!look) return;
					const first = !aimed;
					const size = next.length * SLOTS * 12;
					aimed ??= { position: new Float32Array(size), axis: new Float32Array(size) };
					placeNozzles(next, aimed.position, aimed.axis);
					for (const kind of ['position', 'axis'] as const) {
						if (first) mesh.setVerticesData(kind, aimed[kind], true, 3);
						else mesh.updateVerticesData(kind, aimed[kind]);
					}
				},
				project(s, into) {
					if (!look || !mesh.isEnabled()) return;
					const m = parent.getWorldMatrix();
					const vm = s.getViewMatrix(),
						pm = s.getProjectionMatrix(),
						tm = s.getTransformMatrix();
					for (const n of nozzles) {
						const shape = shapes.get(n.group)!;
						if (shape.brightness <= 0) continue;
						const r = n.radius;
						const uv = (from: number, out: { x: number; y: number }) => {
							world.set(
								n.position.x + n.direction.x * from * r,
								n.position.y + n.direction.y * from * r,
								n.position.z + n.direction.z * from * r
							);
							Vector3.TransformCoordinatesToRef(world, m, end);
							Vector3.TransformCoordinatesToRef(end, vm, view);
							Vector3.TransformCoordinatesToRef(end, tm, ndc);
							out.x = (ndc.x + 1) / 2;
							out.y = (ndc.y + 1) / 2;
							return view.z;
						};
						const start = { x: 0, y: 0 },
							stop = { x: 0, y: 0 };
						const za = uv(0.6, start);
						const zb = uv(shape.length * 0.9, stop);
						const depth = Math.max(0.5, (za + zb) / 2);
						into.push({
							start,
							end: stop,
							behind: za <= 0 || zb <= 0,
							// World radius over view depth, in fractions of the screen height.
							radius: (1.8 * shape.width * r * pm.m[5]!) / depth / 2,
							strength: shape.brightness
						});
					}
				},
				jets(into, burst) {
					if (!look || !mesh.isEnabled()) return;
					const m = parent.getWorldMatrix();
					for (const n of nozzles) {
						const heat = jetHeat(n.group === 'foot' ? (feet ?? thrust) : thrust, n.group, burst);
						if (heat <= 0) continue;
						world.set(n.position.x, n.position.y, n.position.z);
						Vector3.TransformCoordinatesToRef(world, m, end);
						axis.set(n.direction.x, n.direction.y, n.direction.z);
						Vector3.TransformNormalToRef(axis, m, axis);
						// The node's scale: the feet's pivots are measured in the model's own units.
						const scale = axis.length();
						if (scale < 1e-9) continue;
						axis.scaleInPlace(1 / scale);
						into.push({
							origin: { x: end.x, y: end.y, z: end.z },
							direction: { x: axis.x, y: axis.y, z: axis.z },
							length: plume.length * n.radius * scale,
							heat,
							burst: n.group === 'foot' ? burst : 0
						});
					}
				}
			};
			burners.push(burner);
			return burner;
		}
	};
}

function toColor(rgb: readonly [number, number, number]): Color3 {
	return new Color3(rgb[0], rgb[1], rgb[2]);
}
