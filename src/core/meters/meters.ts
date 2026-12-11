/**
 * The run's meters (#442, the roguelike loop, PR #429's design note): what a
 * run in Macross City has to manage, as bars of ticks.
 *
 * - **Fuel** burns only in Fighter, faster on the afterburner; Guardian and
 *   Battloid move free (David). It never refills by itself (Scout's call):
 *   pickups do (#443). Empty in the air, the fighter drops into Guardian on
 *   its own (core/run), and stays on its legs until it has fuel again.
 * - **Missiles** are counted in salvos (David): a press spends one, and none
 *   come back by themselves. This replaces #221's endless reload; the gap
 *   between salvos stays (core/missile). The bay holds one kind at a time
 *   (#445, David): guided salvos, or the rare dumbfire (core/missile/dumbfire),
 *   never both. Its bar counts whichever it holds; a crate of the other kind
 *   swaps the load, silently (`loadBay`).
 * - **The gun pod** (#220) has a charge that drains while it fires and
 *   refills on its own after a moment off the trigger, so the player is never
 *   unarmed (David).
 * - **The shield** is already a bar: core/collision/shield, which refills by
 *   itself after a few seconds without a hit (#227). It is read, not held, here.
 *
 * Every bar is a `Bar`: a level and a max, in ticks. Pickups fill a bar but
 * never past its max (`fillBar`, #443); protoculture adds a tick to the max
 * (`raiseMax`, #444). A death starts the next run at `baseMeters` (#441).
 *
 * Standard since David kept them (#619); `?meters=off` is the kill switch, and
 * gives endless missiles and a gun that never runs dry. Engine-free, on the
 * run's fixed steps. Every number in METERS is a taste guess (pacing), tuned
 * against "base bars can win wave one if you fly well" (David).
 */

/** One meter: how many ticks it holds now, and can hold. Fuel and the gun's run fractional. */
export interface Bar {
	readonly level: number;
	readonly max: number;
}

export const METERS = {
	fuel: {
		/** Ticks a run starts with. */
		base: 10,
		/** Ticks a second in Fighter at any throttle: a full bar is 2.5 minutes of flying... */
		cruisePerSecond: 1 / 15,
		/** ...and this many times that on the afterburner: under 40 seconds of it. */
		boostFactor: 4
	},
	missiles: {
		/**
		 * Salvos a run starts with: a tick is a salvo (core/missile MISSILE.salvo),
		 * or one dumbfire when the bay holds those (#445: "about three of either", David).
		 */
		base: 3,
		/** What the bay starts with: salvos. `?bay=dumbfire` (capture and debug only) starts on dumbfires. */
		start: 'salvo' as Bay
	},
	gun: {
		/** Ticks of charge, full. */
		base: 10,
		/** Rounds a tick holds: at 1,200 a minute a full charge is six seconds of fire. */
		roundsPerTick: 12,
		/** Ms off the trigger before it starts to refill. */
		refillDelayMs: 600,
		/** Ticks a second it then refills: empty to full in about three seconds. */
		refillPerSecond: 3.5,
		/**
		 * #799: run fully out, the pod locks until the charge is full again
		 * (`?overheat=old` turns it off: it fires again at a round's charge).
		 */
		locks: true as boolean
	}
};

export type MeterTuning = typeof METERS;

/** What the missile bay holds (#445): guided salvos, or dumbfires. Never both. */
export type Bay = 'salvo' | 'dumbfire';

export interface Meters {
	readonly fuel: Bar;
	/** Rounds of whatever the bay holds: salvos, or dumbfires. */
	readonly missiles: Bar;
	/** What the bay holds (#445). A run starts with salvos. */
	readonly bay: Bay;
	/** The gun pod's charge. */
	readonly gun: Bar;
	/** Ms since the gun pod last fired: its refill waits for `refillDelayMs`. */
	readonly gunIdleMs: number;
	/** #799: the pod ran fully out and waits for a full charge; absent reads as not locked. */
	readonly gunLocked?: boolean;
	/** The trigger was held last step, so a press is told from a hold; absent reads as up. */
	readonly gunHeld?: boolean;
}

const full = (ticks: number): Bar => ({ level: ticks, max: ticks });

/** The base bars: every meter full at the ticks a run starts with (a retry starts here, #441). */
export function baseMeters(t: MeterTuning = METERS): Meters {
	return {
		fuel: full(t.fuel.base),
		missiles: full(t.missiles.base),
		bay: t.missiles.start,
		gun: full(t.gun.base),
		gunIdleMs: Infinity
	};
}

