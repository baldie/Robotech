// The protoculture canister (#3244): BrunoJavierLorenzaLE3's "Protoculture battery"
// (Cults, CC BY 4.0; CREDITS.md), a 3D printer's 4-canister pack in one fused STL
// (~299k triangles), cut down to one closed, painted, low-poly GLB for the asset
// pipeline (tools/assets/config.ts).
//
// Run with tsx (assets/private.md), under a second:
//   npx tsx tools/assets/canister.ts "<path to Protoculture battery.stl>" <out dir>
//
// What it does:
//  - **Finds one drum** (the lower-right canister, most cleanly exposed on its outer
//    arc), fits its slightly tilted axis from both ends, and sets it upright with the
//    studded end at +y, the crescent end at y = 0.
//  - **Rebuilds the hidden sides.** In the pack a carrying strap hides the drum's
//    middle and neighbours touch its inner flank. The radial profile is sampled from
//    the unobstructed outer arc and smoothly bridged across the strap, closing the
//    drum all the way round.
//  - **Keeps the drum's details:** its gentle barrel curve, chamfered flat ends, both
//    grooved bands with their 8 radial dash-slots, the top end's tapered recessed
//    strip with its two round studs (3D proud), and the bottom end's crescent groove.
//  - **Separate glow band:** `Canister` is the complete watertight drum (including the
//    dark upper groove floor, so a spent canister needs no extra draw); `CanisterBand`
//    is the glowing ring seated inside the upper groove for sealed and calling states.
//  - **Paint.** The print has none and Canon.md leaves the colour unverified: dull
//    worn metal with a darker studded strip (Scout's pick), brushed lathe grain, edge
//    wear, handling grime, and crisp ink creases, on one 256 px atlas.
//
// Frame: metres, y = 0 the bottom flat face, y = 0.155 the top (CELL_SIZE.tall),
// studded strip running from -x toward the middle.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import sharp from 'sharp';

/** Metres, matching `CELL_SIZE.tall` (src/render/city/cellView.ts) and Canon.md (~15 cm). */
const HEIGHT = 0.155;
/** Radial segments around the drum: multiple of 8 so the 8 dash-slots align with the grid. */
const SIDES = 24;
/** Segments around each of the two round studs on the top end. */
const STUD_SIDES = 12;
/** Texture atlas side (px); baked to WebP at 256 px. */
const SHEET = 256;

type Vec3 = [number, number, number];
type Rgb = readonly [number, number, number];

interface DrumMetrics {
	readonly yMin: number;
	readonly yMax: number;
	readonly topFlat: number;
	readonly botFlat: number;
	readonly rCap: number;
	readonly rCollar: number;
	readonly rGroove: number;
	readonly rBarrelEdge: number;
	readonly rWaist: number;
	readonly yLowGroove: readonly [number, number];
	readonly yHighGroove: readonly [number, number];
	readonly studLarge: {
		readonly u: number;
		readonly v: number;
		readonly r: number;
		readonly top: number;
	};
	readonly studSmall: {
		readonly u: number;
		readonly v: number;
		readonly r: number;
		readonly top: number;
	};
	readonly crescent: { readonly rIn: number; readonly rOut: number };
}

/** Reads every vertex coordinate from a binary STL (untrusted input: bounds-checked). */
function readBinaryStl(buf: Buffer): Float32Array {
	if (buf.byteLength < 84) throw new Error('canister: STL too short');
	const count = buf.readUInt32LE(80);
	if (buf.byteLength < 84 + count * 50)
		throw new Error(`canister: STL truncated (${buf.byteLength} bytes for ${count} triangles)`);
	const verts = new Float32Array(count * 9);
	for (let i = 0; i < count; i++) {
		const base = 84 + i * 50 + 12;
		for (let v = 0; v < 3; v++)
			for (let a = 0; a < 3; a++) verts[i * 9 + v * 3 + a] = buf.readFloatLE(base + v * 12 + a * 4);
	}
	return verts;
}

/** Algebraic least-squares circle fit to 2D points `(x, z)`. */
function fitCircle(pts: readonly (readonly [number, number])[]): {
	cx: number;
	cz: number;
	r: number;
} {
	let sxx = 0;
	let sxz = 0;
	let sx1 = 0;
	let szz = 0;
	let sz1 = 0;
	let s11 = 0;
	let bx = 0;
	let bz = 0;
	let b1 = 0;
	for (const [x, z] of pts) {
		const r2 = x * x + z * z;
		sxx += x * x;
		sxz += x * z;
		sx1 += x;
		szz += z * z;
		sz1 += z;
		s11 += 1;
		bx += r2 * x;
		bz += r2 * z;
		b1 += r2;
	}
	const a = [
		[sxx, sxz, sx1],
		[sxz, szz, sz1],
		[sx1, sz1, s11]
	];
	const b = [bx, bz, b1];
	for (let i = 0; i < 3; i++) {
		const pivot = a[i]![i]!;
		for (let j = i; j < 3; j++) a[i]![j]! /= pivot;
		b[i]! /= pivot;
		for (let k = 0; k < 3; k++) {
			if (k === i) continue;
			const factor = a[k]![i]!;
			for (let j = i; j < 3; j++) a[k]![j]! -= factor * a[i]![j]!;
			b[k]! -= factor * b[i]!;
		}
	}
	const cx = b[0]! / 2;
	const cz = b[1]! / 2;
	return { cx, cz, r: Math.sqrt(b[2]! + cx * cx + cz * cz) };
}

