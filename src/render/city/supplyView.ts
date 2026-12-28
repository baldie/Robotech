// The run's supplies on screen (#443): UN Spacy hardware dropped at the
// roadside. The guided salvo's crate and the dumbfire's are David's
// models (#539, CC-BY-4.0, CREDITS.md), baked as the `missiles` and
// `dumbfire` kits, each at the size of the stand-in it replaced, and drawn in
// the city's inked cel shader (kitView.ts). (The shield pack's code-made grey
// case went in #1517, David: "remove the shield item and model altogether".)
//
// The code models stay as stand-ins: every kind is drawn as one until its kit
// is in (or if it never comes), each told by its shape and one stencil colour:
// missiles a long crate with yellow
// bands, the dumbfire one big round in an open cradle.
//
// Flat faces in the city's light bands, ink on the outline edges only (never
// a quad's diagonal), haze with distance. Thin instances: one draw call a
// kind, rewritten only when the run's list changes (laid out, or one picked up).
import { Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import type { Vec3 } from '../../core/math';
import { SUPPLY_KINDS, type Supply, type SupplyKind } from '../../core/meters/supplies';
import { WORLD_GROUP } from '../groups';
import { rgb, type RGB } from './geometry';
import { STORM_MELT } from '../sky/stormEdge';
import type { CityLook } from './looks';
import { InstanceSet, instanceMatrix, loadKit } from './kitView';
import { rigOf } from './shadowRig';
import {
	SHADOW_DECL,
	SHADOW_SAMPLERS,
	SHADOW_UNIFORMS,
	shade,
	type ShadeMode
} from './shadowShader';
import type { Placement } from '../../core/city/dressing';
import type { ItemRef, KitId } from '../../core/city/kits';

/** The look, in one place (taste: materials, a guess not yet seen by David). Metres. */
export const SUPPLY_LOOK = {
	olive: rgb('#626b3f'),
	oliveDark: rgb('#474d2e'),
	grey: rgb('#9a9f9b'),
	greyDark: rgb('#6e7370'),
	/** The stencils: the dumbfire's red, ordnance yellow, UN blue, and white. */
	red: rgb('#b8452f'),
	yellow: rgb('#e2b42d'),
	blue: rgb('#3f6fae'),
	white: rgb('#eeeee6'),
	/** Ink, a dark olive rather than black. */
	ink: [0.13, 0.14, 0.11]
} as const;

/** The kinds drawn from David's models (#539): each kind's kit, one item named as the kit. */
export const SUPPLY_KITS: Readonly<Partial<Record<SupplyKind, KitId>>> = {
	missiles: 'missiles',
	dumbfire: 'dumbfire'
};

/** Metres within which a supply's model is drawn: they are spotted from the air. */
export const SUPPLY_REACH = 500;

const itemOf = (kind: SupplyKind): ItemRef | null => {
	const kit = SUPPLY_KITS[kind];
	return kit ? `${kit}/${kit}` : null;
};

/** The most of one kind the view holds. */
const SLOTS = 24;

type P = readonly [number, number, number];

export interface Geometry {
	positions: number[];
	normals: number[];
	colors: number[];
	bary: number[];
}

/** Flat-faced, ink-edged geometry (the spare's bay doors draw with it too, #451). */
export function geometry(): Geometry & {
	tri(a: P, b: P, c: P, color: RGB, ink?: readonly [boolean, boolean, boolean]): void;
	quad(a: P, b: P, c: P, d: P, color: RGB): void;
	box(c: P, h: P, color: RGB): void;
	tank(cx: number, cy: number, half: number, r: number, color: RGB, caps: boolean): void;
} {
	const g: Geometry = { positions: [], normals: [], colors: [], bary: [] };
	// `ink[k]`: the edge opposite vertex k is an outline. An edge that is not
	// has that component lifted by one, so it never reads as near an edge.
	const tri = (
		a: P,
		b: P,
		c: P,
		color: RGB,
		ink: readonly [boolean, boolean, boolean] = [true, true, true]
	) => {
		const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
		let nx = u[1]! * v[2]! - u[2]! * v[1]!,
			ny = u[2]! * v[0]! - u[0]! * v[2]!,
			nz = u[0]! * v[1]! - u[1]! * v[0]!;
		const l = Math.hypot(nx, ny, nz) || 1;
		nx /= l;
		ny /= l;
		nz /= l;
		[a, b, c].forEach((p, i) => {
			g.positions.push(p[0], p[1], p[2]);
			g.normals.push(nx, ny, nz);
			g.colors.push(color[0], color[1], color[2], 1);
			for (let k = 0; k < 3; k++) g.bary.push((i === k ? 1 : 0) + (ink[k] ? 0 : 1));
		});
	};
	// a b c d counter-clockwise seen from outside; the diagonal a-c is never inked.
	const quad = (a: P, b: P, c: P, d: P, color: RGB) => {
		tri(a, b, c, color, [true, false, true]);
		tri(a, c, d, color, [true, true, false]);
	};
	const box = (c: P, h: P, color: RGB) => {
		const [x, y, z] = c;
		const [hx, hy, hz] = h;
		const p = (sx: number, sy: number, sz: number): P => [x + sx * hx, y + sy * hy, z + sz * hz];
		quad(p(-1, 1, -1), p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), color); // top
		quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), color); // bottom
		quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), color); // +z
		quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), color); // -z
		quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), color); // +x
		quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), color); // -x
	};
	/** A cylinder along x, centred (cx, cy, 0): 10 sides, flat. */
	const tank = (cx: number, cy: number, half: number, r: number, color: RGB, caps: boolean) => {
		const n = 10;
		const ring = (i: number, x: number): P => {
			const a = (i / n) * Math.PI * 2;
			return [x, cy + Math.sin(a) * r, Math.cos(a) * r];
		};
		for (let i = 0; i < n; i++) {
			quad(
				ring(i, cx - half),
				ring(i + 1, cx - half),
				ring(i + 1, cx + half),
				ring(i, cx + half),
				color
			);
			if (!caps) continue;
			// Fans: only the rim is an outline.
			tri([cx + half, cy, 0], ring(i, cx + half), ring(i + 1, cx + half), color, [
				true,
				false,
				false
			]);
			tri([cx - half, cy, 0], ring(i + 1, cx - half), ring(i, cx - half), color, [
				true,
				false,
				false
			]);
		}
	};
	return Object.assign(g, { tri, quad, box, tank });
}

