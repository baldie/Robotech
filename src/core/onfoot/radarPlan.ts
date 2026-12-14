/**
 * The enlarged radar's map (#1236). David, 2026-12-13: "maybe even showing
 * silhouettes of the street and building footprints under the radar". While
 * the suit's radar button is held (./suitRadar), the scope draws the streets
 * and the buildings' footprints faintly under its marks, heading-up, at the
 * marks' own scale: in scope radii, as `Contact.right` and `ahead` are
 * (./radar).
 *
 * Read from the city's layout alone: the grid's streets and the off-grid ways
 * (core/city/ways) as their carriageways, kerb to kerb, and each standing
 * building's parts as rectangles. A fallen building is not in `standing`
 * (onfoot/world `at` leaves the rubble out). Kept apart from ./radar so the
 * HUD's import of the radar does not pull the city's code into the boot: the
 * biome hands this in (render/city/biome).
 *
 * Standard: David kept the streets and buildings, 2026-12-13 (#1302).
 * `?radarmap=off` is a URL-only debug switch for the enlarged radar without
 * it. `view`: drawn only.
 */
import type { CityLayout } from '../city/layout';
import { band, segments } from '../city/ways';

/** A polygon on the scope, in scope radii: to the right and ahead of the pilot. */
export type PlanPoly = readonly (readonly [right: number, ahead: number])[];

export interface RadarPlan {
	/** The carriageways near enough to show. */
	readonly streets: readonly PlanPoly[];
	/** The standing buildings' parts near enough to show. */
	readonly buildings: readonly PlanPoly[];
}

/** The map under the scope at `at`, looking along `yaw`, out to `range` metres. */
export type RadarPlanner = (
	at: { readonly x: number; readonly z: number },
	yaw: number,
	range: number
) => RadarPlan;

type XZ = readonly [number, number];

interface Shape {
	readonly poly: readonly XZ[];
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
}

function shape(poly: readonly XZ[]): Shape {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (const [x, z] of poly) {
		x0 = Math.min(x0, x);
		x1 = Math.max(x1, x);
		z0 = Math.min(z0, z);
		z1 = Math.max(z1, z);
	}
	return { poly, x0, x1, z0, z1 };
}

const rect = (r: { x0: number; x1: number; z0: number; z1: number }): XZ[] => [
	[r.x0, r.z0],
	[r.x1, r.z0],
	[r.x1, r.z1],
	[r.x0, r.z1]
];

/** Every carriageway of the layout on plan, kerb to kerb: the grid's streets, then the ways. */
export function streetShapes(layout: CityLayout): readonly Shape[] {
	const out: Shape[] = [];
	for (const s of layout.streets) {
		const h = s.width / 2;
		out.push(
			shape(
				rect(
					s.axis === 'x'
						? { x0: s.from, x1: s.to, z0: s.at - h, z1: s.at + h }
						: { x0: s.at - h, x1: s.at + h, z0: s.from, z1: s.to }
				)
			)
		);
	}
	for (const way of layout.ways ?? [])
		for (const seg of segments(way)) out.push(shape(band(seg, way.width / 2, 0, seg.length)));
	return out;
}

/**
 * The planner for `layout`. `standing` names the buildings whose lot comes
 * within `margin` of (x, z) and still stands (onfoot/world `at`).
 */
export function createRadarPlanner(
	layout: CityLayout,
	standing: (x: number, z: number, margin: number) => readonly number[]
): RadarPlanner {
	const streets = streetShapes(layout);
	return (at, yaw, range) => {
		const fwdX = Math.sin(yaw),
			fwdZ = Math.cos(yaw);
		const k = 1 / Math.max(1e-6, range);
		const on = (poly: readonly XZ[]): PlanPoly =>
			poly.map(([x, z]) => {
				const dx = x - at.x,
					dz = z - at.z;
				return [(dx * fwdZ - dz * fwdX) * k, (dx * fwdX + dz * fwdZ) * k] as const;
			});
		/** Some of it within `range` of the pilot (its bounds, which is near enough). */
		const near = (s: { x0: number; x1: number; z0: number; z1: number }) =>
			Math.hypot(Math.max(s.x0 - at.x, 0, at.x - s.x1), Math.max(s.z0 - at.z, 0, at.z - s.z1)) <=
			range;
		const buildings: PlanPoly[] = [];
		for (const id of standing(at.x, at.z, range)) {
			const b = layout.buildings[id];
			if (!b) continue;
			for (const part of b.parts) if (near(part)) buildings.push(on(rect(part)));
		}
		return { streets: streets.filter(near).map((s) => on(s.poly)), buildings };
	};
}

// `view`: drawn only. `?radarmap=off` is the URL-only debug switch (#1302).
/** The enlarged radar's map (#1236): standard (#1302); `?radarmap=off` takes it away. */
export function pickRadarMap(search: string): boolean {
	const raw = new URLSearchParams(search).get('radarmap')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
