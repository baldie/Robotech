// The Invid hive (#4365, Experimental `?alphahives=on`), drawn from the very solids it is
// walked and shot against (core/earth/hive): a dome of swollen plates with light in the
// seams between them, roots that hold it down, two mouths to go in by, the burnt rim of
// its crater, and its Flowers of Life. Its one chamber (#4366) is ./hiveChamber's (#4367).
//
// Render only reads. Its light climbs as a lull runs out and is at its brightest as the
// wave leaves by the crown; alarmed, it beats, and the flowers shut: they hide nobody now.
//
// The flowers are a few shapes drawn many times over, in one draw call each, and not at all
// from far off. taste:silhouettes, taste:colour-lighting: every colour is a guess, not yet
// seen by David. That hives glow blue at night is the show's (Canon.md).
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Matrix, Quaternion, Vector2, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import type { CityLayout } from '../../core/city/layout';
import { boxFaces } from '../../core/collision/cuts';
import type { Box } from '../../core/collision/proxy';
import { flowerSize } from '../../core/earth/flowerSize';
import { fromHive, HIVE, wallAt, type Hive, type HiveRun } from '../../core/earth/hive';
import { PODS } from '../../core/earth/hivePods';
import { INVID_WAVES } from '../../core/earth/invidWaves';
import type { Vec3 } from '../../core/math';
import type { Waves } from '../../core/waves/waves';
import { coplanar } from '../coplanar';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { warmShader } from '../warmShader';
import { FLOWER_LIGHT } from './flowerView';
import { bloomShape, patchShape, type BloomState } from './flowerShape';
import { rgb, scaleRGB, type RGB, type V3 } from './geometry';
import { chamberMaterial, chamberShape, SILL, sillOf, type Lit } from './hiveChamber';
import { createHivePodsView } from './hivePods';
import { clipped, LIP_IN, stepsOf, waysOf } from './hiveWays';
import { facesOver } from './land';
import type { CityLook } from './looks';
import { geometry, material, type Geometry } from './supplyView';

export const HIVE_LOOK = {
	/** Its plates, foot to crown, and what is under them at a seam's edge. */
	shell: [rgb('#33264a'), rgb('#43305f'), rgb('#553d74'), rgb('#684c86'), rgb('#7d6097')],
	under: rgb('#1d1528'),
	root: rgb('#35293f'),
	/** The lips round its mouths, and how proud of the dome the big one's and the low one's are (m). */
	lip: rgb('#5d4463'),
	lips: [1.1, 0.4],
	/** The sides of its ways in (#4367), ring about: hot skin, and the ribs that hold it. */
	throat: [rgb('#c43a62'), rgb('#7a58ac')],
	rings: 5,
	/** The rim's burnt earth, and the floor's. */
	rim: rgb('#665044'),
	floor: rgb('#453838'),
	/** How much of a plate its seam takes, and how far the plate swells out from it (m). */
	seam: 0.055,
	swells: 0.6,
	/** What is left of that light at a plate's edge. */
	fades: [0.12, 0.3, 0.5],
	/** The light in its seams: by day, and at its brightest. */
	glow: [0.5, 0.84, 1] as const,
	/** How bright: calm, as a wave is about to leave, and at each beat of the alarm. */
	calm: 0.75,
	waking: 1.5,
	alarm: 1.35,
	beatHz: 1.1,
	/** How often its chamber breathes. */
	breathHz: 0.16,
	/** It climbs over the last of the lull (ms), and is back down this long after a wave set out. */
	wakesMs: 15_000,
	leavesMs: 9000,
	/** How much of the town's haze it takes, as a share. */
	hazed: 0.5,
	/** Its flowers are this many shapes. To each: how many stalks and flowers, and how far off it is still drawn (m); then a weak device's. */
	shapes: 3,
	flowers: { stalks: 3, blooms: 22, reach: 260 },
	flowersLow: { stalks: 2, blooms: 11, reach: 170 }
} as const;