function median(values: number[]): number {
	if (!values.length) throw new Error('canister: empty sample while measuring STL');
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)]!;
}

/** Extracts Drum 1 (lower-right canister) from the 4-pack STL and measures its shape. */
function measureDrum(verts: Float32Array): DrumMetrics {
	const totalVerts = verts.length / 3;
	let yMinRaw = Infinity;
	let yMaxRaw = -Infinity;
	for (let i = 0; i < totalVerts; i++) {
		const y = verts[i * 3 + 1]!;
		if (y < yMinRaw) yMinRaw = y;
		if (y > yMaxRaw) yMaxRaw = y;
	}
	// Locate the four circular end faces near +Y to identify Drum 1 (high X, low Z).
	const endX: number[] = [];
	const endZ: number[] = [];
	for (let i = 0; i < totalVerts; i++) {
		if (verts[i * 3 + 1]! > yMaxRaw - 0.5) {
			endX.push(verts[i * 3]!);
			endZ.push(verts[i * 3 + 2]!);
		}
	}
	const midX = (Math.min(...endX) + Math.max(...endX)) / 2;
	const midZ = (Math.min(...endZ) + Math.max(...endZ)) / 2;
	let approxX = 0;
	let approxZ = 0;
	let approxN = 0;
	for (let i = 0; i < endX.length; i++) {
		if (endX[i]! > midX && endZ[i]! < midZ) {
			approxX += endX[i]!;
			approxZ += endZ[i]!;
			approxN++;
		}
	}
	approxX /= approxN;
	approxZ /= approxN;

	// Fit the drum's exact axis using unobstructed outer-arc rings near both collars.
	const ringAt = (lo: number, hi: number) => {
		const pts: [number, number][] = [];
		for (let i = 0; i < totalVerts; i++) {
			const x = verts[i * 3]!;
			const y = verts[i * 3 + 1]!;
			const z = verts[i * 3 + 2]!;
			if (y < lo || y > hi) continue;
			const dx = x - approxX;
			const dz = z - approxZ;
			const r = Math.hypot(dx, dz);
			if (r > 8 && r < 12 && (dx > 2 || dz < -2)) pts.push([x, z]);
		}
		return fitCircle(pts);
	};
	const cNeg = ringAt(-16.5, -14.5);
	const cPos = ringAt(14.5, 16.5);
	const mid: Vec3 = [(cNeg.cx + cPos.cx) / 2, 0, (cNeg.cz + cPos.cz) / 2];
	const rawAxis: Vec3 = [cPos.cx - cNeg.cx, 31, cPos.cz - cNeg.cz];
	const axisLen = Math.hypot(...rawAxis);
	const ax: Vec3 = [rawAxis[0] / axisLen, rawAxis[1] / axisLen, rawAxis[2] / axisLen];
	// Orthonormal basis: `u` roughly +X, `v` roughly +Z, local `ly` pointing to studded end (-Y in STL).
	const uRaw: Vec3 = [1 - ax[0] * ax[0], -ax[0] * ax[1], -ax[0] * ax[2]];
	const uLen = Math.hypot(...uRaw);
	const u: Vec3 = [uRaw[0] / uLen, uRaw[1] / uLen, uRaw[2] / uLen];
	const v: Vec3 = [
		ax[1] * u[2] - ax[2] * u[1],
		ax[2] * u[0] - ax[0] * u[2],
		ax[0] * u[1] - ax[1] * u[0]
	];

	// Project vertices inside Drum 1's cylinder into aligned drum coordinates.
	const outerR = (yLo: number, yHi: number) => {
		const rs: number[] = [];
		for (let i = 0; i < totalVerts; i++) {
			const dx = verts[i * 3]! - mid[0];
			const dy = verts[i * 3 + 1]! - mid[1];
			const dz = verts[i * 3 + 2]! - mid[2];
			const ly = -(dx * ax[0] + dy * ax[1] + dz * ax[2]);
			if (ly < yLo || ly > yHi) continue;
			const lu = dx * u[0] + dy * u[1] + dz * u[2];
			const lv = dx * v[0] + dy * v[1] + dz * v[2];
			const r = Math.hypot(lu, lv);
			if (r < 8.5 || r > 11.4) continue;
			const deg = (Math.atan2(lv, lu) * 180) / Math.PI;
			if (deg > -100 && deg < 0) rs.push(r);
		}
		return rs;
	};

	const rCollar = median([...outerR(-16.5, -14.8), ...outerR(14.8, 16.5)]);
	const grooveSamples = [...outerR(-13.0, -12.0), ...outerR(12.0, 13.0)].sort((a, b) => a - b);
	// Lower quartile reads the recessed groove floor rather than the raised 45-degree bridges.
	const rGroove = grooveSamples[Math.floor(grooveSamples.length * 0.25)]!;
	const rBarrelEdge = median([...outerR(-10.8, -10.2), ...outerR(10.2, 10.8)]);
	// Bridge across the carrying strap (|y| < 4) from the visible barrel slopes on both sides.
	const rShoulder = median([...outerR(-5.0, -4.0), ...outerR(4.0, 5.0)]);
	// Smooth parabolic crown from shoulder (y = 4.5) to waist (y = 0).
	const rWaist = rShoulder + (rShoulder - rBarrelEdge) * 0.22;

	// Measure flat caps, top studs, and bottom crescent directly from the STL ends.
	const topYs: number[] = [];
	const botYs: number[] = [];
	const stud1: [number, number, number][] = [];
	const stud2: [number, number, number][] = [];
	const cresR: number[] = [];
	for (let i = 0; i < totalVerts; i++) {
		const dx = verts[i * 3]! - mid[0];
		const dy = verts[i * 3 + 1]! - mid[1];
		const dz = verts[i * 3 + 2]! - mid[2];
		const lu = dx * u[0] + dy * u[1] + dz * u[2];
		const lv = dx * v[0] + dy * v[1] + dz * v[2];
		const ly = -(dx * ax[0] + dy * ax[1] + dz * ax[2]);
		const r = Math.hypot(lu, lv);
		if (r > 9.7) continue;
		if (ly > 16.5) {
			topYs.push(ly);
			if (lu > -9.2 && lu < -4.2 && Math.abs(lv) < 2.6 && ly > 17.56) stud1.push([lu, lv, ly]);
			if (lu > -2.8 && lu < 0.8 && Math.abs(lv) < 1.8 && ly > 17.56) stud2.push([lu, lv, ly]);
		} else if (ly < -16.5) {
			botYs.push(ly);
			if (r < 9.0 && ly > -17.83) cresR.push(r);
		}
	}
	topYs.sort((a, b) => a - b);
	botYs.sort((a, b) => a - b);
	const topFlat = topYs[Math.floor(topYs.length * 0.7)]!;
	const botFlat = botYs[Math.floor(botYs.length * 0.3)]!;

	const fitStud = (pts: readonly [number, number, number][]) => {
		const us = pts.map((p) => p[0]);
		const vs = pts.map((p) => p[1]);
		const ys = pts.map((p) => p[2]);
		return {
			u: (Math.min(...us) + Math.max(...us)) / 2,
			v: (Math.min(...vs) + Math.max(...vs)) / 2,
			r: ((Math.max(...us) - Math.min(...us) + (Math.max(...vs) - Math.min(...vs))) / 4) * 0.94,
			top: Math.max(...ys)
		};
	};
	const studLarge = fitStud(stud1);
	const studSmall = fitStud(stud2);
	const yMax = Math.max(topFlat, studLarge.top, studSmall.top);
	return {
		yMin: botFlat,
		yMax,
		topFlat,
		botFlat,
		rCap: rCollar * 0.915,
		rCollar,
		rGroove,
		rBarrelEdge,
		rWaist,
		yLowGroove: [-13.7, -11.4],
		yHighGroove: [11.4, 13.7],
		studLarge,
		studSmall,
		crescent: { rIn: Math.min(...cresR), rOut: Math.max(...cresR) }
	};
}