/** `bar` with `ticks` more, never past its max (a pickup, #443). */
export function fillBar(bar: Bar, ticks: number): Bar {
	return { ...bar, level: Math.min(bar.max, bar.level + ticks) };
}

/** `bar` with its max raised by `ticks`, the new ticks filled (protoculture, #444). */
export function raiseMax(bar: Bar, ticks: number): Bar {
	return { level: bar.level + ticks, max: bar.max + ticks };
}

/**
 * Ticks one protoculture pickup adds to every bar's max (#444, David: "one
 * tick to every bar", never a choice of bar). The shield's tick is a full hit.
 */
export const PROTOCULTURE_TICKS = 1;

/**
 * Protoculture (#444): fuel, missiles and the gun pod each hold
 * `PROTOCULTURE_TICKS` more for the rest of the run, the new tick filled
 * (Scout's call, a pacing guess): a bigger bar, not a refill. The shield's
 * tick is core/collision/shield raiseShield.
 */
export function raiseBars(m: Meters, ticks = PROTOCULTURE_TICKS): Meters {
	return {
		...m,
		fuel: raiseMax(m.fuel, ticks),
		missiles: raiseMax(m.missiles, ticks),
		gun: raiseMax(m.gun, ticks)
	};
}

/**
 * Minmei's cassette put on (#450): the tick carrying it gave, taken back off
 * every bar's max (David: "playing it costs the ticks it gave"), never below
 * the base. What was in it goes with it.
 */
export function lowerBars(m: Meters, ticks = PROTOCULTURE_TICKS, t: MeterTuning = METERS): Meters {
	const lower = (bar: Bar, base: number): Bar => {
		const max = Math.max(base, bar.max - ticks);
		return { level: Math.min(bar.level, max), max };
	};
	return {
		...m,
		fuel: lower(m.fuel, t.fuel.base),
		missiles: lower(m.missiles, t.missiles.base),
		gun: lower(m.gun, t.gun.base)
	};
}

/** Ticks to draw lit: one lit while any of it is left, so a bar reads empty only when it is. */
export function litTicks(bar: Bar): number {
	return Math.max(0, Math.min(bar.max, Math.ceil(bar.level - 1e-6)));
}

/** How the craft is flying this step, as the fuel reads it. */
export interface Burn {
	/** A fighter the player flies (not Guardian, Battloid, mid-transform or on rails). */
	readonly fighter: boolean;
	/** The afterburner held. */
	readonly boost: boolean;
}

/** The fuel after `dtMs` flown as `burn`. */
export function burnFuel(m: Meters, burn: Burn, dtMs: number, t: MeterTuning = METERS): Meters {
	if (!burn.fighter || m.fuel.level <= 0) return m;
	const rate = t.fuel.cruisePerSecond * (burn.boost ? t.fuel.boostFactor : 1);
	const level = Math.max(0, m.fuel.level - (rate * dtMs) / 1000);
	return { ...m, fuel: { ...m.fuel, level } };
}

export const fuelEmpty = (m: Meters): boolean => m.fuel.level <= 0;

/** A round is in the bay: a salvo, or a dumbfire, whichever it holds. */
export const salvoLoaded = (m: Meters): boolean => m.missiles.level >= 1;

/**
 * One round gone: a salvo, or the dumbfire. A dumbfire is the whole bay
 * (#582, David: its ticks "spent as 1"), so firing it empties every tick.
 */
export function spendSalvo(m: Meters): Meters {
	const level = m.bay === 'dumbfire' ? 0 : Math.max(0, m.missiles.level - 1);
	return { ...m, missiles: { ...m.missiles, level } };
}

/**
 * A crate of `kind` taken (#443, #445): the same kind as the bay holds fills
 * it, never past its max; the other kind empties the bay and loads `ticks`
 * of its own in their place (David: one kind or the other, never both, and
 * nothing says so). The bar's max stays: it is the bay's, not the kind's.
 * A dumbfire fills the whole bay whatever `ticks` says (#582): one shot, every
 * tick.
 */
export function loadBay(m: Meters, kind: Bay, ticks: number): Meters {
	const n = kind === 'dumbfire' ? m.missiles.max : ticks;
	if (kind === m.bay) return { ...m, missiles: fillBar(m.missiles, n) };
	return { ...m, bay: kind, missiles: fillBar({ ...m.missiles, level: 0 }, n) };
}

/** The gun pod has at least a round in it. */
export function gunCharged(m: Meters, t: MeterTuning = METERS): boolean {
	return !m.gunLocked && m.gun.level >= 1 / t.gun.roundsPerTick - 1e-9;
}