/** One kind's code model (the stand-in), its local origin on the ground, long along x. */
function model(kind: SupplyKind): Geometry {
	const g = geometry();
	const L = SUPPLY_LOOK;
	if (kind === 'missiles') {
		const band = L.yellow;
		// A crate 2.8 m long, on runners, banded yellow at both ends.
		g.box([0, 0.75, 0], [1.4, 0.6, 0.58], L.olive);
		for (const x of [-1.0, 1.0]) g.box([x, 0.75, 0], [0.1, 0.62, 0.6], band);
		for (const z of [-0.4, 0.4]) g.box([0, 0.08, z], [1.35, 0.08, 0.1], L.oliveDark);
	} else if (kind === 'dumbfire') {
		// One round, 3.6 m long, lying in a two-saddle cradle: olive tube, a red
		// band behind its nose cap, yellow bands fore and aft (ordnance).
		const cy = 0.78;
		const r = 0.42;
		g.tank(0, cy, 1.8, r, L.olive, true);
		g.tank(1.45, cy, 0.14, r + 0.03, L.red, false);
		for (const x of [-1.25, 0.95]) g.tank(x, cy, 0.08, r + 0.03, L.yellow, false);
		// The nose cap and the nozzle, darker.
		g.tank(1.92, cy, 0.12, r * 0.7, L.oliveDark, true);
		g.tank(-1.9, cy, 0.1, r * 0.8, L.greyDark, true);
		for (const x of [-0.9, 0.9]) {
			g.box([x, 0.2, 0], [0.12, 0.2, 0.55], L.oliveDark);
			g.box([x, 0.42, 0.42], [0.12, 0.08, 0.1], L.oliveDark);
			g.box([x, 0.42, -0.42], [0.12, 0.08, 0.1], L.oliveDark);
		}
	}
	return g;
}

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
attribute vec3 bary;
#include<instancesDeclaration>
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vColor;
varying vec3 vBary;
void main() {
#include<instancesVertex>
	vec4 w = finalWorld * vec4(position, 1.0);
	vPos = w.xyz;
	vNormal = mat3(finalWorld) * normal;
	vColor = color.rgb;
	vBary = bary;
	gl_Position = viewProjection * w;
}`;

const fragment = (mode: ShadeMode): string => /* glsl */ `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vColor;
varying vec3 vBary;
uniform vec3 eye;
uniform vec3 key;
uniform vec3 haze;
uniform vec3 hazeRange;
uniform vec3 ink;
uniform vec3 inkColor;
uniform vec3 bands;
#ifdef DETAIL
// A texture laid on plan (#1647, render/city/hangarFloorTexture): its corner,
// its axes (u then v) and size in metres. The vertex colour tints it.
uniform sampler2D detail;
uniform vec2 detailOrigin;
uniform vec4 detailAxes;
uniform vec2 detailSize;
#endif
${mode === 'full' ? SHADOW_DECL : ''}
#ifdef STORMEDGE
uniform vec4 stormRise;
${STORM_MELT}
#endif
void main() {
	vec3 n = normalize(vNormal);
	float d = dot(n, key) * 0.5 + 0.5;
	float k = clamp(floor(d * bands.x + 0.15) / bands.x, 0.0, 1.0);
	vec3 albedo = vColor;
#ifdef DETAIL
	vec2 q = vPos.xz - detailOrigin;
	vec2 uv = vec2(dot(q, detailAxes.xy), dot(q, detailAxes.zw)) / detailSize;
	albedo *= texture2D(detail, uv).rgb;
#endif
	float lit = mix(bands.y, bands.z, k);
	vec3 color = albedo * 1.08;
${mode === 'full' ? shade('false') : ''}
	color *= lit;
	vec3 e = vBary / max(fwidth(vBary), vec3(1e-5));
	float edge = 1.0 - smoothstep(ink.y * 0.5, ink.y, min(min(e.x, e.y), e.z));
	float far = length(vPos - eye);
	edge *= ink.x * (1.0 - smoothstep(ink.z * 0.4, ink.z, far));
	color = mix(color, inkColor, edge);
	float h = smoothstep(hazeRange.x, hazeRange.y, far) * hazeRange.z;
	color = mix(color, haze, h);
#ifdef STORMEDGE
	color = stormMelt(color, haze, vPos, eye, stormRise);
#endif
	gl_FragColor = vec4(color, 1.0);
}`;

/** The supplies' cel material: the city's light bands, ink on outline edges, haze. */
export function material(
	scene: Scene,
	look: CityLook,
	name = 'Supplies',
	/** A texture laid on plan over every face (#1647): its corner, axes and size in metres. */
	detail?: {
		readonly texture: BaseTexture;
		readonly origin: readonly [number, number];
		readonly s: readonly [number, number];
		readonly w: readonly [number, number];
		readonly size: readonly [number, number];
	},
	/** Whether to receive the city's cast shadows (#2157). */
	shaded = false
): ShaderMaterial {
	const rig = shaded ? rigOf(scene) : null;
	const mode = rig?.mode ?? 'off';
	const m = new ShaderMaterial(
		name,
		scene,
		{ vertexSource: VERTEX, fragmentSource: fragment(mode) },
		{
			attributes: ['position', 'normal', 'color', 'bary'],
			defines: [...(detail ? ['#define DETAIL'] : []), ...(look.edge ? ['#define STORMEDGE'] : [])],
			samplers: [...(detail ? ['detail'] : []), ...(mode === 'full' ? SHADOW_SAMPLERS : [])],
			uniforms: [
				'detailOrigin',
				'detailAxes',
				'detailSize',
				'world',
				'viewProjection',
				'eye',
				'key',
				'haze',
				'hazeRange',
				...(look.edge ? ['stormRise'] : []),
				'ink',
				'inkColor',
				'bands',
				...(mode === 'full' ? SHADOW_UNIFORMS : [])
			]
		}
	);
	m.setVector3('key', new Vector3(...look.key).normalize());
	m.setVector3('haze', new Vector3(...look.haze));
	m.setVector3('hazeRange', new Vector3(...look.hazeRange));
	m.setVector3('ink', new Vector3(look.ink, look.inkWidth, look.inkFade));
	m.setVector3('inkColor', new Vector3(...SUPPLY_LOOK.ink));
	m.setVector3('bands', new Vector3(...look.bands));
	if (detail) {
		m.setTexture('detail', detail.texture);
		m.setVector2('detailOrigin', new Vector2(...detail.origin));
		m.setVector4('detailAxes', new Vector4(detail.s[0], detail.s[1], detail.w[0], detail.w[1]));
		m.setVector2('detailSize', new Vector2(...detail.size));
	}
	if (mode === 'full') rig!.receive(m, 'prop');
	m.backFaceCulling = false;
	return m;
}

export interface SupplyView {
	/** This frame: the supplies still lying about (null: none to draw), and the eye. */
	frame(supplies: readonly Supply[] | null, eye: Vec3): void;
	/** Draw calls and triangles this frame, for the budget. */
	stats(): { drawCalls: number; triangles: number };
	dispose(): void;
}

/**
 * The same supplies in the same places (#2431): a view copied over a pipe is a
 * new list every snapshot, and laying them out again each time is work for
 * nothing. The ids alone start over with each run.
 */
const sameSupply = (a: Supply, b: Supply) =>
	a.id === b.id && a.kind === b.kind && a.x === b.x && a.y === b.y && a.z === b.z;
const sameSupplies = (a: readonly Supply[] | null, b: readonly Supply[] | null) =>
	a === b || (!!a && !!b && a.length === b.length && a.every((s, i) => sameSupply(s, b[i]!)));

export function createSupplyView(
	scene: Scene,
	look: CityLook,
	/** Load the supplies' kits (false in the engine-free tests: the stand-ins stay). */
	kits = true
): SupplyView {
	const mat = material(scene, look);
	const codeModels = SUPPLY_KINDS.map((kind) => {
		const g = model(kind);
		const mesh = new Mesh(`Supplies: ${kind}`, scene);
		const data = new VertexData();
		data.positions = g.positions;
		data.normals = g.normals;
		data.colors = g.colors;
		data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
		data.applyToMesh(mesh, false);
		mesh.setVerticesData('bary', g.bary, false, 3);
		mesh.material = mat;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.alwaysSelectAsActiveMesh = true;
		const buffer = new Float32Array(SLOTS * 16);
		mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
		mesh.thinInstanceCount = 0;
		mesh.setEnabled(false);
		return { kind, mesh, buffer, triangles: g.positions.length / 9 };
	});
	let shown: readonly Supply[] | null = null;
	// David's models (#539), once their kits are in: the kinds they draw.
	let set: InstanceSet | null = null;
	let modelled = new Set<SupplyKind>();
	let disposed = false;
	const at = new Vector3();
	const placements = (supplies: readonly Supply[] | null): Placement[] =>
		(supplies ?? []).flatMap((s) => {
			const item = modelled.has(s.kind) ? itemOf(s.kind) : null;
			return item ? [{ item, x: s.x, y: s.y, z: s.z, yaw: s.yaw, scale: 1, prop: -1 }] : [];
		});
	const lay = (supplies: readonly Supply[] | null) => {
		for (const k of codeModels) {
			let n = 0;
			if (!modelled.has(k.kind))
				for (const s of supplies ?? [])
					if (s.kind === k.kind && n < SLOTS)
						instanceMatrix(k.buffer, n++, s.x, s.y, s.z, s.yaw, 1);
			k.mesh.thinInstanceCount = n;
			k.mesh.setEnabled(n > 0);
			k.mesh.thinInstanceBufferUpdated('matrix');
		}
		set?.replace(placements(supplies));
	};
	if (kits) {
		const kinds = SUPPLY_KINDS.filter((k) => SUPPLY_KITS[k]);
		void Promise.all(kinds.map((k) => loadKit(scene, SUPPLY_KITS[k]!)))
			.then((loaded) => {
				if (disposed) return;
				const items = new Map(loaded.flatMap((m) => [...m]));
				const ready = kinds.filter((k) => items.has(itemOf(k)!));
				// One placement of each, so the set holds every item; the run's list replaces them.
				set = new InstanceSet(
					scene,
					items,
					ready.map((k) => ({ item: itemOf(k)!, x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 })),
					{ name: 'Supplies', look, parent: null, reach: () => SUPPLY_REACH }
				);
				modelled = new Set(ready);
				lay(shown);
			})
			.catch((e: unknown) => console.warn('Supplies: their models did not load', e));
	}
	return {
		frame(supplies, eye) {
			const changed = !sameSupplies(supplies, shown);
			if (changed) {
				shown = supplies;
				lay(supplies);
			}
			// A list that goes empty or null still uploads once: `replace` only swaps the
			// lists, so the kit's instance counts and meshes clear in `updateFixed` (#2525).
			if (supplies?.length || changed) {
				at.set(eye.x, eye.y, eye.z);
				mat.setVector3('eye', at);
				if (set) {
					set.setEye(at);
					set.updateFixed(at);
				}
			}
		},
		stats() {
			let drawCalls = 0,
				triangles = 0;
			for (const k of codeModels)
				if (k.mesh.isEnabled()) {
					drawCalls++;
					triangles += k.triangles * k.mesh.thinInstanceCount;
				}
			const kit = set && shown?.length ? set.stats() : null;
			return {
				drawCalls: drawCalls + (kit?.drawCalls ?? 0),
				triangles: triangles + (kit?.triangles ?? 0)
			};
		},
		dispose() {
			disposed = true;
			for (const k of codeModels) k.mesh.dispose();
			set?.dispose();
			mat.dispose();
		}
	};
}
