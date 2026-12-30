import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, type Document, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { describe, expect, it } from 'vitest';
import { Breakables, breakKindOf, CAR_PROOF, writeBroken } from '../../src/core/city/breakables';
import { legsBody } from '../../src/core/city/breakThrough';
import type { Placement } from '../../src/core/city/dressing';
import {
	ITEM_POSTS,
	ITEM_SIZES,
	itemSize,
	postAt,
	PROCEDURAL_ITEMS,
	type ItemRef
} from '../../src/core/city/kits';
import { citySim, type CitySim } from '../../src/core/city/simCity';
import { simFootWorld } from '../../src/core/city/simFoot';
import { box, type Box } from '../../src/core/collision/proxy';
import { defaultGrazeTuning } from '../../src/core/collision/graze';
import { boardCar, DRIVE, drivableCars, STILL, stepDrive } from '../../src/core/drive/drive';
import { STEP_MS } from '../../src/core/loop';
import { rotateVector } from '../../src/core/math';
import { createPilot, PILOT, stepPilot } from '../../src/core/onfoot/pilot';
import type { FootWorld } from '../../src/core/onfoot/world';
import { unseal } from '../../src/core/sealed';
import { cityWorld, postsByBox } from '../../src/core/world/city';
import type { CityLayout } from '../../src/core/city/layout';
import { lampGeometry } from '../../src/render/city/build';
import { drawnPositions, placementMatrix } from '../../src/render/city/kitFrame';

const PUBLIC = resolve(fileURLToPath(import.meta.url), '../../../public/assets');

const POLE_ITEMS: readonly ItemRef[] = [
	...(Object.keys(ITEM_SIZES) as ItemRef[]),
	...(Object.keys(PROCEDURAL_ITEMS) as ItemRef[])
].filter((i) => !i.includes('.') && breakKindOf(i) === 'pole');

const docs = new Map<string, Promise<Document>>();
async function openDoc(kit: string): Promise<Document> {
	if (!docs.has(kit)) {
		docs.set(
			kit,
			(async () => {
				const io = new NodeIO()
					.registerExtensions(ALL_EXTENSIONS)
					.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
				const sealed = join(PUBLIC, 'sealed', kit, 'model.bin');
				const glb = existsSync(sealed)
					? await unseal(new Uint8Array(readFileSync(sealed)), kit)
					: new Uint8Array(readFileSync(join(PUBLIC, 'kits', kit, 'scene.glb')));
				return io.readBinary(glb);
			})()
		);
	}
	return docs.get(kit)!;
}

/** Local drawn triangles for `item` (x negated for baked glTF kits, Babylon frame for procedural). */
const localTris = new Map<ItemRef, Promise<Float32Array>>();
function drawnTrisOf(item: ItemRef): Promise<Float32Array> {
	if (!localTris.has(item)) {
		localTris.set(
			item,
			(async () => {
				if (item === 'street/lamp') {
					const g = lampGeometry();
					const out = new Float32Array(g.indices.length * 3);
					for (let i = 0; i < g.indices.length; i++) {
						const v = g.indices[i]!;
						out[i * 3] = g.positions[v * 3]!;
						out[i * 3 + 1] = g.positions[v * 3 + 1]!;
						out[i * 3 + 2] = g.positions[v * 3 + 2]!;
					}
					return out;
				}
				const [kit, id] = item.split('/') as [string, string];
				const doc = await openDoc(kit);
				const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
				const top = scene.listChildren().find((n) => n.getName() === id);
				if (!top) throw new Error(`missing ${item}`);
				const tris: number[] = [];
				const walk = (n: Node) => {
					const mesh = n.getMesh();
					if (mesh) {
						const w = n.getWorldMatrix();
						for (const p of mesh.listPrimitives()) {
							if (p.getMode() !== 4) continue;
							const pos = p.getAttribute('POSITION')!;
							const idx = p.getIndices();
							const count = idx ? idx.getCount() : pos.getCount();
							const v = [0, 0, 0];
							for (let i = 0; i < count; i++) {
								pos.getElement(idx ? idx.getScalar(i) : i, v);
								tris.push(
									w[0] * v[0]! + w[4] * v[1]! + w[8] * v[2]! + w[12],
									w[1] * v[0]! + w[5] * v[1]! + w[9] * v[2]! + w[13],
									w[2] * v[0]! + w[6] * v[1]! + w[10] * v[2]! + w[14]
								);
							}
						}
					}
					for (const c of n.listChildren()) walk(c);
				};
				walk(top);
				return drawnPositions(tris);
			})()
		);
	}
	return localTris.get(item)!;
}

