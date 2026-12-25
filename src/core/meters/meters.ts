/**
 * The run's meters (#442, the roguelike loop, PR #429's design note): what a
 * run has to manage, as bars of ticks, in the space chase (#2611) and on into
 * Macross City with what it left.
 *
 * - **Fuel** is gone (#1135, David): every form flies and boosts without limit.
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
 * The gun's `max` is the machine's own (its base and protoculture). The
 * capacity upgrade is the pilot's (#1822 review 2, #1981): it lives only on
 * the wallet, and every reader adds its ticks as `extra` (`gunBar`), so a
 * level lost shrinks the bar on whatever machine the pilot has.
 *
 * Standard since David kept them (#619); `?meters=off` is the kill switch, and
 * gives endless missiles and a gun that never runs dry. Engine-free, on the
 * run's fixed steps. Every number in METERS is a taste guess (pacing), tuned
 * against "base bars can win wave one if you fly well" (David).
 */

/** One meter: how many ticks it holds now, and can hold. The gun's runs fractional. */
export interface Bar {
	readonly level: number;
	readonly max: number;
}

export const METERS = {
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
	/** Rounds of whatever the bay holds: salvos, or dumbfires. */
	readonly missiles: Bar;
	/** What the bay holds (#445). A run starts with salvos. */
	readonly bay: Bay;
	/** The gun pod's charge. */
	readonly gun: Bar;
	/** Ms since the gun pod last fired: its refill waits for `refillDelayMs`. Null: it has not fired (#1979: JSON-safe). */
	readonly gunIdleMs: number | null;
	/** #799: the pod ran fully out and waits for a full charge; absent reads as not locked. */
	readonly gunLocked?: boolean;
	/** The trigger was held last step, so a press is told from a hold; absent reads as up. */
	readonly gunHeld?: boolean;
}

/** A gun's heat alone: the gun pod's part of the meters, and all of the pilot's hand blaster's (#2896). */
export type GunMeter = Pick<Meters, 'gun' | 'gunIdleMs' | 'gunLocked' | 'gunHeld'>;
export type GunMeterTuning = Pick<MeterTuning, 'gun'>;

const full = (ticks: number): Bar => ({ level: ticks, max: ticks });

/** The base bars: every meter full at the ticks a run starts with (a retry starts here, #441). */
export function baseMeters(t: MeterTuning = METERS): Meters {
	return {
		missiles: full(t.missiles.base),
		bay: t.missiles.start,
		gun: full(t.gun.base),
		gunIdleMs: null
	};
}

/** `bar` with `ticks` more, never past its max (a pickup, #443). */
export function fillBar(bar: Bar, ticks: number): Bar {
	return { ...bar, level: Math.min(bar.max, bar.level + ticks) };
}

/**
 * The gun pod's bar as flown (#1981): the machine's own max plus `extra`
 * ticks of the pilot's capacity upgrade (core/economy `podTicks`), the level
 * never past it. The one way to read the gun's bar.
 */
export function gunBar(m: Meters, extra = 0): Bar {
	const max = m.gun.max + extra;
	if (m.gun.level > max) return { level: max, max };
	return extra ? { level: m.gun.level, max } : m.gun;
}

/** `m` with the gun's charge inside its bar (#1981): a level the wallet lost goes, its charge with it. */
export function fitGun<M extends GunMeter>(m: M, extra = 0): M {
	const max = m.gun.max + extra;
	return m.gun.level > max ? { ...m, gun: { ...m.gun, level: max } } : m;
}

/** `ticks` more charge in the gun pod, never past its bar with `extra` (#1981): a capacity level bought, filled. */
export function fillGun(m: Meters, ticks: number, extra = 0): Meters {
	return { ...m, gun: { ...m.gun, level: Math.min(m.gun.max + extra, m.gun.level + ticks) } };
}

