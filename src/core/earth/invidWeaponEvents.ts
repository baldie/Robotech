/**
 * What the armed Invid's weapons did in a step (#3747): charging up, calling a
 * charge off (Flower of Life #3586, hurt/digging in, house collapse, knockback,
 * death, breaking off, calm, wall blocked, or MIA), and firing.
 *
 * Plain, serialisable records emitted on the fixed tick in `core/run` so sound
 * reads core's events and changes no rules. Every armed Invid on Earth reports
 * here:
 * - Soldier: forearm laser (`soldierLaser`)
 * - Shock Trooper: dual-barrel plasma discs (`trooperDiscs`, burst)
 * - Enforcer: chin plasma discs (`enforcerChin`, burst) and shoulder beam (`enforcerBeam`)
 * - Royal Command Battloid (pink & green): big arm gun (`royalGun`)
 * - Scout: small plasma discs at one it cannot reach (`scoutDiscs`, burst, #3895)
 *
 * Scouts' claws and Royal Command back missile pods (mechanical hatch
 * open + missiles, not a laser/charged energy shot) stay on their own paths.
 */
import type { Vec3 } from '../math';
import { chinOf, LIGHTS_MS, muzzleOf, type EnforcerStep } from './enforcer';
import { DISCS } from './invidDiscs';
import { HUES, muzzleAt, type RoyalStep } from './royal';
import { scoutUp, type Scout } from './scout';
import { notchesAt } from './scoutDiscs';
import { SOLDIER, type SoldierStep } from './soldier';
import { barrelsAt, type TrooperStep } from './trooper';

export type InvidWeaponWho = 'scout' | 'soldier' | 'shockTrooper' | 'royalCommand' | 'enforcer';

export type InvidWeaponKind =
	'soldierLaser' | 'scoutDiscs' | 'trooperDiscs' | 'enforcerChin' | 'enforcerBeam' | 'royalGun';

export interface InvidWeaponFire {
	readonly kind: 'fire';
	/** Stable key for this Invid's weapon (`${id}:${weapon}`), matching its charge. */
	readonly key: string;
	readonly id: number;
	readonly who: InvidWeaponWho;
	readonly weapon: InvidWeaponKind;
	readonly at: Vec3;
	/** True for disc bursts (Scout, Shock Trooper & Enforcer chin): cap overlapping voices and fade tails. */
	readonly burst: boolean;
}

export interface InvidWeaponCharge {
	readonly kind: 'charge';
	readonly key: string;
	readonly id: number;
	readonly who: InvidWeaponWho;
	readonly weapon: InvidWeaponKind;
	readonly at: Vec3;
	/** Total charge duration from start to shot (ms). */
	readonly chargeMs: number;
}

export interface InvidWeaponCancel {
	readonly kind: 'cancel';
	readonly key: string;
	readonly id: number;
	readonly weapon: InvidWeaponKind;
}

export type InvidWeaponEvent = InvidWeaponCharge | InvidWeaponCancel | InvidWeaponFire;

export type ArmedInvidStep = SoldierStep & TrooperStep & EnforcerStep & RoyalStep;

export const weaponKey = (id: number, weapon: InvidWeaponKind): string => `${id}:${weapon}`;

function midpoint(points: readonly Vec3[]): Vec3 {
	if (points.length === 1) return points[0]!;
	let x = 0,
		y = 0,
		z = 0;
	for (const p of points) {
		x += p.x;
		y += p.y;
		z += p.z;
	}
	const n = Math.max(1, points.length);
	return { x: x / n, y: y / n, z: z / n };
}

/** Where `s`'s weapon muzzle currently is, for live spatial tracking while charging. */
export function invidWeaponAt(s: Scout, weapon: InvidWeaponKind): Vec3 {
	switch (weapon) {
		case 'soldierLaser':
			return { x: s.position.x, y: s.position.y + SOLDIER.laser.from, z: s.position.z };
		case 'scoutDiscs':
			return midpoint(notchesAt(s));
		case 'trooperDiscs':
			return midpoint(barrelsAt(s));
		case 'enforcerChin':
			return midpoint(chinOf(s));
		case 'enforcerBeam':
			return muzzleOf(s);
		case 'royalGun':
			return muzzleAt(s);
	}
}

/** Active charges on `s` right now (only when alive). */
function activeCharges(s: Scout): readonly {
	readonly weapon: InvidWeaponKind;
	readonly who: InvidWeaponWho;
	readonly chargeMs: number;
}[] {
	if (!scoutUp(s)) return [];
	if (!s.kind)
		return s.discs && s.discs.gun.heldMs !== null && !s.discs.gun.gone
			? [{ weapon: 'scoutDiscs', who: 'scout', chargeMs: DISCS.warnMs }]
			: [];
	if (s.kind === 'soldier' && s.soldier?.laser?.phase === 'aim')
		return [{ weapon: 'soldierLaser', who: 'soldier', chargeMs: SOLDIER.laser.aimMs }];
	if (
		s.kind === 'shockTrooper' &&
		s.trooper &&
		s.trooper.gun.heldMs !== null &&
		!s.trooper.gun.gone
	)
		return [{ weapon: 'trooperDiscs', who: 'shockTrooper', chargeMs: DISCS.warnMs }];
	if (s.kind === 'enforcer' && s.enforcer) {
		const out: {
			readonly weapon: InvidWeaponKind;
			readonly who: InvidWeaponWho;
			readonly chargeMs: number;
		}[] = [];
		if (s.enforcer.phase === 'lights')
			out.push({ weapon: 'enforcerBeam', who: 'enforcer', chargeMs: LIGHTS_MS });
		if (s.enforcer.gun.heldMs !== null && !s.enforcer.gun.gone)
			out.push({ weapon: 'enforcerChin', who: 'enforcer', chargeMs: DISCS.warnMs });
		return out;
	}
	if (s.kind === 'royalCommand' && s.royal?.act?.kind === 'gun' && !s.royal.act.fired)
		return [{ weapon: 'royalGun', who: 'royalCommand', chargeMs: HUES[s.royal.hue].warnMs }];
	return [];
}

