// The mesa on the way into the Earth town (#2905), drawn from the very solids
// it is walked and shot against (core/earth/mesa): flat faces of rock in level
// bands, inked where two meet, its flat top against the sky. Down its tunnel
// the day goes with the metres, painted into the rock, so the bend is dark on
// any device. With it the yard's fence, and the rocks over the town's mouth,
// which fall when the run says.
//
// The yard and its mesa are drawn only for an eye that is there: from the town
// they would stand up out of the clear horizon (#3445).
//
// Render only reads. taste:silhouettes, taste:materials: every colour a guess,
// not yet seen by David.
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { boxFaces } from '../../core/collision/cuts';
import type { Box } from '../../core/collision/proxy';
import {
	atYard,
	boulders,
	boulderUp,
	FENCES,
	MESA_AT,
	MESA_TALL,
	mesaRocks,
	TUNNEL,
	tunnelWall,
	YARD,
	YARD_MIDDLE,
	type Side
} from '../../core/earth/mesa';
import type { MesaRun } from '../../core/earth/mesaStep';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow } from '../shadowPolicy';
import { rgb, scaleRGB, type RGB, type V3 } from './geometry';
import type { CityLook } from './looks';
import { geometry, material, type Geometry } from './supplyView';

export const MESA_LOOK = {
	/** Its bands from the ground up: how high each reaches (m), and its colour. */
	bands: [
		[3.2, rgb('#b98f6d')],
		[8.5, rgb('#a8785a')],
		[11, rgb('#c7a07c')],
		[18.5, rgb('#a17254')],
		[21, rgb('#cba883')],
		[MESA_TALL.body, rgb('#ab7b5c')],
		[31, rgb('#bd9573')],
		[Infinity, rgb('#a0725a')]
	] as readonly (readonly [number, RGB])[],
	top: rgb('#cfab86'),
	inside: rgb('#b08a6e'),
	floor: rgb('#b99a72'),
	/** What is left of the day in the bend, and how many metres in it has mostly gone. */
	dark: 0.5,
	fades: 16,
	/** The tunnel is painted in lengths of this (m). */
	each: 4,
	/** Weathered boards side by side (#4330), each about so wide (m) and up to so much over the fence's height, on posts and two rails. */
	fence: {
		post: rgb('#6d5a48'),
		boards: [rgb('#93795c'), rgb('#85694d'), rgb('#9c8365'), rgb('#7b6350')],
		wide: 0.4,
		ragged: 0.07,
		rails: [0.5, 1.75]
	}
} as const;

export interface MesaView {
	readonly meshes: readonly Mesh[];
	frame(mesa: MesaRun | undefined, clock: number, eye: Vec3): void;
	dispose(): void;
}

/** A share of a ring between two heights or two places along x. */
function between(ring: readonly V3[], axis: 0 | 1, from: number, to: number): V3[] {
	const half = (pts: readonly V3[], sign: 1 | -1, at: number): V3[] =>
		pts.flatMap((a, i) => {
			const b = pts[(i + 1) % pts.length]!;
			const [da, db] = [sign * (a[axis] - at), sign * (b[axis] - at)];
			const out: V3[] = da <= 0 ? [a] : [];
			if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
				const t = da / (da - db);
				const p: [number, number, number] = [
					a[0] + (b[0] - a[0]) * t,
					a[1] + (b[1] - a[1]) * t,
					a[2] + (b[2] - a[2]) * t
				];
				// Exactly on it: whoever draws the next share has the same corner.
				p[axis] = at;
				out.push(p);
			}
			return out;
		});
	const low = from === -Infinity ? [...ring] : half(ring, -1, from);
	return to === Infinity ? low : half(low, 1, to);
}

type Paint = ReturnType<typeof geometry>;