type Paint = ReturnType<typeof geometry>;
const mid = (ring: readonly V3[]): V3 => {
	const n = ring.length;
	return [0, 1, 2].map((i) => ring.reduce((sum, p) => sum + p[i]!, 0) / n) as unknown as V3;
};
const toward = (a: V3, b: V3, k: number): V3 => [
	a[0] + (b[0] - a[0]) * k,
	a[1] + (b[1] - a[1]) * k,
	a[2] + (b[2] - a[2]) * k
];
/** `ring` in the order that faces `out`. */
function facing(ring: readonly V3[], out: Vec3): readonly V3[] {
	const [a, b, c] = [ring[0]!, ring[1]!, ring[2]!];
	const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
	const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
	const way =
		(u[1] * v[2] - u[2] * v[1]) * out.x +
		(u[2] * v[0] - u[0] * v[2]) * out.y +
		(u[0] * v[1] - u[1] * v[0]) * out.z;
	return way >= 0 ? ring : [...ring].reverse();
}
/** `b`'s faces over the ground, each with the way it faces. */
const faces = (b: Box) =>
	boxFaces(b)
		.filter((f) => f.normal.y > -0.5)
		.map((f) => ({
			out: f.normal,
			ring: facing(
				f.ring.map((p): V3 => [b.center.x + p.x, b.center.y + p.y, b.center.z + p.z]),
				f.normal
			)
		}))
		.filter(({ ring }) => ring.some((p) => p[1] > 0.01));

type Plate = { readonly out: Vec3; readonly ring: readonly V3[] };
/** `ring`'s part where `at` is no more than 0. */
const cut = (ring: readonly V3[], at: (p: V3) => number): V3[] => clipped(ring, at, toward);
/** `plates`, less what is in the hive's ways in: one cut by a way is in pieces round it. */
function opened(plates: readonly Plate[], hive: Hive): Plate[] {
	const ways = waysOf(hive);
	const real = (ring: readonly V3[]) => {
		const c = ring.length > 2 ? mid(ring) : null;
		return !!c && ring.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > 0.4);
	};
	// Nothing of them under the ground.
	const standing = plates
		.map(({ out, ring }) => ({ out, ring: cut(ring, (p) => -p[1]) }))
		.filter(({ ring }) => real(ring));
	return standing.flatMap((plate) => {
		const way = ways.find(
			({ sides, before }) =>
				before(mid(plate.ring)) &&
				real(sides.reduce<readonly V3[]>((r, side) => cut(r, side), plate.ring))
		);
		if (!way) return [plate];
		return way.sides.flatMap((side, k) => {
			const past = cut(plate.ring, (p) => -side(p));
			const ring = way.sides.slice(0, k).reduce<readonly V3[]>((r, o) => cut(r, o), past);
			return real(ring) ? [{ out: plate.out, ring }] : [];
		});
	});
}

