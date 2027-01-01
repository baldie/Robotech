/**
 * The wrecked grey Alpha Fighter (#3444): one per Earth town, buried nose-first
 * in a dirt and rock mound out in the ruins, in a different place each run and
 * never on the opening ride's path from the mesa so the player finds it themselves.
 *
 * It is a wreck and only a wreck (nobody flies it, repairs it or enters it); its
 * cockpit is under the ground (Decision 0023), and only the half above ground is
 * drawn (`salvage/alpha-wreck`). Its open aft maintenance bay holds an `alpha`
 * salvage point (`salvage/alpha-core`).
 *
 * Engine-free, on its own seeded stream so nothing else in the town moves.
 */
import { seeded } from '../breach/random';
import type { Placement } from '../city/dressing';
import { groundTop } from '../city/ground';
import { SIDEWALK, type CityLayout, type Rect } from '../city/layout';
import { reachOf } from '../collision/reach';
import { atHangar } from './alphaHangar';
import { atFlowers } from './flowers';
import { atHive } from './hive';
import { atGarage, toRect } from './garage';
import { middleOf } from './homeBlocks';
import { outwards } from './land';
import { atMesa } from './mesa';
import { atOfficeStair } from './officeStair';
import { RUIN_BOUNDS } from './ruinBlocks';
import { SALVAGE_MOUNTS } from './salvageKit';
import { atTruck } from './trucks';

export interface AlphaWreck {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Heading (radians, 0 = +z): the open aft maintenance bay faces this way. */
	readonly yaw: number;
}

const ALPHA = {
	/** Minimum clearance radius from buildings, streets, trucks, garages, flowers, land mounds and ground props (m). */
	radius: 5.4,
	/** Ruins ring distance bounds (`outwards`, m). */
	ringMin: 195,
	ringMax: 305,
	/** Never in the opening ride's western approach corridor (x < westX and |z| < westZ). */
	westX: -150,
	westZ: 90
} as const;

/** Whether `(x, z)` lies on or beside the opening ride's path from the mesa into town. */
export function onOpeningApproach(x: number, z: number): boolean {
	return x < ALPHA.westX && Math.abs(z) < ALPHA.westZ;
}

/** Places one wrecked grey Alpha Fighter out in the ruins of `layout`, clear of everything else. */
export function layAlphaWreck(layout: CityLayout): AlphaWreck {
	const rnd = seeded((layout.seed ^ 0x3444_a1f) >>> 0);
	const sides = layout.streets.filter((s) => s.axis === 'z');
	const middle: Rect | null = sides.length >= 2 ? middleOf(sides) : null;
	const ok = (x: number, z: number, yaw: number): boolean => {
		if (onOpeningApproach(x, z)) return false;
		const d = outwards(x, z);
		if (d < ALPHA.ringMin || d > ALPHA.ringMax) return false;
		if (
			middle &&
			x > middle.x0 - ALPHA.radius &&
			x < middle.x1 + ALPHA.radius &&
			z > middle.z0 - ALPHA.radius &&
			z < middle.z1 + ALPHA.radius
		)
			return false;
		if (atMesa(x, z, ALPHA.radius + 8)) return false;
		if (atHive(layout.hive, x, z, ALPHA.radius + 4)) return false;
		if (
			layout.streets.some((s) => {
				const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
				const by = Math.abs(across - s.at) - s.width / 2 - SIDEWALK;
				return by < ALPHA.radius && along > s.from - ALPHA.radius && along < s.to + ALPHA.radius;
			})
		)
			return false;
		if (layout.buildings.some((b) => toRect(b.lot, x, z) < ALPHA.radius + 1.5)) return false;
		if (atGarage(layout.garages, x, z, ALPHA.radius + 1.5)) return false;
		if (atTruck(layout.trucks, x, z, ALPHA.radius + 2)) return false;
		if (atHangar(layout.hangar, x, z, ALPHA.radius + 2)) return false;
		if (atFlowers(layout.flowers, x, z, ALPHA.radius + 2)) return false;
		if (atOfficeStair(layout.officeStair, x, z, ALPHA.radius + 1.5)) return false;
		// The town's own trees, lamps and cars, but not what stands on a roof (#3991).
		if (layout.props.some((p) => p.y <= 0 && Math.hypot(p.x - x, p.z - z) < ALPHA.radius))
			return false;
		if (
			(layout.land ?? []).some(({ box: b }) => {
				const e = reachOf(b);
				return (
					b.center.y + e.y >= 0.3 &&
					Math.abs(b.center.x - x) < e.x + ALPHA.radius &&
					Math.abs(b.center.z - z) < e.z + ALPHA.radius
				);
			})
		)
			return false;
		// Ensure the pilot's standing approach in front of the aft bay is also clear of buildings/streets.
		const ax = x + Math.sin(yaw) * 3.8;
		const az = z + Math.cos(yaw) * 3.8;
		if (layout.buildings.some((b) => toRect(b.lot, ax, az) < 2)) return false;
		return true;
	};
	const x0 = RUIN_BOUNDS.x0 + 18,
		x1 = RUIN_BOUNDS.x1 - 14;
	const z0 = RUIN_BOUNDS.z0 + 18,
		z1 = RUIN_BOUNDS.z1 - 18;
	for (let k = 0; k < 2000; k++) {
		const x = Math.round((x0 + (x1 - x0) * rnd()) * 10) / 10;
		const z = Math.round((z0 + (z1 - z0) * rnd()) * 10) / 10;
		const yaw = rnd() * Math.PI * 2;
		if (ok(x, z, yaw)) return { x, y: groundTop(layout, x, z), z, yaw };
	}
	// Deterministic fallback in the north-east ruins quadrant if a very unusual seed fills up.
	const fx = 240,
		fz = 210;
	return { x: fx, y: groundTop(layout, fx, fz), z: fz, yaw: -Math.PI * 0.75 };
}

/** Whether `(x, z)` lies within `pad` metres of the wrecked Alpha Fighter. */
export function atAlphaWreck(
	alpha: AlphaWreck | undefined,
	x: number,
	z: number,
	pad = 0
): boolean {
	if (!alpha) return false;
	return Math.hypot(x - alpha.x, z - alpha.z) < ALPHA.radius + pad;
}

/** The wrecked Alpha Fighter as a solid dressing placement. */
export function alphaPlacement(alpha: AlphaWreck | undefined): Placement | null {
	if (!alpha) return null;
	return {
		item: 'salvage/alpha-wreck',
		x: alpha.x,
		y: alpha.y,
		z: alpha.z,
		yaw: alpha.yaw,
		scale: 1,
		prop: -1,
		solid: true
	};
}

/** World position and yaw of the wrecked Alpha's open maintenance bay salvage point. */
export function alphaPart(alpha: AlphaWreck | undefined) {
	if (!alpha) return null;
	const m = SALVAGE_MOUNTS['alpha-wreck'];
	const c = Math.cos(alpha.yaw),
		s = Math.sin(alpha.yaw);
	return {
		kind: 'alpha' as const,
		x: alpha.x + m.x * c + m.z * s,
		y: alpha.y + m.y,
		z: alpha.z - m.x * s + m.z * c,
		yaw: alpha.yaw + m.yaw,
		floor: alpha.y
	};
}