/** `bar` with its max raised by `ticks`, `filled` of them full: all, unless told (protoculture, #444). */
export function raiseMax(bar: Bar, ticks: number, filled = ticks): Bar {
	return { level: bar.level + filled, max: bar.max + ticks };
}

/**
 * Ticks one protoculture pickup adds to every bar's max (#444, David: "one
 * tick to every bar", never a choice of bar). The shield's tick is a full hit.
 */
export const PROTOCULTURE_TICKS = 1;

/**
 * How much of protoculture's tick is full on each bar (#2710). Minmei's disc
 * put down keeps what its tick took off the bars (core/cassette StoreState),
 * so picking it up gives back that and no more.
 */
export interface TickFill {
	readonly missiles: number;
	readonly gun: number;
	/** In full hits. */
	readonly shield: number;
}

/** A tick never yet spent: full on every bar (#444). */
export const FRESH_TICK: TickFill = {
	missiles: PROTOCULTURE_TICKS,
	gun: PROTOCULTURE_TICKS,
	shield: PROTOCULTURE_TICKS
};

/**
 * Protoculture (#444): missiles and the gun pod each hold
 * `PROTOCULTURE_TICKS` more for the rest of the run, the new tick filled
 * (Scout's call, a pacing guess) unless `fill` says how full: a bigger bar,
 * not a refill. The shield's tick is core/collision/shield raiseShield.
 * A dumbfire is the whole bay (#582), so its new tick follows the bay whatever
 * `fill` says (#2711): full with one loaded, empty once it is fired.
 */
export function raiseBars(
	m: Meters,
	ticks = PROTOCULTURE_TICKS,
	fill: Pick<TickFill, 'missiles' | 'gun'> = { missiles: ticks, gun: ticks }
): Meters {
	const missiles = raiseMax(m.missiles, ticks, fill.missiles);
	return {
		...m,
		missiles:
			m.bay === 'dumbfire' ? { ...missiles, level: salvoLoaded(m) ? missiles.max : 0 } : missiles,
		gun: raiseMax(m.gun, ticks, fill.gun)
	};
}

/**
 * Minmei's cassette put on (#450): the tick carrying it gave, taken back off
 * every bar's max (David: "playing it costs the ticks it gave"), never below
 * the base. What was in it goes with it. The gun keeps the pilot's `extra`
 * capacity ticks (#1981).
 */
export function lowerBars(
	m: Meters,
	ticks = PROTOCULTURE_TICKS,
	t: MeterTuning = METERS,
	extra = 0
): Meters {
	const lower = (bar: Bar, base: number, more: number): Bar => {
		const max = Math.max(base, bar.max - ticks);
		return { level: Math.min(bar.level, max + more), max };
	};
	return {
		...m,
		missiles: lower(m.missiles, t.missiles.base, 0),
		gun: lower(m.gun, t.gun.base, extra)
	};
}

/** Ticks to draw lit: one lit while any of it is left, so a bar reads empty only when it is. */
export function litTicks(bar: Bar): number {
	return Math.max(0, Math.min(bar.max, Math.ceil(bar.level - 1e-6)));
}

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
export function gunCharged(m: GunMeter, t: GunMeterTuning = METERS): boolean {
	return !m.gunLocked && m.gun.level >= 1 / t.gun.roundsPerTick - 1e-9;
}

/** What the gun's lock asks the game to sound this step (#799). */
export type GunCue = 'overheat' | 'dry' | null;

/**
 * The gun's overheat lock (#799), after the step's rounds are spent and its
 * charge stepped. Fully out (it fired this step and cannot fire another round):
 * it locks and cues 'overheat'. Locked, it unlocks once the charge is full,
 * and a fresh trigger press while `armed` (the gun otherwise able to fire)
 * cues 'dry' and fires nothing. `held` is tracked every step. `extra` is the
 * pilot's capacity ticks (#1981, `gunBar`).
 */