interface MeshBuilder {
	readonly pos: number[];
	readonly nrm: number[];
	readonly uv: number[];
	readonly idx: number[];
	add(p: Vec3, n: Vec3, u: number, v: number): number;
	tri(a: number, b: number, c: number): void;
}

function builder(): MeshBuilder {
	const pos: number[] = [];
	const nrm: number[] = [];
	const uv: number[] = [];
	const idx: number[] = [];
	return {
		pos,
		nrm,
		uv,
		idx,
		add(p, n, u, v) {
			const l = Math.hypot(n[0], n[1], n[2]) || 1;
			pos.push(p[0], p[1], p[2]);
			nrm.push(n[0] / l, n[1] / l, n[2] / l);
			uv.push(u, v);
			return pos.length / 3 - 1;
		},
		tri(a, b, c) {
			// Verify counter-clockwise winding against the averaged vertex normal.
			const ax = pos[a * 3]!;
			const ay = pos[a * 3 + 1]!;
			const az = pos[a * 3 + 2]!;
			const e1x = pos[b * 3]! - ax;
			const e1y = pos[b * 3 + 1]! - ay;
			const e1z = pos[b * 3 + 2]! - az;
			const e2x = pos[c * 3]! - ax;
			const e2y = pos[c * 3 + 1]! - ay;
			const e2z = pos[c * 3 + 2]! - az;
			const fx = e1y * e2z - e1z * e2y;
			const fy = e1z * e2x - e1x * e2z;
			const fz = e1x * e2y - e1y * e2x;
			const nx = nrm[a * 3]! + nrm[b * 3]! + nrm[c * 3]!;
			const ny = nrm[a * 3 + 1]! + nrm[b * 3 + 1]! + nrm[c * 3 + 1]!;
			const nz = nrm[a * 3 + 2]! + nrm[b * 3 + 2]! + nrm[c * 3 + 2]!;
			if (fx * nx + fy * ny + fz * nz >= 0) idx.push(a, b, c);
			else idx.push(a, c, b);
		}
	};
}

// ---- Atlas layout (px, y = 0 at top) ----
// Wall cylindrical unwrap: full width 0..255, rows 4..115 (112 px tall, 4 px bleed top & bottom)
const WALL_Y0 = 4;
const WALL_Y1 = 115;
// Glowing band strip: full width 0..255, rows 123..131 (9 px tall, padded inside 120..135)
const BAND_Y0 = 123;
const BAND_Y1 = 131;
// Top & bottom flat end caps: two 108 px circles in the lower half
const TOP_CAP = { cx: 64, cy: 196, r: 53 } as const;
const BOT_CAP = { cx: 192, cy: 196, r: 53 } as const;