/** The dome: each plate swollen off the seam round it, and the seams themselves apart, for their light. */
export function domeShape(hive: Hive): { shell: Geometry; seams: Geometry } {
	const shell = geometry();
	const seams = geometry();
	const L = HIVE_LOOK;
	const rnd = seeded(Math.floor(Math.abs(hive.x * 131 + hive.z * 17)) + 4365);
	for (const { out, ring } of opened(faces(hive.dome), hive)) {
		const c = mid(ring);
		const crown = out.y > 0.995;
		const tone = scaleRGB(
			L.shell[Math.min(L.shell.length - 1, Math.floor((c[1] / HIVE.dome.tall) * L.shell.length))]!,
			0.9 + 0.2 * rnd()
		);
		// Seams are uneven: some wide and bright, most a thread.
		const wide = L.seam * (0.6 + 0.9 * rnd());
		const inner = ring.map((p) => toward(p, c, crown ? 0.25 : wide));
		const swell = L.swells * (0.6 + 0.4 * rnd());
		const top: V3 = [c[0] + out.x * swell, c[1] + out.y * swell, c[2] + out.z * swell];
		const off = (v: V3, by: number): V3 => [
			v[0] + out.x * by,
			v[1] + out.y * by,
			v[2] + out.z * by
		];
		const far = Math.max(...ring.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2])));
		/** The corners drawn since `start` are lit as round, and take no ink. */
		const round = (start: number) => {
			for (let i = start; i < shell.positions.length; i += 3) {
				const d = [0, 1, 2].map(
					(k) => [out.x, out.y, out.z][k]! + (1.1 * (shell.positions[i + k]! - c[k]!)) / far
				);
				const l = Math.hypot(...d);
				d.forEach((v, k) => (shell.normals[i + k] = v / l));
				for (let k = 0; k < 3; k++) shell.bary[i + k] = 2;
			}
		};
		const n = ring.length;
		for (let i = 0; i < n; i++) {
			const [p, q] = [ring[i]!, ring[(i + 1) % n]!];
			const [s, t] = [inner[i]!, inner[(i + 1) % n]!];
			// The crown itself is open: light, with a dark edge.
			if (crown) {
				shell.quad(p, q, t, s, L.under);
				seams.tri(s, t, c, [1, 1, 1]);
				continue;
			}
			// Brightest down its middle, where the next plate's half of it begins.
			const from = seams.colors.length;
			seams.quad(p, q, t, s, [1, 1, 1]);
			// quad's corners: p q t, p t s.
			for (const k of [2, 4, 5])
				for (let j = 0; j < 3; j++) seams.colors[from + k * 4 + j] = L.fades[j]!;
			// The plate stands off its seam on a dark edge, then rounds over like a blister.
			const edge = (v: V3): V3 => off(toward(v, c, 0.05), 0.3 * swell);
			const over = (v: V3): V3 => off(toward(v, c, 0.45), 0.85 * swell);
			const [s1, t1, s2, t2] = [edge(s), edge(t), over(s), over(t)];
			shell.quad(s, t, t1, s1, L.under);
			const start = shell.positions.length;
			shell.quad(s1, t1, t2, s2, tone);
			shell.tri(top, s2, t2, tone);
			round(start);
		}
	}
	return { shell, seams };
}

/** A mouth, as core has it: a thick lip round it, and its sides in through the wall. */
function mouth(
	shell: Paint,
	hive: Hive,
	{ gap, outline }: (typeof HIVE.doors)[number],
	lip: number
) {
	const L = HIVE_LOOK;
	const a = hive.gaps[gap]!;
	const [s, c] = [Math.sin(a), Math.cos(a)];
	/** A spot `u` across and `y` up, `by` out from the dome's face there, or in from the chamber's. */
	const at = (box: Box, [u, y]: readonly [number, number], by: number): V3 => {
		const r = wallAt(box, hive, a, u, Math.max(0, y)) + by;
		return [hive.x + s * r + c * u, y, hive.z + c * r - s * u];
	};
	const half = outline.at(-1)![0];
	const tall = Math.max(...outline.map(([, y]) => y));
	const wide = ([u, y]: readonly [number, number]) =>
		[u * (1 + lip / half), y * (1 + lip / tall)] as const;
	const proud = L.swells + 0.15;
	outline.slice(1).forEach((q, i) => {
		const p = outline[i]!;
		const [pw, qw] = [wide(p), wide(q)];
		// Into the opening, from each side of it.
		const [du, dy] = [-(p[0] + q[0]) / 2, tall / 2 - (p[1] + q[1]) / 2];
		const into = { x: c * du, y: dy, z: -s * du };
		const way = { x: s, y: 0, z: c };
		const ridge = [at(hive.dome, p, proud + lip), at(hive.dome, q, proud + lip)] as const;
		const quad = (ring: readonly V3[], out: Vec3, tone: RGB) => {
			const [b, d, e, f] = facing(ring, out);
			shell.quad(b!, d!, e!, f!, tone);
		};
		// Its sides, from where the chamber's own lip ends to this one's edge, ringed like a throat.
		// No ink: from step to step it would break up the rings.
		const steps = stepsOf([p, q]);
		steps.slice(1).forEach((to, j) => {
			const from = steps[j]!;
			const ends = [
				[at(hive.chamber, from, LIP_IN), toward(ridge[0], ridge[1], j / (steps.length - 1))],
				[at(hive.chamber, to, LIP_IN), toward(ridge[0], ridge[1], (j + 1) / (steps.length - 1))]
			] as const;
			for (let k = 0; k < L.rings; k++) {
				const side = (n: number, e: 0 | 1) => toward(ends[e][0], ends[e][1], n / L.rings);
				const ring = facing([side(k, 0), side(k, 1), side(k + 1, 1), side(k + 1, 0)], into);
				const [b, d, e, f] = ring as [V3, V3, V3, V3];
				const tone = L.throat[(k + 1) % 2]!;
				shell.tri(b, d, e, tone, [false, false, false]);
				shell.tri(b, e, f, tone, [false, false, false]);
			}
		});
		// The lip, rolled back on to the dome.
		quad(
			[ridge[0], ridge[1], at(hive.dome, qw, -0.5), at(hive.dome, pw, -0.5)],
			way,
			scaleRGB(L.lip, 1.1)
		);
	});
}