/** A flat convex face; an edge that lies along one of `seams` is no edge of the rock's, and takes no ink. */
function face(
	g: Paint,
	ring: readonly V3[],
	out: Vec3,
	color: RGB,
	seams: readonly (readonly [0 | 1, number])[]
) {
	if (ring.length < 3) return;
	const [a, b, c] = [ring[0]!, ring[1]!, ring[2]!];
	const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
	const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
	const faces =
		(u[1] * v[2] - u[2] * v[1]) * out.x +
		(u[2] * v[0] - u[0] * v[2]) * out.y +
		(u[0] * v[1] - u[1] * v[0]) * out.z;
	const pts = faces >= 0 ? ring : [...ring].reverse();
	const n = pts.length;
	const inked = (i: number) => {
		const [p, q] = [pts[i]!, pts[(i + 1) % n]!];
		return !seams.some(([k, at]) => Math.abs(p[k] - at) < 1e-3 && Math.abs(q[k] - at) < 1e-3);
	};
	for (let i = 1; i + 1 < n; i++)
		g.tri(pts[0]!, pts[i]!, pts[i + 1]!, color, [
			inked(i),
			i + 1 === n - 1 && inked(n - 1),
			i === 1 && inked(0)
		]);
}

const LEVELS = MESA_LOOK.bands.map(([to], k) => [k ? MESA_LOOK.bands[k - 1]![0] : -Infinity, to]);
const LEVEL_SEAMS = [...MESA_LOOK.bands.map(([to]) => to), TUNNEL.tall].map((y) => [1, y] as const);

/** How much of the day is left `x` along the tunnel (a mesa's own frame): the same in both, whichever end is shut. */
export function dayAt(x: number): number {
	const [a, , , b] = TUNNEL.line;
	const deep = Math.max(Math.min(x - a.x, b.x - x), 0);
	const { dark, fades } = MESA_LOOK;
	return dark + (1 - dark) * Math.exp(-((deep / fades) ** 1.4));
}

const ringOf = (b: Box, ring: readonly Vec3[]): V3[] =>
	ring.map((p) => [b.center.x + p.x, b.center.y + p.y, b.center.z + p.z]);

/** The mesa on `side`, as one mesh's geometry. */
export function mesaGeometry(side: Side): Geometry {
	const g = geometry();
	const o = MESA_AT[side];
	const [first, , , last] = TUNNEL.line;
	/** A face of the tunnel, in lengths, each as light as it is there. */
	const inside = (ring: readonly V3[], out: Vec3, color: RGB) => {
		const { each } = MESA_LOOK;
		const seams: (readonly [0, number])[] = [];
		for (let x = first.x; x <= last.x; x += each) seams.push([0, o.x + x]);
		for (const w of [tunnelWall(1), tunnelWall(-1)]) for (const p of w) seams.push([0, o.x + p.x]);
		for (let x = first.x; x < last.x; x += each)
			face(
				g,
				between(ring, 0, o.x + x, o.x + x + each),
				out,
				scaleRGB(color, dayAt(x + each / 2)),
				seams
			);
	};
	for (const { kind, box: b } of mesaRocks(side))
		for (const f of boxFaces(b)) {
			const { normal: n } = f;
			const ring = ringOf(b, f.ring);
			if (ring.every((p) => p[1] <= 0.01)) continue;
			if (kind === 'floor') {
				if (n.y < 0.5) continue;
				inside(ring, n, MESA_LOOK.floor);
				// The rock over it is the tunnel's roof, back to where the leaning face meets it.
				const roof = between(
					ring.map((p): V3 => [p[0], TUNNEL.tall, p[2]]),
					0,
					o.x + first.x + 1,
					o.x + last.x - 1.04
				);
				inside(roof, { x: 0, y: -1, z: 0 }, scaleRGB(MESA_LOOK.inside, 0.85));
				continue;
			}
			if (n.y < -0.5) continue;
			// Where two solids of the one rock meet: nothing to see.
			if (kind === 'body' && (n.y > 0.5 || Math.abs(n.x) > 0.9999)) continue;
			if (kind === 'body' && Math.abs(n.y) < 1e-6) {
				inside(ring, n, MESA_LOOK.inside);
				continue;
			}
			if (n.y > 0.5) {
				face(g, ring, n, MESA_LOOK.top, []);
				continue;
			}
			const joins = kind === 'body' ? tunnelJoins(o.x) : [];
			LEVELS.forEach(([from, to], k) =>
				face(g, between(ring, 1, from!, to!), n, MESA_LOOK.bands[k]![1], [...LEVEL_SEAMS, ...joins])
			);
		}
	return g;
}