/** What the gun's lock asks the game to sound this step (#799). */
export type GunCue = 'overheat' | 'dry' | null;

/**
 * The gun's overheat lock (#799), after the step's rounds are spent and its
 * charge stepped. Fully out (it fired this step and cannot fire another round):
 * it locks and cues 'overheat'. Locked, it unlocks once the charge is full,
 * and a fresh trigger press while `armed` (the gun otherwise able to fire)
 * cues 'dry' and fires nothing. `held` is tracked every step.
 */
export function stepGunLock(
	m: Meters,
	trigger: boolean,
	fired: number,
	armed: boolean,
	t: MeterTuning = METERS
): { meters: Meters; cue: GunCue } {
	const pressed = trigger && !m.gunHeld;
	let locked = !!m.gunLocked;
	let cue: GunCue = null;
	if (!t.gun.locks) locked = false;
	else if (locked) {
		if (m.gun.level >= m.gun.max - 1e-9) locked = false;
		else if (pressed && armed) cue = 'dry';
	} else if (fired > 0 && !gunCharged(m, t)) {
		locked = true;
		cue = 'overheat';
	}
	const same = locked === !!m.gunLocked && trigger === !!m.gunHeld;
	return { meters: same ? m : { ...m, gunLocked: locked, gunHeld: trigger }, cue };
}

/** `rounds` fired: the charge drains, and its refill waits again. */
export function spendRounds(m: Meters, rounds: number, t: MeterTuning = METERS): Meters {
	if (rounds <= 0) return m;
	const level = Math.max(0, m.gun.level - rounds / t.gun.roundsPerTick);
	return { ...m, gun: { ...m.gun, level }, gunIdleMs: 0 };
}

/**
 * The gun pod's charge after `dtMs`: held on the trigger it waits; let go
 * for `refillDelayMs` it refills to its max.
 */
export function stepGunCharge(
	m: Meters,
	firing: boolean,
	dtMs: number,
	t: MeterTuning = METERS
): Meters {
	if (firing) return m.gunIdleMs === 0 ? m : { ...m, gunIdleMs: 0 };
	const idle = m.gunIdleMs + dtMs;
	if (m.gun.level >= m.gun.max) return idle === m.gunIdleMs ? m : { ...m, gunIdleMs: idle };
	const refilling = Math.min(dtMs, idle - t.gun.refillDelayMs);
	const level =
		refilling > 0
			? Math.min(m.gun.max, m.gun.level + (t.gun.refillPerSecond * refilling) / 1000)
			: m.gun.level;
	return { ...m, gun: { ...m.gun, level }, gunIdleMs: idle };
}

/**
 * The meters for this boot (#442, standard since #619); null with
 * `?meters=off` (endless missiles and gun). A copy, so the tuning can be
 * edited in place.
 */
export function pickMeters(search: string): MeterTuning | null {
	const params = new URLSearchParams(search);
	const raw = params.get('meters')?.trim().toLowerCase();
	if (raw === 'off' || raw === '0' || raw === 'false') return null;
	const dumb = params.get('bay')?.trim().toLowerCase() === 'dumbfire';
	return {
		fuel: { ...METERS.fuel },
		missiles: { ...METERS.missiles, ...(dumb ? { start: 'dumbfire' as Bay } : {}) },
		gun: { ...METERS.gun, locks: !pickOverheatOld(params) }
	};
}

/** `?overheat=old` (#799): the gun as it was, no overheat lock and no sounds for it. */
function pickOverheatOld(params: URLSearchParams): boolean {
	return params.get('overheat')?.trim().toLowerCase() === 'old';
}

/** Every bar the HUD draws (#442), the shield's read from core/collision/shield. */
export interface MeterBars {
	readonly fuel: Bar;
	readonly missiles: Bar;
	/** What the missiles bar counts (#445): its ticks read differently for a dumbfire. */
	readonly bay: Bay;
	readonly shield: Bar;
	readonly gun: Bar;
}

/**
 * The bars to draw: the meters, and the shield as ticks of its capacity
 * (`charge` 0-1 of `capacity` full hits, shieldFraction). No shield (`?shield=off`) reads full.
 */
export function meterBars(m: Meters, charge: number, capacity: number): MeterBars {
	return {
		fuel: m.fuel,
		// A dumbfire is the whole bay (#582): every tick while it is loaded, none once fired.
		missiles:
			m.bay === 'dumbfire'
				? { level: salvoLoaded(m) ? m.missiles.max : 0, max: m.missiles.max }
				: m.missiles,
		bay: m.bay,
		shield: { level: charge * capacity, max: capacity },
		gun: m.gun
	};
}