/** How far into the wall a root is drawn from its outside (m from the chamber): past any pod's niche (#4502), and short of the dome's own face. */
const ROOTED = PODS.deep + 0.1;
/** A root's face `plate`, less what of it is deep in the dome's wall, where a pod's niche would show it. */
function outOfWall(plate: Plate, hive: Hive, root: Box): Plate[] {
	const { center: c, cuts = [] } = hive.chamber;
	const [dx, dz] = [root.center.x - hive.x, root.center.z - hive.z];
	const far = Math.hypot(dx, dz);
	/** How far out of each plate of the chamber that faces its way (m). */
	const planes = cuts
		.filter(({ normal: n }) => (n.x * dx + n.z * dz) / far > 0.5)
		.map(
			({ normal: n, offset }) =>
				(p: V3) =>
					n.x * (p[0] - c.x) + n.y * (p[1] - c.y) + n.z * (p[2] - c.z) - offset - ROOTED
		);
	return planes.flatMap((out, k) => {
		const past = cut(plate.ring, (p) => -out(p));
		const ring = planes.slice(0, k).reduce<readonly V3[]>((r, o) => cut(r, o), past);
		return ring.length > 2 ? [{ out: plate.out, ring }] : [];
	});
}

/** Its roots, its mouths and the rim of the crater, in flat faces. */
function groundShape(shell: Paint, hive: Hive): void {
	const L = HIVE_LOOK;
	hive.roots.forEach((box, k) => {
		const tone = scaleRGB(L.root, 0.88 + 0.06 * (k % 5));
		for (const { ring } of faces(box).flatMap((f) => outOfWall(f, hive, box)))
			for (let i = 1; i + 1 < ring.length; i++)
				shell.tri(ring[0]!, ring[i]!, ring[i + 1]!, tone, [true, i + 2 === ring.length, i === 1]);
	});
	HIVE.doors.forEach((door, k) => mouth(shell, hive, door, L.lips[k]!));
}

/** The rim: its very solids, each length its own shade. */
export function rimShape(layout: Pick<CityLayout, 'land'>): Geometry {
	const g = geometry();
	for (const m of layout.land ?? []) {
		if (m.kind !== 'crater') continue;
		const { center: c } = m.box;
		for (const ring of facesOver(m.box)) {
			const at = mid(ring);
			const face = facing(ring, { x: at[0] - c.x, y: at[1] - c.y, z: at[2] - c.z });
			// Darkest at the crest, where it burnt.
			const tone = (p: V3) =>
				scaleRGB(HIVE_LOOK.rim, (0.94 + 0.1 * m.seed) * (1 - (0.4 * p[1]) / HIVE.rim.tall));
			for (let i = 1; i + 1 < face.length; i++) {
				const start = g.colors.length;
				g.tri(face[0]!, face[i]!, face[i + 1]!, HIVE_LOOK.rim, [false, false, false]);
				[face[0]!, face[i]!, face[i + 1]!].forEach((p, k) =>
					tone(p).forEach((v, j) => (g.colors[start + k * 4 + j] = v))
				);
			}
		}
	}
	return g;
}