const uvWall = (uFrac: number, yFrac: number): [number, number] => [
	uFrac,
	(WALL_Y1 - yFrac * (WALL_Y1 - WALL_Y0)) / SHEET
];
const uvBand = (uFrac: number, bandFrac: number): [number, number] => [
	uFrac,
	(BAND_Y1 - bandFrac * (BAND_Y1 - BAND_Y0)) / SHEET
];
const uvCap = (
	cap: typeof TOP_CAP | typeof BOT_CAP,
	x: number,
	z: number,
	rRef: number
): [number, number] => [
	(cap.cx + (x / rRef) * cap.r) / SHEET,
	(cap.cy - (z / rRef) * cap.r) / SHEET
];

interface RingDef {
	readonly y: number;
	readonly r: number;
	/** Hard crease break between this ring and the next (splits normals). */
	readonly hardAfter?: boolean;
}

/** Builds the closed drum body + 3D top studs (`Canister`) and separate upper glow band (`CanisterBand`). */
function buildGeometry(m: DrumMetrics) {
	const span = m.yMax - m.yMin;
	const scale = HEIGHT / span;
	const toY = (stlY: number) => (stlY - m.yMin) * scale;
	const toM = (d: number) => d * scale;
	const flatTopM = toY(m.topFlat);

	const rCap = toM(m.rCap);
	const rCollar = toM(m.rCollar);
	const rGroove = toM(m.rGroove);
	const rBarrelEdge = toM(m.rBarrelEdge);
	const rWaist = toM(m.rWaist);
	const yLow0 = toY(m.yLowGroove[0]);
	const yLow1 = toY(m.yLowGroove[1]);
	const yHi0 = toY(m.yHighGroove[0]);
	const yHi1 = toY(m.yHighGroove[1]);
	const yMid = (yLow1 + yHi0) / 2;
	const bevel = toM(0.72);
	const grooveWall = toM(0.65);

	// Axial profile rings from bottom flat edge (y = 0) to top flat edge (y = flatTopM).
	const rMidShoulder = rBarrelEdge + (rWaist - rBarrelEdge) * 0.78;
	const profile: RingDef[] = [
		{ y: 0, r: rCap },
		{ y: bevel, r: rCollar, hardAfter: true },
		{ y: yLow0 - grooveWall, r: rCollar, hardAfter: true },
		{ y: yLow0, r: rGroove, hardAfter: true },
		{ y: yLow1, r: rGroove, hardAfter: true },
		{ y: yLow1 + grooveWall, r: rBarrelEdge },
		{ y: yMid - (yHi0 - yLow1) * 0.24, r: rMidShoulder },
		{ y: yMid + (yHi0 - yLow1) * 0.24, r: rMidShoulder },
		{ y: yHi0 - grooveWall, r: rBarrelEdge, hardAfter: true },
		{ y: yHi0, r: rGroove, hardAfter: true },
		{ y: yHi1, r: rGroove, hardAfter: true },
		{ y: yHi1 + grooveWall, r: rCollar, hardAfter: true },
		{ y: flatTopM - bevel, r: rCollar },
		{ y: flatTopM, r: rCap }
	];

	const body = builder();
	const yFrac = (y: number) => y / flatTopM;

	// Emit bands between consecutive rings; split normals across hard creases, smooth along curves.
	const smoothSlope = (i: number): [number, number] => {
		const prev = i > 0 && !profile[i - 1]!.hardAfter ? profile[i - 1]! : profile[i]!;
		const next = i + 1 < profile.length && !profile[i]!.hardAfter ? profile[i + 1]! : profile[i]!;
		const dy = next.y - prev.y;
		const dr = next.r - prev.r;
		const len = Math.hypot(dy, dr) || 1;
		return [dy / len, -dr / len]; // radial component, y component
	};

	for (let ri = 0; ri < profile.length - 1; ri++) {
		const a = profile[ri]!;
		const b = profile[ri + 1]!;
		const hard = a.hardAfter || (ri > 0 && profile[ri - 1]!.hardAfter && b.hardAfter);
		let nrA: number;
		let nyA: number;
		let nrB: number;
		let nyB: number;
		if (hard || ri === 0 || ri === profile.length - 2) {
			const dy = b.y - a.y;
			const dr = b.r - a.r;
			const len = Math.hypot(dy, dr) || 1;
			nrA = nrB = dy / len;
			nyA = nyB = -dr / len;
		} else {
			[nrA, nyA] = smoothSlope(ri);
			[nrB, nyB] = smoothSlope(ri + 1);
		}
		const rowA: number[] = [];
		const rowB: number[] = [];
		for (let s = 0; s <= SIDES; s++) {
			const uFrac = s / SIDES;
			const th = uFrac * Math.PI * 2;
			const c = Math.cos(th);
			const sn = Math.sin(th);
			const [ua, va] = uvWall(uFrac, yFrac(a.y));
			const [ub, vb] = uvWall(uFrac, yFrac(b.y));
			rowA.push(body.add([a.r * c, a.y, a.r * sn], [nrA * c, nyA, nrA * sn], ua, va));
			rowB.push(body.add([b.r * c, b.y, b.r * sn], [nrB * c, nyB, nrB * sn], ub, vb));
		}
		for (let s = 0; s < SIDES; s++) {
			body.tri(rowA[s]!, rowA[s + 1]!, rowB[s + 1]!);
			body.tri(rowA[s]!, rowB[s + 1]!, rowB[s]!);
		}
	}

	// Bottom flat end cap (y = 0, normal -Y).
	const botCenter = body.add([0, 0, 0], [0, -1, 0], ...uvCap(BOT_CAP, 0, 0, rCap));
	const botRing: number[] = [];
	for (let s = 0; s < SIDES; s++) {
		const th = (s / SIDES) * Math.PI * 2;
		const x = rCap * Math.cos(th);
		const z = rCap * Math.sin(th);
		botRing.push(body.add([x, 0, z], [0, -1, 0], ...uvCap(BOT_CAP, x, z, rCap)));
	}
	for (let s = 0; s < SIDES; s++) body.tri(botCenter, botRing[(s + 1) % SIDES]!, botRing[s]!);

	// Top flat end cap (y = flatTopM, normal +Y).
	const topCenter = body.add([0, flatTopM, 0], [0, 1, 0], ...uvCap(TOP_CAP, 0, 0, rCap));
	const topRing: number[] = [];
	for (let s = 0; s < SIDES; s++) {
		const th = (s / SIDES) * Math.PI * 2;
		const x = rCap * Math.cos(th);
		const z = rCap * Math.sin(th);
		topRing.push(body.add([x, flatTopM, z], [0, 1, 0], ...uvCap(TOP_CAP, x, z, rCap)));
	}
	for (let s = 0; s < SIDES; s++) body.tri(topCenter, topRing[s]!, topRing[(s + 1) % SIDES]!);

	// Two 3D round studs rising slightly proud of the top flat cap inside the dark strip.
	const addStud = (cx: number, cz: number, r: number, topY: number) => {
		const baseY = flatTopM - toM(0.05);
		const rTop = r * 0.88;
		const midV = body.add([cx, topY, cz], [0, 1, 0], ...uvCap(TOP_CAP, cx, cz, rCap));
		const capIds: number[] = [];
		const sideBot: number[] = [];
		const sideTop: number[] = [];
		for (let s = 0; s < STUD_SIDES; s++) {
			const th = (s / STUD_SIDES) * Math.PI * 2;
			const c = Math.cos(th);
			const sn = Math.sin(th);
			const xT = cx + rTop * c;
			const zT = cz + rTop * sn;
			const xB = cx + r * c;
			const zB = cz + r * sn;
			capIds.push(body.add([xT, topY, zT], [0, 1, 0], ...uvCap(TOP_CAP, xT, zT, rCap)));
			sideBot.push(body.add([xB, baseY, zB], [c, 0.2, sn], ...uvCap(TOP_CAP, xB, zB, rCap)));
			sideTop.push(body.add([xT, topY, zT], [c, 0.2, sn], ...uvCap(TOP_CAP, xT, zT, rCap)));
		}
		for (let s = 0; s < STUD_SIDES; s++) {
			const n = (s + 1) % STUD_SIDES;
			body.tri(midV, capIds[s]!, capIds[n]!);
			body.tri(sideBot[s]!, sideBot[n]!, sideTop[n]!);
			body.tri(sideBot[s]!, sideTop[n]!, sideTop[s]!);
		}
	};
	// Keep the outer stud neatly inside the top cap bevel so it never overhangs the rim.
	const largeR = Math.min(toM(m.studLarge.r), rCap - Math.abs(toM(m.studLarge.u)) - toM(0.18));
	addStud(toM(m.studLarge.u), toM(m.studLarge.v), largeR, toY(m.studLarge.top));
	addStud(toM(m.studSmall.u), toM(m.studSmall.v), toM(m.studSmall.r), toY(m.studSmall.top));

	// Separate glowing band nested cleanly in the upper groove: proud of the dark
	// groove floor so it never z-fights, and recessed inside the outer collar shoulder
	// so it never peeks past the rim from straight above.
	const band = builder();
	const bandLo = yHi0 - grooveWall * 0.45;
	const bandHi = yHi1 + grooveWall * 0.45;
	const bandR = Math.min(rGroove + toM(0.24), rCollar - toM(0.18));
	const bandEdgeR = rGroove + toM(0.04);
	const bandRings: readonly { y: number; r: number; v: number }[] = [
		{ y: bandLo, r: bandEdgeR, v: 0 },
		{ y: yHi0 + toM(0.06), r: bandR, v: 0.14 },
		{ y: yHi1 - toM(0.06), r: bandR, v: 0.86 },
		{ y: bandHi, r: bandEdgeR, v: 1 }
	];
	for (let ri = 0; ri < bandRings.length - 1; ri++) {
		const a = bandRings[ri]!;
		const b = bandRings[ri + 1]!;
		const dy = b.y - a.y;
		const dr = b.r - a.r;
		const len = Math.hypot(dy, dr) || 1;
		const nr = dy / len;
		const ny = -dr / len;
		const rowA: number[] = [];
		const rowB: number[] = [];
		for (let s = 0; s <= SIDES; s++) {
			const uFrac = s / SIDES;
			const th = uFrac * Math.PI * 2;
			const c = Math.cos(th);
			const sn = Math.sin(th);
			rowA.push(band.add([a.r * c, a.y, a.r * sn], [nr * c, ny, nr * sn], ...uvBand(uFrac, a.v)));
			rowB.push(band.add([b.r * c, b.y, b.r * sn], [nr * c, ny, nr * sn], ...uvBand(uFrac, b.v)));
		}
		for (let s = 0; s < SIDES; s++) {
			band.tri(rowA[s]!, rowA[s + 1]!, rowB[s + 1]!);
			band.tri(rowA[s]!, rowB[s + 1]!, rowB[s]!);
		}
	}

	return {
		body,
		band,
		scale,
		diameter: rWaist * 2,
		bandMidY: (yHi0 + yHi1) / 2,
		bandHeight: bandHi - bandLo,
		rCap,
		flatTopM,
		yLow0,
		yLow1,
		yHi0,
		yHi1
	};
}

