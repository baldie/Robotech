// The flagship's shape (#155): an original Zentraedi-style capital ship in
// the game's own shape language, built from lofted cross-sections. Not a copy
// of any drawing or model: the long organic hull, split prow, ventral keel,
// dorsal spine, swept fins and engine cluster carry the existing backdrop
// silhouettes (src/render/battle/plan.ts shipOutline) into 3D, at the 4 km
// size class Canon.md records for the Zentraedi flagship.
//
// Axes: X along the hull, bow at -X; Y up; Z to starboard. Metres.
import { fbm3, rng, smoothstep } from './noise';

export const LENGTH = 4024;
/** The model's bow tip: the upper jaw of the split prow. */
export const BOW_X = -LENGTH / 2;
/** Nose and stern face of the hull body; the jaws run ahead of it, the engine bells behind. */
export const HULL_X0 = BOW_X + 300;
export const STERN_X = 1730;
export const HULL_LENGTH = STERN_X - HULL_X0;

/** Profile station: t along the hull body 0 (bow) to 1 (stern). */
interface Station {
	t: number;
	/** Half-width. */
	w: number;
	/** Height above and below the centre line. */
	top: number;
	bottom: number;
	/** Centre line height. */
	y: number;
}

// Swells behind the bow, waists at the hangar section, bulges again over the
// reactor, and tapers to the engine face.
const STATIONS: Station[] = [
	{ t: 0.0, w: 196, top: 196, bottom: 206, y: 6 },
	{ t: 0.1, w: 238, top: 232, bottom: 238, y: 4 },
	{ t: 0.24, w: 258, top: 246, bottom: 250, y: 0 },
	{ t: 0.4, w: 246, top: 234, bottom: 244, y: -4 },
	{ t: 0.56, w: 224, top: 214, bottom: 236, y: -6 },
	{ t: 0.7, w: 234, top: 216, bottom: 232, y: -4 },
	{ t: 0.82, w: 228, top: 204, bottom: 216, y: 0 },
	{ t: 0.93, w: 196, top: 178, bottom: 186, y: 4 },
	{ t: 1.0, w: 172, top: 156, bottom: 160, y: 6 }
];

/** Catmull-Rom through the stations, one field at a time. */
function profile(t: number, key: 'w' | 'top' | 'bottom' | 'y'): number {
	const s = STATIONS;
	const tc = Math.min(Math.max(t, 0), 1);
	let i = 0;
	while (i < s.length - 2 && tc > s[i + 1]!.t) i++;
	const p0 = s[Math.max(i - 1, 0)]!,
		p1 = s[i]!,
		p2 = s[i + 1]!,
		p3 = s[Math.min(i + 2, s.length - 1)]!;
	const u = (tc - p1.t) / (p2.t - p1.t);
	const a = p0[key],
		b = p1[key],
		c = p2[key],
		d = p3[key];
	const u2 = u * u,
		u3 = u2 * u;
	return (
		0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3)
	);
}

/** How long the rounded bow cap is, as a share of the hull body. */
const CAP = 0.075;

export type Vec3 = [number, number, number];

/** A raised blister on the hull: a pod, a dome, a sensor bulge. */
interface Blister {
	t: number;
	theta: number;
	/** Radius along the surface, metres. */
	radius: number;
	height: number;
}

function makeBlisters(): Blister[] {
	const r = rng(0x5e17);
	const list: Blister[] = [
		// The command dome, behind the tower.
		{ t: 0.42, theta: Math.PI / 2, radius: 150, height: 40 },
		{ t: 0.47, theta: Math.PI / 2, radius: 90, height: 26 }
	];
	// Ventral and flank pods, mirrored port and starboard with a little drift
	// so the hull reads as grown rather than drawn.
	for (let i = 0; i < 11; i++) {
		const t = 0.12 + r() * 0.72;
		const theta = Math.PI * (1.12 + r() * 0.3);
		const radius = 60 + r() * 120;
		const height = 14 + r() * 26;
		list.push({ t, theta, radius, height });
		list.push({
			t: t + (r() - 0.5) * 0.03,
			theta: 3 * Math.PI - theta,
			radius: radius * (0.9 + r() * 0.2),
			height
		});
	}
	// A few on the shoulders.
	for (let i = 0; i < 6; i++) {
		const t = 0.15 + r() * 0.65;
		const theta = Math.PI * (0.18 + r() * 0.14) * (i % 2 ? 1 : -1) + (i % 2 ? 0 : Math.PI);
		list.push({
			t,
			theta: theta < 0 ? theta + 2 * Math.PI : theta,
			radius: 50 + r() * 70,
			height: 10 + r() * 16
		});
	}
	return list;
}

export const BLISTERS = makeBlisters();