/** The floor: burnt earth from the dome out to under the rim, running out in tongues by each way in. */
function floorShape(hive: Hive): Geometry {
	const g = geometry();
	const rnd = seeded(Math.floor(Math.abs(hive.x * 7 + hive.z * 311)) + 4365);
	const n = SILL;
	const shore = sillOf(hive);
	const reach = Array.from({ length: n }, () => HIVE.rim.inner + 5 + 3 * rnd());
	const far = Array.from({ length: n }, (_, k) => {
		const a = (k / n) * 2 * Math.PI;
		const by = Math.min(
			...hive.gaps.map((w) => Math.abs(Math.atan2(Math.sin(a - w), Math.cos(a - w))))
		);
		return by < 0.13 ? HIVE.reach - 4 + 12 * rnd() : reach[k]!;
	});
	const Y = 0.02;
	const at = (k: number, r: number): V3 => {
		const a = ((k % n) / n) * 2 * Math.PI;
		return [hive.x + Math.sin(a) * r, Y, hive.z + Math.cos(a) * r];
	};
	const foot = (k: number): V3 => {
		const [x, z] = shore[k % n]!;
		return [hive.x + x, Y, hive.z + z];
	};
	const up = { x: 0, y: 1, z: 0 };
	for (let k = 0; k < n; k++) {
		const ring = facing([foot(k), foot(k + 1), at(k + 1, far[(k + 1) % n]!), at(k, far[k]!)], up);
		const tone = scaleRGB(HIVE_LOOK.floor, 0.92 + 0.16 * rnd());
		g.tri(ring[0]!, ring[1]!, ring[2]!, tone, [false, false, false]);
		g.tri(ring[0]!, ring[2]!, ring[3]!, tone, [false, false, false]);
	}
	return g;
}

const OPEN: BloomState = { open: 1, dull: 0, flare: 0 };
/** Alarmed: shut, their colour gone hard. */
const SHUT: BloomState = { open: 0.05, dull: 0.55, flare: 0.6 };

/** How bright its seams are, of `HIVE_LOOK.glow`. */
export function glowOf(
	hive: HiveRun | undefined,
	waves: Pick<Waves, 'phase' | 'phaseMs' | 'index'> | null | undefined,
	clock: number
): number {
	const L = HIVE_LOOK;
	const share = (v: number) => Math.min(1, Math.max(0, v));
	const wakes =
		waves?.phase === 'quiet'
			? share((waves.phaseMs - INVID_WAVES.quietMs + L.wakesMs) / L.wakesMs)
			: waves?.phase === 'fighting' && waves.index > 0
				? share(2 - waves.phaseMs / L.leavesMs)
				: 0;
	const beat = 0.5 + 0.5 * Math.sin((clock / 1000) * L.beatHz * 2 * Math.PI);
	const alarmed = hive?.alarm ? (L.alarm - L.calm) * beat : 0;
	return L.calm + Math.max((L.waking - L.calm) * wakes, alarmed);
}

/** Whether an eye at `eye` is in the chamber of `hive`, or could see into it by a way in. However far off: the big way shows from across the desert. */
export function seesIn(hive: Hive, eye: Vec3): boolean {
	const { half, tall } = HIVE.dome;
	const off = Math.hypot(eye.x - hive.x, eye.z - hive.z);
	if (off < half + 4 && eye.y < tall) return true;
	return HIVE.doors.some(({ gap }) => {
		const a = hive.gaps[gap]!;
		const [s, c] = [Math.sin(a), Math.cos(a)];
		// Past the sill, how far out before it: the wall is too thick to see in by from hard to one side.
		const [x, z] = [eye.x - hive.x - s * (half - 3), eye.z - hive.z - c * (half - 3)];
		const far = Math.hypot(x, z);
		return x * s + z * c > far * 0.1;
	});
}