/** Places local drawn triangles in the world with the renderer's own `placementMatrix`. */
function worldTris(local: Float32Array, p: Placement): Float32Array {
	const m = new Float32Array(16);
	placementMatrix(m, 0, p);
	return posed(local, m);
}

/** Local drawn triangles through an instance matrix. */
function posed(local: Float32Array, m: Float32Array): Float32Array {
	const out = new Float32Array(local.length);
	for (let i = 0; i < local.length; i += 3) {
		const x = local[i]!,
			y = local[i + 1]!,
			z = local[i + 2]!;
		out[i] = x * m[0]! + y * m[4]! + z * m[8]! + m[12]!;
		out[i + 1] = x * m[1]! + y * m[5]! + z * m[9]! + m[13]!;
		out[i + 2] = x * m[2]! + y * m[6]! + z * m[10]! + m[14]!;
	}
	return out;
}

interface PlanBounds {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

/** Horizontal slice of a triangle mesh at `yPlane`. */
function sliceAtY(tris: Float32Array, yPlane: number): PlanBounds | null {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	let hits = 0;
	for (let i = 0; i < tris.length; i += 9) {
		const pts = [
			[tris[i]!, tris[i + 1]!, tris[i + 2]!],
			[tris[i + 3]!, tris[i + 4]!, tris[i + 5]!],
			[tris[i + 6]!, tris[i + 7]!, tris[i + 8]!]
		] as const;
		const edges = [
			[pts[0], pts[1]],
			[pts[1], pts[2]],
			[pts[2], pts[0]]
		] as const;
		for (const [a, b] of edges) {
			const ya = a[1] - yPlane,
				yb = b[1] - yPlane;
			if ((ya <= 0 && yb >= 0) || (ya >= 0 && yb <= 0)) {
				const denom = b[1] - a[1];
				if (Math.abs(denom) < 1e-9) {
					if (Math.abs(ya) < 1e-6) {
						x0 = Math.min(x0, a[0], b[0]);
						x1 = Math.max(x1, a[0], b[0]);
						z0 = Math.min(z0, a[2], b[2]);
						z1 = Math.max(z1, a[2], b[2]);
						hits++;
					}
				} else {
					const t = (yPlane - a[1]) / denom;
					const x = a[0] + (b[0] - a[0]) * t;
					const z = a[2] + (b[2] - a[2]) * t;
					x0 = Math.min(x0, x);
					x1 = Math.max(x1, x);
					z0 = Math.min(z0, z);
					z1 = Math.max(z1, z);
					hits++;
				}
			}
		}
	}
	return hits ? { x0, x1, z0, z1 } : null;
}

/** Plan bounds of a mesh across a vertical band `[yLo, yHi]`. */
function bandBounds(tris: Float32Array, yLo: number, yHi: number): PlanBounds | null {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	let hits = 0;
	for (let k = 0; k <= 8; k++) {
		const s = sliceAtY(tris, yLo + ((yHi - yLo) * k) / 8);
		if (!s) continue;
		x0 = Math.min(x0, s.x0);
		x1 = Math.max(x1, s.x1);
		z0 = Math.min(z0, s.z0);
		z1 = Math.max(z1, s.z1);
		hits++;
	}
	return hits ? { x0, x1, z0, z1 } : null;
}

/** World AABB on plan of an oriented `Box`. */
function boxPlan(b: Box): PlanBounds {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (const sx of [-1, 1])
		for (const sz of [-1, 1]) {
			const v = rotateVector(b.orientation, { x: sx * b.half.x, y: 0, z: sz * b.half.z });
			x0 = Math.min(x0, b.center.x + v.x);
			x1 = Math.max(x1, b.center.x + v.x);
			z0 = Math.min(z0, b.center.z + v.z);
			z1 = Math.max(z1, b.center.z + v.z);
		}
	return { x0, x1, z0, z1 };
}

/** Walks `stepPilot` from `start` along `facing` for `ms` in `world`, returning distance advanced along `facing`. */
function jogLine(
	world: Pick<FootWorld, 'near'>,
	start: { x: number; y: number; z: number },
	facing: number,
	ms = 1200
): number {
	let pilot = createPilot(start, facing);
	const go = { forward: 1, right: 0, turn: 0, tilt: 0, sprint: false };
	for (let t = 0; t < ms; t += STEP_MS) {
		const p = pilot.position;
		pilot = stepPilot(
			pilot,
			go,
			STEP_MS,
			PILOT,
			world.near(p.x, p.z, 3, p.y - 1, p.y + PILOT.height + 1)
		).pilot;
	}
	const fx = Math.sin(facing),
		fz = Math.cos(facing);
	return (pilot.position.x - start.x) * fx + (pilot.position.z - start.z) * fz;
}

describe('pole-kind collision boxes match their drawn shafts (#3965)', () => {
	it('holds every tall pole box to its drawn mesh at human height (0.1–1.8 m), at every facing', async () => {
		const bad: string[] = [];
		const yaws = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
		for (const item of POLE_ITEMS) {
			if (!CAR_PROOF.has(item)) continue;
			const local = await drawnTrisOf(item);
			for (const yaw of yaws) {
				const p: Placement = { item, x: 10, y: 0, z: -20, yaw, scale: 1, prop: -1 };
				const b = [...postsByBox([p]).keys()][0]!;
				const got = boxPlan(b);
				const want = bandBounds(worldTris(local, p), 0.1, 1.8)!;
				expect(want, `${item} band at 0.1–1.8 m`).not.toBeNull();
				for (const k of ['x0', 'x1', 'z0', 'z1'] as const)
					if (Math.abs(got[k] - want[k]) > 0.02)
						bad.push(
							`${item} yaw=${yaw.toFixed(2)} ${k}: box=${got[k].toFixed(3)} mesh=${want[k].toFixed(3)}`
						);
			}
		}
		expect(bad).toEqual([]);
	});

	it('keeps every other pole-kind box on its drawn mesh and no fatter than it', async () => {
		const bad: string[] = [];
		for (const item of POLE_ITEMS) {
			if (CAR_PROOF.has(item)) continue;
			const local = await drawnTrisOf(item);
			const [, h] = itemSize(item);
			for (const yaw of [0, Math.PI / 2, Math.PI]) {
				const p: Placement = { item, x: 10, y: 0, z: -20, yaw, scale: 1, prop: -1 };
				const b = [...postsByBox([p]).keys()][0]!;
				const got = boxPlan(b);
				const want = bandBounds(
					worldTris(local, p),
					Math.min(0.1, h * 0.1),
					Math.min(1.8, h * 0.9)
				)!;
				expect(want, `${item} band`).not.toBeNull();
				const overlaps =
					got.x0 <= want.x1 && got.x1 >= want.x0 && got.z0 <= want.z1 && got.z1 >= want.z0;
				if (!overlaps) bad.push(`${item} yaw=${yaw.toFixed(2)}: box misses drawn mesh`);
				const gotMax = Math.max(got.x1 - got.x0, got.z1 - got.z0) / 2;
				const wantMax = Math.max(want.x1 - want.x0, want.z1 - want.z0) / 2;
				if (gotMax > wantMax + 0.15)
					bad.push(
						`${item} yaw=${yaw.toFixed(2)}: box half=${gotMax.toFixed(3)} > mesh=${wantMax.toFixed(3)}`
					);
			}
		}
		expect(bad).toEqual([]);
	});

	it('rests the drawn base of every felled post where it stood, on the street (#4000)', async () => {
		const bad: string[] = [];
		for (const item of Object.keys(ITEM_POSTS) as ItemRef[]) {
			const local = await drawnTrisOf(item);
			// The base: every drawn corner in the lowest 0.15 m.
			const corners: number[] = [];
			for (let i = 0; i < local.length; i += 3)
				if (local[i + 1]! < 0.15) corners.push(local[i]!, local[i + 1]!, local[i + 2]!);
			expect(corners.length, item).toBeGreaterThan(0);
			const base = new Float32Array(corners);
			for (const yaw of [0, Math.PI / 2, Math.PI]) {
				const p: Placement = { item, x: 10, y: 0, z: -20, yaw, scale: 1, prop: -1 };
				const stood = postAt(p);
				for (let side = 0; side < 8; side++) {
					const a = (side / 8) * Math.PI * 2;
					const b = new Breakables([p], { lowPower: false });
					b.hit('stomp', { x: stood.x + Math.sin(a) * 3, y: 0, z: stood.z + Math.cos(a) * 3 }, 0);
					const s = b.stateOf(p)!;
					const m = new Float32Array(16);
					expect(writeBroken(m, 0, p, s, s.at + s.durMs * 2)).toBe(true);
					const at = posed(base, m);
					const mid = [0, 1, 2].map((k) => {
						const v = at.filter((_, i) => i % 3 === k);
						return (
							(v.reduce((lo, x) => Math.min(lo, x)) + v.reduce((hi, x) => Math.max(hi, x))) / 2
						);
					});
					const off = Math.hypot(mid[0]! - stood.x, mid[2]! - stood.z);
					if (Math.abs(mid[1]!) > 0.2 || off > 0.5)
						bad.push(
							`${item} yaw=${yaw.toFixed(2)} side ${side}: ${mid[1]!.toFixed(2)} up, ${off.toFixed(2)} off`
						);
				}
			}
		}
		expect(bad).toEqual([]);
	});

	it('rcprops/lamp at yaw π: stops stepPilot on the drawn shaft, passes freely through the empty origin', () => {
		const lamp: Placement = {
			item: 'rcprops/lamp',
			x: 0,
			y: 0,
			z: 0,
			yaw: Math.PI,
			scale: 1,
			prop: -1
		};
		const empty = {
			seed: 0,
			buildings: [],
			streets: [],
			open: [],
			props: [],
			bridges: [],
			highway: null,
			gantries: [],
			signs: [],
			awnings: []
		} as unknown as CityLayout;
		const world = cityWorld(empty, {
			placements: [lamp],
			holdDress: false,
			endDoors: false,
			masts: false
		});
		const foot = simFootWorld({ layout: empty, world } as unknown as CitySim, '', false);
		// At yaw π, the drawn shaft sits at z ≈ -1.093 and the origin z = 0 is empty air.
		// Jog along +x from x = -3 toward x = +3: stopped before x = 0 on z = -1.093, clear on z = 0.
		const throughShaft = jogLine(foot, { x: -3, y: 0, z: -1.093 }, Math.PI / 2);
		const throughOrigin = jogLine(foot, { x: -3, y: 0, z: 0 }, Math.PI / 2);
		expect(throughShaft).toBeLessThan(3);
		expect(throughOrigin).toBeGreaterThan(5);
	});

	it('default Macross City seed 5: downtown rcprops/lamp stops the pilot on its drawn shaft, not its empty origin', async () => {
		const sim = citySim('', 5, { lowPower: false, graze: defaultGrazeTuning });
		const foot = simFootWorld(sim, '', false);
		const local = await drawnTrisOf('rcprops/lamp');
		const lamps = sim.dressing.filter((p) => p.item === 'rcprops/lamp');
		expect(lamps.length).toBeGreaterThan(100);

		let checkedShaft = 0,
			stoppedOnShaft = 0,
			checkedOrigin = 0,
			passedOrigin = 0;
		// Sample downtown lamps where neither the shaft kerb line nor the origin line has another obstacle.
		for (const lamp of lamps) {
			if (checkedShaft >= 25 && checkedOrigin >= 25) break;
			const slice = sliceAtY(worldTris(local, lamp), lamp.y + 1.0);
			if (!slice) continue;
			const sx = (slice.x0 + slice.x1) / 2,
				sz = (slice.z0 + slice.z1) / 2;
			// Walk parallel to the kerb (perpendicular to the offset from origin to shaft).
			const ox = sx - lamp.x,
				oz = sz - lamp.z;
			const olen = Math.hypot(ox, oz);
			if (olen < 0.5) continue;
			const tx = -oz / olen,
				tz = ox / olen;
			const facing = Math.atan2(tx, tz);
			const clearAround = (cx: number, cz: number) => {
				const near = foot.near(cx, cz, 2.5, lamp.y + 0.3, lamp.y + PILOT.height);
				// Only count spots where at most the one lamp's box stands near this line.
				return near.length <= 1;
			};
			if (checkedShaft < 25 && clearAround(sx, sz)) {
				checkedShaft++;
				const dist = jogLine(foot, { x: sx - tx * 2.5, y: lamp.y, z: sz - tz * 2.5 }, facing, 1000);
				if (dist < 2.4) stoppedOnShaft++;
			}
			if (checkedOrigin < 25 && clearAround(lamp.x, lamp.z)) {
				checkedOrigin++;
				const dist = jogLine(
					foot,
					{ x: lamp.x - tx * 2.5, y: lamp.y, z: lamp.z - tz * 2.5 },
					facing,
					1000
				);
				if (dist > 3.5) passedOrigin++;
			}
		}
		expect(checkedShaft).toBeGreaterThanOrEqual(10);
		expect(checkedOrigin).toBeGreaterThanOrEqual(10);
		expect(stoppedOnShaft).toBe(checkedShaft);
		expect(passedOrigin).toBe(checkedOrigin);
	});

	it('sibling paths: driven car and Veritech/rounds meet rcprops/lamp at its shaft, not its empty origin', () => {
		const lamp: Placement = {
			item: 'rcprops/lamp',
			x: 0,
			y: 0,
			z: 0,
			yaw: Math.PI,
			scale: 1,
			prop: -1
		};
		const floor = box({ x: 0, y: -1, z: 0 }, { x: 200, y: 1, z: 200 });
		const [lampBox] = [...postsByBox([lamp]).keys()];
		const driveWorld = { near: () => [floor, lampBox!] };
		const cars = drivableCars([
			{ ...lamp, item: 'rivercars/hatch', x: -8, z: 0, yaw: Math.PI / 2 }
		]);
		const driveLine = (z: number) => {
			let d = {
				...boardCar({ car: cars[0]!, runs: true }, []),
				x: -8,
				z,
				heading: Math.PI / 2,
				vx: 14,
				vz: 0
			};
			for (let i = 0; i < 60; i++)
				d = stepDrive(d, cars[0]!, STILL, driveWorld, STEP_MS, DRIVE).drive;
			return d.x;
		};
		// Driven car: stopped on the line through the shaft (z = -1.093), passes through the origin
		// shifted to z = 0.4 so the car's 1.04 m half-width clears the pedestal at z = -0.80 while
		// still hitting the old box at z = 0.
		expect(driveLine(-1.093)).toBeLessThan(0);
		expect(driveLine(0.4)).toBeGreaterThan(2);

		// Veritech (Breakables.crossed) and rounds (Breakables.near('round', ...)).
		const breaks = new Breakables([lamp], { lowPower: false });
		const legs = legsBody(4);
		// Passing at z = -2.8 is 1.71 m from the shaft (within 2 + 0.29), 2.8 m from the empty origin.
		expect(breaks.crossed({ x: -10, y: 4, z: -2.8 }, { x: 10, y: 4, z: -2.8 }, legs)).toEqual([
			lamp
		]);
		// Passing at z = +1.8 is 2.89 m from the shaft (outside 2 + 0.29), 1.8 m from the empty origin.
		expect(breaks.crossed({ x: -10, y: 4, z: 1.8 }, { x: 10, y: 4, z: 1.8 }, legs)).toEqual([]);
		// Round landing 0.4 m past the shaft hits; landing 0.9 m past the empty origin (2 m from shaft) misses.
		expect(breaks.near('round', { x: 0, y: 1, z: -1.5 }).map((h) => h.placement)).toEqual([lamp]);
		expect(breaks.near('round', { x: 0, y: 1, z: 0.9 })).toEqual([]);

		// Utility pole: round 1.3 m off misses its 0.2 m shaft (old 0.78 m box caught up to 1.68 m).
		const pole: Placement = { item: 'jsprops/pole', x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 };
		const poleBreaks = new Breakables([pole], { lowPower: false });
		expect(poleBreaks.near('round', { x: 1.3, y: 1, z: 0 })).toEqual([]);
		expect(poleBreaks.near('round', { x: 0.5, y: 1, z: 0 }).map((h) => h.placement)).toEqual([
			pole
		]);
	});
});