// ---- Deterministic noise for worn & handled metal paint ----
function hash2(x: number, y: number): number {
	const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
	return s - Math.floor(s);
}
function valueNoise(x: number, y: number): number {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const fx = x - ix;
	const fy = y - iy;
	const ux = fx * fx * (3 - 2 * fx);
	const uy = fy * fy * (3 - 2 * fy);
	const a = hash2(ix, iy);
	const b = hash2(ix + 1, iy);
	const c = hash2(ix, iy + 1);
	const d = hash2(ix + 1, iy + 1);
	return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x: number, y: number): number {
	return (
		0.55 * valueNoise(x, y) +
		0.3 * valueNoise(x * 2.1, y * 2.1) +
		0.15 * valueNoise(x * 4.3, y * 4.3)
	);
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): [number, number, number] => [
	mix(a[0], b[0], t),
	mix(a[1], b[1], t),
	mix(a[2], b[2], t)
];

// ---- Paint palette (sRGB 0..255, Scout's pick: dull metal with a darker strip, inked) ----
const METAL: Rgb = [144, 150, 154];
const METAL_LIGHT: Rgb = [184, 190, 194];
const METAL_GRIME: Rgb = [108, 112, 114];
const GROOVE: Rgb = [60, 64, 70];
const GROOVE_DARK: Rgb = [36, 39, 44];
const STRIP: Rgb = [46, 50, 56];
const STUD_RIM: Rgb = [126, 132, 138];
const STUD_FACE: Rgb = [58, 62, 68];
const INK: Rgb = [24, 26, 30];
const BAND_PINK: Rgb = [196, 112, 156];
const BAND_CORE: Rgb = [232, 154, 194];
const BAND_RIB: Rgb = [96, 56, 78];