export interface HiveView {
	readonly meshes: readonly Mesh[];
	/** `now`: the run's own clock (ms), which its pods go by (#4502). Absent: `clock`. */
	frame(
		hive: HiveRun | undefined,
		waves: Waves | null | undefined,
		clock: number,
		eye: Vec3,
		now?: number
	): void;
	/** Settles once its sleepers are there to be drawn. */
	readonly ready: Promise<void>;
	dispose(): void;
}

export function createHiveView(
	scene: Scene,
	layout: Pick<CityLayout, 'hive' | 'land' | 'flowers'>,
	look: CityLook,
	lowPower: boolean,
	/** Who sleeps in its wall: a test's; the game fetches it. */
	sleeper?: Promise<AssetContainer>
): HiveView | null {
	const { hive } = layout;
	if (!hive) return null;
	const paint = material(scene, look, 'Invid hive', undefined, true);
	// It shows from across the map: the air takes less of it than of the town, and its light comes through.
	const [near0, far0, most] = look.hazeRange;
	paint.setVector3('hazeRange', new Vector3(near0, far0, most * HIVE_LOOK.hazed));
	const petals = material(scene, look, 'Hive flowers', undefined, true);
	petals.setVector3('ink', new Vector3(look.ink * 0.8, look.inkWidth * 0.8, FLOWER_LIGHT.inkFade));
	const ground = material(scene, look, 'Hive floor', undefined, true);
	coplanar(ground, 'hiveFloor');
	const within = chamberMaterial(scene, look, 'Hive chamber');
	const underfoot = chamberMaterial(scene, look, 'Hive chamber floor');
	coplanar(underfoot, 'hiveFloor');
	// Out of sight from the start of a run: its shader is made behind the loading card all the same.
	const warm = warmShader(scene, within, { kinds: ['position', 'normal', 'color'] });
	const light = new StandardMaterial('Hive light', scene);
	light.diffuseColor = Color3.Black();
	light.specularColor = Color3.Black();
	light.disableLighting = true;
	light.backFaceCulling = false;

	const mesh = (name: string, mat: Mesh['material'], ...shapes: readonly Geometry[]) => {
		const m = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = shapes.flatMap((g) => g.positions);
		data.normals = shapes.flatMap((g) => g.normals);
		data.colors = shapes.flatMap((g) => g.colors);
		data.indices = Array.from({ length: data.positions.length / 3 }, (_, i) => i);
		data.applyToMesh(m, false);
		m.setVerticesData(
			'bary',
			shapes.flatMap((g) => g.bary),
			false,
			3
		);
		m.material = mat;
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		return m;
	};
	const { shell, seams } = domeShape(hive);
	const body = geometry();
	groundShape(body, hive);
	const chamber = chamberShape(hive);
	const dome = mesh('Invid hive', paint, shell, body);
	const glow = mesh('Invid hive: light', light, seams);
	const rim = mesh('Invid hive: crater', paint, rimShape(layout));
	const floor = mesh('Invid hive: floor', ground, floorShape(hive));
	const lit = (name: string, mat: Mesh['material'], g: Lit) => {
		const m = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = new Float32Array(g.positions);
		data.normals = new Float32Array(g.normals);
		data.colors = new Float32Array(g.colors);
		data.indices = Uint32Array.from({ length: g.positions.length / 3 }, (_, i) => i);
		data.applyToMesh(m, false);
		m.material = mat;
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		m.setEnabled(false);
		return m;
	};
	const inside = lit('Invid hive: chamber', within, chamber.wall);
	const insideFloor = lit('Invid hive: chamber floor', underfoot, chamber.floor);
	// Its seams too: no sun comes through them into the chamber.
	castShadow(scene, [dome, rim, glow]);
	// The dome round it casts its shadow for it.
	noShadow([inside], 'interior-only');
	noShadow([floor, insideFloor], 'ground');

	// The flowers: each shape is one of the hive's own patches, and stands in for a third of them.
	const patches = (layout.flowers ?? []).filter((p) => p.kind === 'hive');
	const many = Math.min(HIVE_LOOK.shapes, patches.length);
	const make = lowPower ? HIVE_LOOK.flowersLow : HIVE_LOOK.flowers;
	const [turn, size, matrix] = [new Quaternion(), new Vector3(), new Matrix()];
	const grown = Array.from({ length: many }, (_, k) => {
		// The light make of them on any device: there are fifty-odd.
		const one = patches[k]!;
		const shape = patchShape({ ...one, stalks: one.stalks.slice(0, make.stalks) }, true);
		const { vines } = shape;
		// Some from every stalk.
		const each = shape.blooms.length / make.blooms;
		const blooms = Array.from(
			{ length: Math.min(make.blooms, shape.blooms.length) },
			(_, i) => shape.blooms[Math.floor(i * Math.max(1, each))]!
		);
		const mine = patches.filter((_, i) => i % many === k);
		const at = new Float32Array(mine.length * 16);
		mine.forEach((p, i) => {
			Quaternion.RotationYawPitchRollToRef(p.seed * 2 * Math.PI, 0, 0, turn);
			// The nearer the dome, the bigger (#4520).
			size.setAll(flowerSize(fromHive(hive, p)));
			Matrix.ComposeToRef(size, turn, new Vector3(p.x, 0, p.z), matrix);
			matrix.copyToArray(at, i * 16);
		});
		return [OPEN, SHUT].map((state) => {
			const m = mesh(
				`Hive flowers ${k}${state === OPEN ? '' : ', shut'}`,
				petals,
				vines,
				bloomShape(blooms, state)
			);
			m.thinInstanceSetBuffer('matrix', at, 16, true);
			m.thinInstanceRefreshBoundingInfo(false);
			m.setEnabled(false);
			return m;
		}) as [Mesh, Mesh];
	});
	const flowers = grown.flat();
	castShadow(scene, flowers);

	const pods = createHivePodsView(scene, hive, look, within, lowPower, sleeper);

	const meshes = [dome, inside, insideFloor, glow, rim, floor, ...flowers, ...pods.meshes];
	const breath = new Vector2();
	const eyeAt = new Vector3();
	const colour = new Color3();
	const [r, g, b] = HIVE_LOOK.glow;
	return {
		meshes,
		ready: pods.ready,
		frame(run, waves, clock, eye, now = clock) {
			// The eye that draws: a shot's is not the run's.
			const from = scene.activeCamera?.globalPosition ?? eye;
			eyeAt.set(from.x, from.y, from.z);
			for (const m of [paint, petals, ground, within, underfoot]) m.setVector3('eye', eyeAt);
			const k = glowOf(run, waves, clock);
			colour.set(r * k, g * k, b * k);
			light.emissiveColor = colour;
			breath.set(
				k / HIVE_LOOK.calm,
				((clock / 1000) * HIVE_LOOK.breathHz * 2 * Math.PI) % (2 * Math.PI)
			);
			for (const m of [within, underfoot]) m.setVector2('breath', breath);
			const off = Math.hypot(from.x - hive.x, from.z - hive.z);
			const sees = seesIn(hive, from);
			for (const m of [inside, insideFloor]) if (m.isEnabled(false) !== sees) m.setEnabled(sees);
			pods.frame(run, now, from, sees, k / HIVE_LOOK.calm);
			const near = off < make.reach;
			const shut = !!run?.alarm;
			for (const [open, closed] of grown) {
				if (open.isEnabled(false) !== (near && !shut)) open.setEnabled(near && !shut);
				if (closed.isEnabled(false) !== (near && shut)) closed.setEnabled(near && shut);
			}
		},
		dispose() {
			for (const m of meshes) m.dispose();
			pods.dispose();
			warm.dispose();
			for (const m of [paint, petals, ground, light, within, underfoot]) m.dispose();
		}
	};
}