/**
 * Every weapon shot fired by armed Invid during `stepScouts`.
 * `beamCount` is the number of Soldier beams `soldiers.firing()` actually let go
 * (which stops early if an earlier beam causes MIA on the same tick).
 */
export function invidShotsOf(
	went: readonly ArmedInvidStep[],
	beamCount: number
): InvidWeaponFire[] {
	const out: InvidWeaponFire[] = [];
	let beamsLeft = beamCount;
	for (const w of went) {
		const { scout } = w;
		if (w.beam && scout.kind === 'soldier' && beamsLeft > 0) {
			beamsLeft--;
			out.push({
				kind: 'fire',
				key: weaponKey(scout.id, 'soldierLaser'),
				id: scout.id,
				who: 'soldier',
				weapon: 'soldierLaser',
				at: w.beam.from,
				burst: false
			});
		}
		if (w.fires) {
			if (!scout.kind) {
				out.push({
					kind: 'fire',
					key: weaponKey(scout.id, 'scoutDiscs'),
					id: scout.id,
					who: 'scout',
					weapon: 'scoutDiscs',
					at: midpoint(w.fires.barrels),
					burst: true
				});
			} else if (scout.kind === 'shockTrooper') {
				out.push({
					kind: 'fire',
					key: weaponKey(scout.id, 'trooperDiscs'),
					id: scout.id,
					who: 'shockTrooper',
					weapon: 'trooperDiscs',
					at: midpoint(w.fires.barrels),
					burst: true
				});
			} else if (scout.kind === 'enforcer') {
				out.push({
					kind: 'fire',
					key: weaponKey(scout.id, 'enforcerChin'),
					id: scout.id,
					who: 'enforcer',
					weapon: 'enforcerChin',
					at: midpoint(w.fires.barrels),
					burst: true
				});
			} else if (scout.kind === 'royalCommand') {
				out.push({
					kind: 'fire',
					key: weaponKey(scout.id, 'royalGun'),
					id: scout.id,
					who: 'royalCommand',
					weapon: 'royalGun',
					at: midpoint(w.fires.barrels),
					burst: false
				});
			}
		}
		if (w.begins && w.sweeps && scout.kind === 'enforcer') {
			out.push({
				kind: 'fire',
				key: weaponKey(scout.id, 'enforcerBeam'),
				id: scout.id,
				who: 'enforcer',
				weapon: 'enforcerBeam',
				at: w.sweeps.from,
				burst: false
			});
		}
	}
	return out;
}

/**
 * Compares `was` (before the full `stepRun`) against `now` (after mines,
 * blasts, player fire and MIA) and merges with `shots` fired in `stepScouts`.
 * Emits `charge` on charge start, `cancel` whenever a charge is called off or
 * an Enforcer dies mid-beam, and `fire` for every shot.
 */
export function invidWeaponEvents(
	was: readonly Scout[] | undefined,
	now: readonly Scout[] | undefined,
	shots: readonly InvidWeaponFire[] = []
): InvidWeaponEvent[] {
	if (!was?.length && !now?.length && !shots.length) return [];
	const events: InvidWeaponEvent[] = [];
	const firedKeys = new Set(shots.map((s) => s.key));
	const beforeById = new Map<number, Scout>();
	for (const s of was ?? []) if (s.kind || s.discs) beforeById.set(s.id, s);
	const afterById = new Map<number, Scout>();
	for (const s of now ?? []) if (s.kind || s.discs) afterById.set(s.id, s);

	// 1. Cancelled charges (and Enforcers killed while their continuous beam is active).
	for (const [id, before] of beforeById) {
		const after = afterById.get(id);
		const afterWeapons = new Set(after ? activeCharges(after).map((c) => c.weapon) : []);
		for (const charge of activeCharges(before)) {
			const key = weaponKey(id, charge.weapon);
			if (!afterWeapons.has(charge.weapon) && !firedKeys.has(key)) {
				events.push({ kind: 'cancel', key, id, weapon: charge.weapon });
			}
		}
		if (before.kind === 'enforcer' && scoutUp(before) && before.enforcer?.phase === 'beam') {
			if (!after || !scoutUp(after)) {
				events.push({
					kind: 'cancel',
					key: weaponKey(id, 'enforcerBeam'),
					id,
					weapon: 'enforcerBeam'
				});
			}
		}
	}

	// 2. Newly started charges.
	for (const [id, after] of afterById) {
		const before = beforeById.get(id);
		const beforeWeapons = new Set(before ? activeCharges(before).map((c) => c.weapon) : []);
		for (const charge of activeCharges(after)) {
			if (!beforeWeapons.has(charge.weapon)) {
				events.push({
					kind: 'charge',
					key: weaponKey(id, charge.weapon),
					id,
					who: charge.who,
					weapon: charge.weapon,
					at: invidWeaponAt(after, charge.weapon),
					chargeMs: charge.chargeMs
				});
			}
		}
	}

	// 3. Shots fired this step.
	events.push(...shots);
	return events;
}