/** Paints the single 256×256 sRGB texture atlas for both `Canister` and `CanisterBand`. */
async function paintAtlas(m: DrumMetrics, g: ReturnType<typeof buildGeometry>): Promise<Buffer> {
	const raw = Buffer.alloc(SHEET * SHEET * 3);
	const put = (x: number, y: number, c: readonly [number, number, number]) => {
		const o = (y * SHEET + x) * 3;
		raw[o] = Math.round(Math.max(0, Math.min(255, c[0])));
		raw[o + 1] = Math.round(Math.max(0, Math.min(255, c[1])));
		raw[o + 2] = Math.round(Math.max(0, Math.min(255, c[2])));
	};

	const fLow0 = g.yLow0 / g.flatTopM;
	const fLow1 = g.yLow1 / g.flatTopM;
	const fHi0 = g.yHi0 / g.flatTopM;
	const fHi1 = g.yHi1 / g.flatTopM;
	const bevelF = (0.72 * g.scale) / g.flatTopM;
	const grooveWallF = (0.65 * g.scale) / g.flatTopM;

	// 1. Cylindrical wall region (y = 0..119, padded around WALL_Y0..WALL_Y1)
	for (let py = 0; py < 120; py++) {
		const yF = clamp01((WALL_Y1 - py) / (WALL_Y1 - WALL_Y0));
		for (let px = 0; px < SHEET; px++) {
			const u = px / SHEET;
			const ang = u * Math.PI * 2;
			// Periodic 3D-style noise using both cos and sin so u = 0 and u = 1 meet with no seam.
			const nx = Math.cos(ang) * 2.5 + 4;
			const nz = Math.sin(ang) * 2.5 + 4;
			const grain =
				fbm(nx * 2.2 + nz * 1.3, yF * 18) * 0.5 + valueNoise(nx * 4.5 - nz * 4.5, yF * 40) * 0.5;
			const smudge = fbm(nx * 1.1 + 7, nz * 1.1 + yF * 5.5);
			// Handling grime concentrates slightly around the middle grip band
			const grip = Math.exp(-(((yF - 0.5) / 0.24) ** 2));
			let col = mixRgb(METAL, METAL_GRIME, clamp01((smudge - 0.35) * 0.9 + grip * 0.22));
			// Subtle lathe brush lines horizontally
			const brush = (valueNoise(nx * 0.8, yF * 90) - 0.5) * 14;
			col = [
				col[0] + brush + (grain - 0.5) * 12,
				col[1] + brush + (grain - 0.5) * 12,
				col[2] + brush + (grain - 0.5) * 12
			];

			// End bevel worn highlights & dark lip ink
			const nearBot = Math.abs(yF - bevelF);
			const nearTop = Math.abs(yF - (1 - bevelF));
			if (nearBot < 0.018 || nearTop < 0.018) col = mixRgb(col, METAL_LIGHT, 0.55);
			if (yF < 0.01 || yF > 0.99) col = mixRgb(col, INK, 0.5);

			// 8-fold radial dash-slot factor: bridges every 45 deg (0, 45, 90, ...), recessed slots between
			const sector = (((u * 8) % 1) + 1) % 1;
			const inSlot = sector > 0.14 && sector < 0.86;
			const nearSlotEdge = Math.abs(sector - 0.14) < 0.04 || Math.abs(sector - 0.86) < 0.04;

			// Lower & upper circumferential grooved bands
			for (const [g0, g1, isUpper] of [
				[fLow0, fLow1, false] as const,
				[fHi0, fHi1, true] as const
			]) {
				const lipLo = g0 - grooveWallF;
				const lipHi = g1 + grooveWallF;
				// Worn edge catch right outside the groove shoulders
				if (Math.abs(yF - lipLo) < 0.014 || Math.abs(yF - lipHi) < 0.014) {
					col = mixRgb(col, METAL_LIGHT, 0.6);
				}
				if (yF >= lipLo && yF <= lipHi) {
					if (yF >= g0 && yF <= g1) {
						// Groove floor: darker for upper groove so spent canisters read unmistakable & dark
						const base = isUpper ? GROOVE_DARK : GROOVE;
						col = inSlot ? mixRgb(base, INK, 0.55) : mixRgb(base, METAL, 0.25);
						if (nearSlotEdge) col = mixRgb(col, INK, 0.7);
					} else {
						// Sloped groove walls: AO shadow + crisp ink crease
						col = mixRgb(GROOVE, INK, 0.45);
					}
					// Crisp ink crease right along groove floor boundaries
					if (Math.abs(yF - g0) < 0.008 || Math.abs(yF - g1) < 0.008) {
						col = mixRgb(col, INK, 0.82);
					}
				}
			}

			put(px, py, col);
		}
	}

	// 2. Glowing upper band strip (y = 120..135, padded around BAND_Y0..BAND_Y1)
	for (let py = 120; py < 136; py++) {
		const bf = clamp01((BAND_Y1 - py) / (BAND_Y1 - BAND_Y0));
		const core = Math.exp(-(((bf - 0.5) / 0.36) ** 2));
		for (let px = 0; px < SHEET; px++) {
			const u = px / SHEET;
			const sector = (((u * 8) % 1) + 1) % 1;
			// 8 subtle vertical bridge ribs matching the drum's 8 groove bridges
			const bridge = sector < 0.08 || sector > 0.92 ? 1 : 0;
			let col = mixRgb(BAND_PINK, BAND_CORE, core * 0.8);
			if (bridge) col = mixRgb(col, BAND_RIB, 0.35);
			if (bf < 0.08 || bf > 0.92) col = mixRgb(col, BAND_RIB, 0.45);
			put(px, py, col);
		}
	}

	// 3. Flat end caps (rows 136..255): left = Top (+Y studded strip), right = Bottom (-Y crescent)
	const rRef = m.rCap;
	for (let py = 136; py < SHEET; py++) {
		for (let px = 0; px < SHEET; px++) {
			if (px < 128) {
				// Top end cap (+Y): dull metal + dark tapered strip + 2 round studs/dials
				const lu = ((px - TOP_CAP.cx) / TOP_CAP.r) * rRef;
				const lv = -((py - TOP_CAP.cy) / TOP_CAP.r) * rRef;
				const r = Math.hypot(lu, lv);
				const n = fbm(px * 0.08, py * 0.08);
				const ringGrain = Math.sin(r * 5.2) * 5;
				let col: Rgb = mixRgb(METAL, METAL_GRIME, clamp01((n - 0.35) * 0.75));
				col = [col[0] + ringGrain, col[1] + ringGrain, col[2] + ringGrain];

				// Outer rim wear & ink ring
				if (Math.abs(r - rRef * 0.94) < 0.55) col = mixRgb(col, METAL_LIGHT, 0.55);
				if (r > rRef * 0.97) col = mixRgb(col, INK, 0.7);

				// Tapered dark strip from -u rim to rounded inner end at u = +1.5
				const tStrip = clamp01((lu - -9.0) / 10.5);
				const halfW = mix(2.55, 1.55, tStrip);
				const inStraight = lu <= 0.1 && Math.abs(lv) <= halfW;
				const inTip = lu > 0.1 && Math.hypot(lu - 0.1, lv) <= 1.62;
				const distStrip = lu <= 0.1 ? Math.abs(lv) - halfW : Math.hypot(lu - 0.1, lv) - 1.62;
				if (inStraight || inTip) {
					col = mixRgb(STRIP, INK, clamp01(0.25 + (n - 0.4) * 0.3));
					if (distStrip > -0.35) col = mixRgb(col, INK, 0.85);
				} else if (distStrip > 0 && distStrip < 0.38) {
					col = mixRgb(col, METAL_LIGHT, 0.5);
				}

				// Two circular studs/dials inside the dark strip
				for (const stud of [m.studLarge, m.studSmall]) {
					const d = Math.hypot(lu - stud.u, lv - stud.v);
					if (d <= stud.r * 1.06) {
						if (d > stud.r * 0.92) col = INK;
						else if (d > stud.r * 0.68) col = mixRgb(STUD_RIM, METAL_LIGHT, 0.35);
						else {
							col = STUD_FACE;
							// Subtle dial needle + center dot as sculpted in the STL
							const dx = lu - stud.u;
							const dy = lv - stud.v;
							const needle = Math.abs(dy - dx * 0.45) < 0.22 && dx > 0 && d < stud.r * 0.62;
							if (d < stud.r * 0.22 || needle) col = METAL_LIGHT;
						}
					}
				}
				put(px, py, col);
			} else {
				// Bottom end cap (-Y): dull metal + curved recessed C-shaped crescent groove
				const lu = ((px - BOT_CAP.cx) / BOT_CAP.r) * rRef;
				const lv = -((py - BOT_CAP.cy) / BOT_CAP.r) * rRef;
				const r = Math.hypot(lu, lv);
				const ang = Math.atan2(lv, lu);
				const n = fbm(px * 0.08 + 9, py * 0.08 + 9);
				const ringGrain = Math.sin(r * 5.2) * 5;
				let col: Rgb = mixRgb(METAL, METAL_GRIME, clamp01((n - 0.35) * 0.75));
				col = [col[0] + ringGrain, col[1] + ringGrain, col[2] + ringGrain];

				if (Math.abs(r - rRef * 0.94) < 0.55) col = mixRgb(col, METAL_LIGHT, 0.55);
				if (r > rRef * 0.97) col = mixRgb(col, INK, 0.7);

				// Crescent groove matching the STL (+Y end): arc around r = 6.9, ~110 deg sweep
				const rMid = (m.crescent.rIn + m.crescent.rOut) / 2;
				const rHalf = (m.crescent.rOut - m.crescent.rIn) / 2;
				const a0 = (-165 * Math.PI) / 180;
				const a1 = (-55 * Math.PI) / 180;
				let dCres: number;
				if (ang >= a0 && ang <= a1) {
					dCres = Math.abs(r - rMid) - rHalf;
				} else {
					const e0 = Math.hypot(lu - rMid * Math.cos(a0), lv - rMid * Math.sin(a0));
					const e1 = Math.hypot(lu - rMid * Math.cos(a1), lv - rMid * Math.sin(a1));
					dCres = Math.min(e0, e1) - rHalf;
				}
				if (dCres < 0) {
					const depth = clamp01(-dCres / rHalf);
					col = mixRgb(GROOVE, STRIP, depth * 0.65);
					if (dCres > -0.26) col = mixRgb(col, INK, 0.72);
				} else if (dCres < 0.38) {
					col = mixRgb(col, METAL_LIGHT, 0.5);
				}
				put(px, py, col);
			}
		}
	}

	return sharp(raw, { raw: { width: SHEET, height: SHEET, channels: 3 } })
		.png()
		.toBuffer();
}