/** Where the body's solids meet along x: no edge of the rock's. */
const tunnelJoins = (x: number) =>
	[...tunnelWall(1), ...tunnelWall(-1)].map((p) => [0, x + p.x] as const);

/** The yard's fence (#4330): boards with no gap between them, and behind them, on the yard's side, posts and rails. */
export function fenceGeometry(): Geometry {
	const g = geometry();
	const { post, boards, wide, ragged, rails } = MESA_LOOK.fence;
	for (const [a, b] of FENCES) {
		const [dx, dz] = [b.x - a.x, b.z - a.z];
		const long = Math.hypot(dx, dz);
		const along = Math.abs(dx) > Math.abs(dz);
		/** A box so far along the run and so far in from its boards, `half` long, `tall` and deep by half. */
		const put = (
			t: number,
			inward: number,
			y: number,
			[l, h, d]: readonly [number, number, number],
			color: RGB
		) => {
			const [x, z] = [a.x + dx * t, a.z + dz * t];
			if (along) g.box([x, y, z + Math.sign(YARD_MIDDLE.z - a.z) * inward], [l, h, d], color);
			else g.box([x + Math.sign(YARD_MIDDLE.x - a.x) * inward, y, z], [d, h, l], color);
		};
		const posts = Math.round(long / YARD.post);
		for (let i = 0; i <= posts; i++)
			put(i / posts, 0.13, YARD.fence / 2, [0.07, YARD.fence / 2, 0.06], post);
		for (const y of rails) put(0.5, 0.07, y, [long / 2, 0.05, 0.025], post);
		const n = Math.round(long / wide);
		for (let i = 0; i < n; i++) {
			// Uneven, the same every time; every other one a little proud, and lapping its neighbours.
			const r = Math.abs(Math.sin(i * 12.9898 + a.x + a.z) * 43758.5453) % 1;
			const top = YARD.fence + ragged * r;
			put(
				(i + 0.5) / n,
				i % 2 ? 0.012 : -0.012,
				top / 2,
				[long / n / 2 + 0.01, top / 2, 0.02],
				boards[Math.floor(r * 97) % boards.length]!
			);
		}
	}
	return g;
}

export function createMesaView(
	scene: Scene,
	mesa: { readonly yard: boolean } | undefined,
	look: CityLook
): MesaView | null {
	if (!mesa) return null;
	const mat = material(scene, look, 'Mesa', undefined, true);
	const mesh = (name: string, g: Geometry) => {
		const m = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = g.positions;
		data.normals = g.normals;
		data.colors = g.colors;
		data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
		data.applyToMesh(m, false);
		m.setVerticesData('bary', g.bary, false, 3);
		m.material = mat;
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		return m;
	};
	const town = mesh('Mesa', mesaGeometry('town'));
	const yard = mesa.yard
		? [mesh('Yard mesa', mesaGeometry('yard')), mesh('Yard fence', fenceGeometry())]
		: [];
	const falls = boulders();
	const { bands } = MESA_LOOK;
	const rocks = falls.map(({ box: b }, k) => {
		const g = geometry();
		for (const f of boxFaces(b)) face(g, ringOf(b, f.ring), f.normal, bands[(k * 3) % 5]![1], []);
		return mesh(`Mesa rock ${k}`, g);
	});
	const meshes = [town, ...yard, ...rocks];
	castShadow(scene, meshes);
	const eyeAt = new Vector3();
	return {
		meshes,
		frame(run, clock, eye) {
			eyeAt.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', eyeAt);
			const there = atYard(eye.x, eye.z);
			for (const m of yard) if (m.isEnabled() !== there) m.setEnabled(there);
			// A run that keeps no way in finds it as its solids lie: shut.
			const shutAt = run ? run.shutAt : -Infinity;
			const since = shutAt === null ? 0 : clock - shutAt;
			falls.forEach((b, k) => (rocks[k]!.position.y = boulderUp(b, since)));
		},
		dispose() {
			for (const m of meshes) m.dispose();
			mat.dispose();
		}
	};
}
