/**
 * Boot drop (#3585, standard on Earth since #3731): jump or drop from height in the Cyclone's
 * armour and come down boots first on an Invid Scout to crush it, throwing
 * nearby Invid back off their feet to recover.
 *
 * Landing at `hard` or faster kills at most one Scout directly under the boots
 * and knocks back other Scouts, Soldiers and surfaced Shock Troopers within
 * about 4 m without hurting them. A quick tap of jump lands softer than that
 * and does nothing (#3653). Knees still bend for `ARMOUR.jump.bentMs`, so a missed drop leaves you open.
 *
 * Every number is a guess (taste:pacing), to change by playing it.
 */
import type { Vec3 } from '../math';
import { buried, SCOUT, scoutUp, SOLDIER_SIZE, TROOPER_SIZE, type Scout } from '../earth/scout';

export interface BootDropTuning {
	/** Lands at least this fast (m/s down) to count. Above `ARMOUR.jump.hard`, which only bends its knees (#3653). */
	readonly hard: number;
	/** Horizontal reach (m) from the boots to a Scout's middle to crush it. */
	readonly crush: number;
	/** Horizontal reach (m) from the boots to knock back nearby Invid. */
	readonly knock: number;
	/** Knockback initial speed on plan (m/s) for a Scout, a Soldier, and a surfaced Shock Trooper. */
	readonly push: { readonly scout: number; readonly soldier: number; readonly trooper: number };
	/** Minimum share of `push` at the outer edge of `knock` (0..1). */
	readonly edge: number;
	/** Ms a knocked-back Invid takes to recover before moving or attacking again. */
	readonly recoverMs: number;
}

export const BOOT_DROP: BootDropTuning = {
	// Jump tapped for 150 ms (#3596) lands at 14.4, a fall of one storey (4 m) at 15.5 and a full jump at 28.9.
	hard: 15,
	// Scout half-width is 1.875 m + armour radius 0.45 m ≈ 2.325 m.
	crush: 2.3,
	// Scouts keep 3.6–4 m apart, so 4.5 m reliably catches the immediate neighbours around a crushed Scout.
	knock: 4.5,
	push: { scout: 14, soldier: 11, trooper: 7 },
	edge: 0.65,
	recoverMs: 1000
};

/** `?bootdrop=off` (standard on Earth since #3731; #3585): `sim`. Off, a hard landing in armour does nothing to an Invid. */
export function pickBootDrop(search: string): boolean {
	return new URLSearchParams(search).get('bootdrop')?.trim().toLowerCase() !== 'off';
}

/** Whether `s` is a grounded Scout the falling armour can smash straight through to the floor under it. */
export function crushableInFall(
	s: Scout,
	y: number,
	vy: number,
	gravity: number,
	hard: number
): boolean {
	if (!scoutUp(s) || s.kind || s.flight) return false;
	if (y < s.position.y - 0.1) return false;
	return vy * vy + 2 * gravity * Math.max(0, y - s.position.y) >= hard * hard;
}

/** Vertical height of an Invid's body (m), for checking whether a landing is on its level. */
function heightOf(s: Scout): number {
	if (s.kind === 'soldier') return SOLDIER_SIZE.y;
	if (s.kind === 'shockTrooper') return TROOPER_SIZE.y - (s.trooper?.sunk ?? 0);
	return SCOUT.size.y;
}

/**
 * Whether a fall as it is now comes down hard enough, and near enough to an Invid, to be a boot
 * drop on it (#4087): for how it is drawn on the way down. What it does as it lands is
 * `bootDropTargets`' alone.
 */
export function dropsOnto(
	{ position: p, vx, vy, vz }: { position: Vec3; vx: number; vy: number; vz: number },
	gravity: number,
	scouts: readonly Scout[],
	t: BootDropTuning = BOOT_DROP
): boolean {
	if (vy >= 0) return false;
	return scouts.some((s) => {
		const { y } = s.position;
		if (p.y < y) return false;
		const speed = Math.sqrt(vy * vy + 2 * gravity * (p.y - y));
		if (speed < t.hard) return false;
		const seconds = (speed + vy) / gravity;
		const { crush, knock } = bootDropTargets(
			{ x: p.x + vx * seconds, y, z: p.z + vz * seconds },
			[s],
			t
		);
		return !!crush || knock.length > 0;
	});
}

export interface BootDropResult {
	/** The one Scout under the boots to crush, if any. */
	readonly crush: Scout | null;
	/** Nearby Invid thrown back off their feet, with their knockback velocity (m/s). */
	readonly knock: readonly { readonly scout: Scout; readonly vx: number; readonly vz: number }[];
}

/**
 * Who is crushed and who is thrown back by a hard landing at `at`.
 * `open`: true when no wall stands between `at` and that Invid.
 */
export function bootDropTargets(
	at: Vec3,
	scouts: readonly Scout[],
	t: BootDropTuning = BOOT_DROP,
	open: (s: Scout) => boolean = () => true
): BootDropResult {
	let crush: Scout | null = null;
	let bestD = Infinity;
	for (const s of scouts) {
		if (!scoutUp(s) || s.kind || buried(s)) continue;
		const d = Math.hypot(s.position.x - at.x, s.position.z - at.z);
		if (d > t.crush) continue;
		if (at.y < s.position.y - 0.5 || at.y > s.position.y + SCOUT.size.y + 0.5) continue;
		if (!open(s)) continue;
		if (d < bestD - 1e-9 || (Math.abs(d - bestD) <= 1e-9 && (!crush || s.id < crush.id))) {
			bestD = d;
			crush = s;
		}
	}

	const knock: { readonly scout: Scout; readonly vx: number; readonly vz: number }[] = [];
	for (const s of scouts) {
		if (s === crush || !scoutUp(s) || buried(s)) continue;
		// Only Scouts, Soldiers and surfaced Shock Troopers: a Royal Command Battloid or an Enforcer is unaffected.
		if (s.kind === 'royalCommand' || s.kind === 'enforcer') continue;
		// Mid-air flying Scouts are not knocked back along the ground.
		if (s.flight?.phase === 'air') continue;
		const dx = s.position.x - at.x;
		const dz = s.position.z - at.z;
		const d = Math.hypot(dx, dz);
		if (d > t.knock) continue;
		const h = heightOf(s);
		if (at.y < s.position.y - 1.5 || at.y > s.position.y + h + 1.0) continue;
		if (!open(s)) continue;
		const [ux, uz] = d > 1e-4 ? [dx / d, dz / d] : [-Math.sin(s.heading), -Math.cos(s.heading)];
		const base =
			s.kind === 'soldier'
				? t.push.soldier
				: s.kind === 'shockTrooper'
					? t.push.trooper
					: t.push.scout;
		const falloff =
			d <= t.crush
				? 1
				: 1 - (1 - t.edge) * Math.min(1, (d - t.crush) / Math.max(1e-3, t.knock - t.crush));
		const speed = base * falloff;
		knock.push({ scout: s, vx: ux * speed, vz: uz * speed });
	}
	return { crush, knock };
}