async function main() {
	const [src, outDir] = process.argv.slice(2);
	if (!src || !outDir) {
		console.error('usage: npx tsx tools/assets/canister.ts <Protoculture battery.stl> <out dir>');
		process.exit(2);
	}
	const stl = readBinaryStl(await readFile(src));
	const metrics = measureDrum(stl);
	const built = buildGeometry(metrics);
	const sheetPng = await paintAtlas(metrics, built);

	const doc = new Document();
	doc.getRoot().getAsset().generator = 'tools/assets/canister.ts';
	const buffer = doc.createBuffer();
	const texture = doc.createTexture('Canister').setImage(sheetPng).setMimeType('image/png');

	const matBody = doc
		.createMaterial('Canister')
		.setBaseColorTexture(texture)
		.setMetallicFactor(0)
		.setRoughnessFactor(0.6);
	const matBand = doc
		.createMaterial('CanisterBand')
		.setBaseColorTexture(texture)
		.setMetallicFactor(0)
		.setRoughnessFactor(0.4);

	const toPrimitive = (b: MeshBuilder, mat: typeof matBody) =>
		doc
			.createPrimitive()
			.setMaterial(mat)
			.setAttribute(
				'POSITION',
				doc.createAccessor().setType('VEC3').setArray(new Float32Array(b.pos)).setBuffer(buffer)
			)
			.setAttribute(
				'NORMAL',
				doc.createAccessor().setType('VEC3').setArray(new Float32Array(b.nrm)).setBuffer(buffer)
			)
			.setAttribute(
				'TEXCOORD_0',
				doc.createAccessor().setType('VEC2').setArray(new Float32Array(b.uv)).setBuffer(buffer)
			)
			.setIndices(
				doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(b.idx)).setBuffer(buffer)
			);

	const mesh = doc
		.createMesh('Canister')
		.addPrimitive(toPrimitive(built.body, matBody))
		.addPrimitive(toPrimitive(built.band, matBand));
	const node = doc.createNode('Canister').setMesh(mesh);
	doc.createScene('Scene').addChild(node);

	await mkdir(outDir, { recursive: true });
	const outPath = join(outDir, 'canister.glb');
	const glb = await new NodeIO().writeBinary(doc);
	await writeFile(outPath, glb);

	const bodyTris = built.body.idx.length / 3;
	const bandTris = built.band.idx.length / 3;
	console.log(
		`canister: ${(HEIGHT * 100).toFixed(1)} cm high, ${(built.diameter * 100).toFixed(2)} cm across; ` +
			`${bodyTris} body + ${bandTris} band = ${bodyTris + bandTris} triangles, ` +
			`band at ${(built.bandMidY * 100).toFixed(2)} cm (${(built.bandHeight * 100).toFixed(2)} cm tall), ` +
			`${glb.byteLength} bytes -> ${outPath}`
	);
}

await main();