export function stepGunLock<M extends GunMeter>(
	m: M,
	trigger: boolean,
	fired: number,
	armed: boolean,
	t: GunMeterTuning = METERS,
	extra = 0
): { meters: M; cue: GunCue } {
	const pressed = trigger && !m.gunHeld;
	let locked = !!m.gunLocked;
	let cue: GunCue = null;
	if (!t.gun.locks) locked = false;
	else if (locked) {
		if (m.gun.level >= m.gun.max + extra - 1e-9) locked = false;
		else if (pressed && armed) cue = 'dry';
	} else if (fired > 0 && !gunCharged(m, t)) {
		locked = true;
		cue = 'overheat';
	}
	const same = locked === !!m.gunLocked && trigger === !!m.gunHeld;
	return { meters: same ? m : { ...m, gunLocked: locked, gunHeld: trigger }, cue };
}

/** `rounds` fired: the charge drains, and its refill waits again. */
export function spendRounds<M extends GunMeter>(
	m: M,
	rounds: number,
	t: GunMeterTuning = METERS
): M {
	if (rounds <= 0) return m;
	const level = Math.max(0, m.gun.level - rounds / t.gun.roundsPerTick);
	return { ...m, gun: { ...m.gun, level }, gunIdleMs: 0 };
}

/**
 * The gun pod's charge after `dtMs`: held on the trigger it waits; let go
 * for `refillDelayMs` it refills to its bar's max, `extra` being the pilot's
 * capacity ticks (#1981, `gunBar`); a charge past that bar is cut to it.
 */
export function stepGunCharge<M extends GunMeter>(
	m: M,
	firing: boolean,
	dtMs: number,
	t: GunMeterTuning = METERS,
	/** The refill's multiple (#1822): a bigger meter refills as much faster, so empty to full takes as long. */
	refillScale = 1,
	extra = 0
): M {
	m = fitGun(m, extra);
	if (firing) return m.gunIdleMs === 0 ? m : { ...m, gunIdleMs: 0 };
	const idle = m.gunIdleMs === null ? null : m.gunIdleMs + dtMs;
	const max = m.gun.max + extra;
	if (m.gun.level >= max) return idle === m.gunIdleMs ? m : { ...m, gunIdleMs: idle };
	const refilling = Math.min(dtMs, (idle ?? Infinity) - t.gun.refillDelayMs);
	const level =
		refilling > 0
			? Math.min(max, m.gun.level + (t.gun.refillPerSecond * refillScale * refilling) / 1000)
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
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	if (raw === 'off' || raw === '0' || raw === 'false') return null;
	const dumb = params.get('bay')?.trim().toLowerCase() === 'dumbfire';
	return {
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
	readonly missiles: Bar;
	/** What the missiles bar counts (#445): its ticks read differently for a dumbfire. */
	readonly bay: Bay;
	readonly shield: Bar;
	/**
	 * The hull's hits left (#1823, core/death `hullBar`), drawn as solid ticks
	 * ahead of the shield's in its row. Absent with no death (`?death=off`).
	 */
	readonly hull?: Bar;
	readonly gun: Bar;
}

/**
 * The bars to draw: the meters, and the shield as ticks of its capacity
 * (`charge` 0-1 of `capacity` full hits, shieldFraction). No shield (`?shield=off`) reads full.
 * `hull`, when given, rides in the shield's row (#1823). `extra` is the
 * pilot's gun capacity ticks (#1981, `gunBar`).
 */
export function meterBars(
	m: Meters,
	charge: number,
	capacity: number,
	hull: Bar | null = null,
	extra = 0
): MeterBars {
	return {
		// A dumbfire is the whole bay (#582): every tick while it is loaded, none once fired.
		missiles:
			m.bay === 'dumbfire'
				? { level: salvoLoaded(m) ? m.missiles.max : 0, max: m.missiles.max }
				: m.missiles,
		bay: m.bay,
		shield: { level: charge * capacity, max: capacity },
		...(hull ? { hull } : {}),
		gun: gunBar(m, extra)
	};
}