/** Average hull radius: converts an angle to metres of surface for blisters and texture. */
export const MEAN_RADIUS = 236;

function angleGap(a: number, b: number): number {
	let d = Math.abs(a - b) % (2 * Math.PI);
	if (d > Math.PI) d = 2 * Math.PI - d;
	return d;
}

/** The mouth line: a horizontal slot that carries the split prow back along the flanks. */
export function grooveDepth(t: number): number {
	return 30 * (1 - smoothstep(0.38, 0.52, t));
}
/** Where the slot sits, as sin(theta): a touch above the waterline. */
export const GROOVE_AT = 0.07;
const GROOVE_WIDTH = 0.055;

/**
 * A point on the hull body. `t` 0..1 bow to stern, `theta` 0..2pi round the
 * section from starboard (0) over the top (pi/2).
 */
export function hullPoint(t: number, theta: number, detail = true): Vec3 {
	const c = Math.cos(theta),
		s = Math.sin(theta);
	const tb = Math.max(t, CAP);
	const w = profile(tb, 'w');
	const top = profile(tb, 'top');
	const bottom = profile(tb, 'bottom');
	const yc = profile(tb, 'y');
	// Rounded-box section: a flatter crown than keel.
	const nTop = 3.1,
		nBottom = 2.5,
		nSide = 2.7;
	const n =
		s >= 0
			? nTop * Math.abs(s) + nSide * (1 - Math.abs(s))
			: nBottom * Math.abs(s) + nSide * (1 - Math.abs(s));
	let z = w * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
	let y = (s >= 0 ? top : bottom) * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
	let x = HULL_X0 + t * HULL_LENGTH;
	// Bow cap: an ellipsoidal nose, blunt rather than pointed.
	if (t < CAP) {
		const k = t / CAP;
		const r = Math.sqrt(Math.max(0, 1 - (1 - k) * (1 - k)));
		z *= r;
		y *= r;
	}
	// The slot between the upper and lower prow.
	const g = grooveDepth(t) * Math.exp(-(((s - GROOVE_AT) / GROOVE_WIDTH) ** 2));
	if (g > 0) {
		const radial = Math.hypot(z, y) || 1;
		const k = Math.max(0, 1 - g / radial);
		z *= k;
		y *= k;
		if (t < CAP) x += g * 1.6 * (1 - t / CAP);
	}
	// A shallow armour break below the waterline, the whole length.
	const belt = 6 * Math.exp(-(((s + 0.42) / 0.03) ** 2));
	if (belt > 0) {
		const radial = Math.hypot(z, y) || 1;
		z *= 1 - belt / radial;
		y *= 1 - belt / radial;
	}
	if (detail) {
		// Organic swell: low-frequency, so it bends the silhouette without noise.
		const lump = (fbm3(x / 520, c * 1.4, s * 1.4, 3, 7) - 0.5) * 0.07;
		let push = Math.hypot(z, y) * lump;
		for (const b of BLISTERS) {
			const dx = (t - b.t) * HULL_LENGTH;
			const ds = angleGap(theta, b.theta) * MEAN_RADIUS;
			const d2 = (dx * dx + ds * ds) / (b.radius * b.radius);
			if (d2 < 1) push += b.height * (1 - d2) * (1 - d2);
		}
		if (t < CAP) push *= smoothstep(0, 1, t / CAP);
		const radial = Math.hypot(z, y) || 1;
		z += (z / radial) * push;
		y += (y / radial) * push;
	}
	return [x, y + yc, z];
}

/** Outward unit normal of a lofted surface by central differences. */
export function loftNormal(
	f: (t: number, theta: number) => Vec3,
	t: number,
	theta: number,
	dt = 1e-3,
	dth = 1e-3
): Vec3 {
	const t0 = Math.max(t - dt, 1e-4),
		t1 = Math.min(t + dt, 1);
	const a = f(t1, theta),
		b = f(t0, theta),
		c = f(t, theta + dth),
		d = f(t, theta - dth);
	const tu: Vec3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
	const tv: Vec3 = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
	const n: Vec3 = [
		tu[1] * tv[2] - tu[2] * tv[1],
		tu[2] * tv[0] - tu[0] * tv[2],
		tu[0] * tv[1] - tu[1] * tv[0]
	];
	const l = Math.hypot(...n);
	if (l < 1e-9) return t < 0.5 ? [-1, 0, 0] : [1, 0, 0];
	return [n[0] / l, n[1] / l, n[2] / l];
}

/** Hull section numbers at t, for parts that sit on it. */
export function section(t: number) {
	return {
		w: profile(t, 'w'),
		top: profile(t, 'top'),
		bottom: profile(t, 'bottom'),
		y: profile(t, 'y')
	};
}
