/**
 * The graze shield (#190): what tells the player a hit on the SDF-1 was a
 * save, not a miss. Fed every contact from the graze (./graze.ts), it decides
 * when a hit fires (the crash sound and a flare at the contact) and how
 * bright the bubble around the fighter is.
 *
 * It is also the player's health (#227, David's #235 verdict B). Each hit
 * drains it, five full hits empty it, and it refills once the player is out
 * of the fight for a moment (#692, `CalmTuning`): no real hit and no foe
 * with a clear line on them. A stray round from afar drains it but does not
 * hold the refill off. `?shieldregen=old` is #235's rule: any hit restarts
 * a 3 s wait. There is no bar: the bubble fades as it drains and flickers when
 * low. A hit with it down lands hard (core/run.ts knocks the nose, main.ts
 * shakes the camera and sounds a warning). With death on (#441,
 * core/death) a few such hits destroy the Veritech; off, nothing dies.
 * Enemy fire (#192) drains it through strikeShield; the graze, through
 * touchShield. Enemies' own health is core/combat/damage.ts.
 *
 * The shield is an invention, not a canon VF-1 system (Canon.md: the Pinpoint
 * Barrier is the SDF-1's). David kept it as gameplay feedback, 2026-12-07.
 *
 * Every value is a starting guess, to be dialled in by feel.
 */
import {
	cross,
	length,
	multiply,
	normalizeQuat,
	rotateVector,
	type Quat,
	type Vec3
} from '../math';
import type { Contact } from './graze';

export interface ShieldTuning {
	/** The shortest gap between hits, ms: a scrape retriggers this often (Muse's guess). */
	debounceMs: number;
	/** A gap in contact shorter than this is still one contact, ms. */
	graceMs: number;
	/** How long a hit's flare takes to die away, ms. */
	flareMs: number;
	/** How long the bubble takes to fade once contact ends, ms. */
	fadeMs: number;
	/** The bubble's faint glow while in contact, between hits (0-1). */
	hold: number;
	/** The whole bubble's brightness at a full-strength hit, against the flare's 1. */
	shellPeak: number;
	/** Full-strength hits to empty it (#235 B: 5). A graze drains its strength, 0.35-1. */
	capacity: number;
	/** Out of the fight this long before it starts to refill, ms (#235 B: about 3 s; #692: 2.5 s). */
	regenDelayMs: number;
	/** How long it then takes to refill from empty, ms (#692: slow enough to watch the ticks come back). */
	regenMs: number;
	/**
	 * What counts as being in the fight (#692); null is #235's rule
	 * (`?shieldregen=old`): every hit, however slight, restarts the wait.
	 */
	calm: CalmTuning | null;
	/** Below this fraction the bubble flickers: low. */
	lowAt: number;
	/** The bubble's brightness when nearly empty, against 1 when full. */
	emptyGlow: number;
	/** Camera shake for a hit with the shield down, metres of aim offset (graze maxShake is 2). */
	downShake: number;
	/** How far a hit with the shield down knocks the nose, degrees. */
	downKnockDeg: number;
}

/**
 * Out of the fight (#692, David: "the player currently dies too easily
 * still"). The refill waits while the player is in the fight: a hit that
 * is not a stray, or a foe within `watchRange` with a clear line to them
 * through the city. Cover (`covered`, #689's crouch, later) takes the foes'
 * line away but not a hit. Every number is a pacing guess (Taste.md), not
 * yet seen by David.
 */
export interface CalmTuning {
	/** A blow under this many hits' worth... (one pulse round is 0.35, DEATH.roundDamage) */
	strayDamage: number;
	/** ...from farther than this, metres, is a stray: it drains, but does not hold the refill. */
	strayRange: number;
	/** A live foe this near, metres, with a clear line to the player, holds the refill. */
	watchRange: number;
	/** How often the foes' lines are looked along, ms: a sight line through the city is not free. */
	lookMs: number;
}

export const defaultCalmTuning: CalmTuning = {
	strayDamage: 0.5,
	strayRange: 150,
	watchRange: 400,
	lookMs: 200
};

export const defaultShieldTuning: ShieldTuning = {
	debounceMs: 250,
	graceMs: 80,
	flareMs: 450,
	fadeMs: 350,
	hold: 0.22,
	shellPeak: 0.55,
	capacity: 5,
	regenDelayMs: 2500,
	regenMs: 4000,
	calm: defaultCalmTuning,
	lowAt: 0.4,
	emptyGlow: 0.35,
	downShake: 3,
	downKnockDeg: 6
};

/** #235's shield (`?shieldregen=old`): any hit restarts a 3 s wait, then full in 1.5 s. */
export const oldShieldTuning: ShieldTuning = {
	...defaultShieldTuning,
	regenDelayMs: 3000,
	regenMs: 1500,
	calm: null
};

/** `?shieldregen=old` brings back #235's refill (the kill switch, #692); anything else, #692's. */
export function pickShieldRegen(search: string): 'calm' | 'old' {
	return new URLSearchParams(search).get('shieldregen')?.trim().toLowerCase() === 'old'
		? 'old'
		: 'calm';
}

export interface ShieldState {
	/** When the craft last touched the hull, ms; null before it has (#1979: JSON-safe). */
	readonly touchedAt: number | null;
	/** When the last hit fired, ms; null before any. */
	readonly hitAt: number | null;
	/** That hit's strength, 0-1. */
	readonly strength: number;
	/** Unit direction from the craft to that hit's contact, in world space. */
	readonly direction: Vec3;
	/** Hits' worth drained as of the last hit, before any refill since. */
	readonly spent: number;
	/** Whether the last hit landed with the shield down. */
	readonly down: boolean;
	/**
	 * Full hits it holds this run, when protoculture has raised it past
	 * `tuning.capacity` (#444, raiseShield); absent, the tuning's. Held here,
	 * in the run's state, so a new run (createShield) starts at the base.
	 */
	readonly capacity?: number;
	/**
	 * When the fight last held the refill, ms (#692): the wait runs from here.
	 * Absent, from the last hit (`hitAt`), as #235's every hit did.
	 */
	readonly calmAt?: number;
}

/** When the refill's wait started: the fight's last hold, else the last hit. */
function waitFrom(shield: ShieldState): number {
	return shield.calmAt ?? shield.hitAt ?? -Infinity;
}

/** Full hits `shield` holds: the tuning's, or more once protoculture raised it (#444). */
export function shieldCapacity(shield: ShieldState, tuning: ShieldTuning): number {
	return shield.capacity ?? tuning.capacity;
}

/** One hit: the sound and the flare fire on it. */
export interface ShieldHit {
	readonly strength: number;
	readonly direction: Vec3;
	/** It landed with the shield down: no flare, a hard knock instead. */
	readonly down: boolean;
}

/** A blow from anything, in hits' worth of `damage`: a graze, or enemy fire (#192). */
export interface Blow {
	/** How hard it reads, 0-1: the flare and the sound. */
	readonly strength: number;
	/** Unit direction from the craft toward where it landed. */
	readonly direction: Vec3;
	/** Hits' worth it drains: 1 is a full hit, a fifth of the shield. */
	readonly damage: number;
	/**
	 * How far off it came from, metres (#692): a light blow from farther than
	 * `CalmTuning.strayRange` is a stray. Absent: close (a graze, a backblast).
	 */
	readonly range?: number;
}

/** How the bubble looks at a moment. */
export interface ShieldLook {
	/** The whole bubble's brightness, 0-1. */
	readonly shell: number;
	/** The extra brightness at the contact, 0-1. */
	readonly flare: number;
	/** Unit direction from the craft to the contact, in world space. */
	readonly direction: Vec3;
	/** How full the shield is, 0-1. */
	readonly charge: number;
}

export function createShield(): ShieldState {
	return {
		touchedAt: null,
		hitAt: null,
		strength: 0,
		direction: { x: 0, y: 0, z: 1 },
		spent: 0,
		down: false
	};
}

/** Hits' worth drained at `atMs`, after any refill since the last hit. */
function spentAt(shield: ShieldState, atMs: number, tuning: ShieldTuning): number {
	const refilling = atMs - waitFrom(shield) - tuning.regenDelayMs;
	if (!(refilling > 0) || shield.spent <= 0) return shield.spent;
	return Math.max(0, shield.spent - (refilling * shieldCapacity(shield, tuning)) / tuning.regenMs);
}

/** Full hits left in the shield at `atMs`; 0 is down. */
export function shieldHitsLeft(shield: ShieldState, atMs: number, tuning: ShieldTuning): number {
	return Math.max(0, shieldCapacity(shield, tuning) - spentAt(shield, atMs, tuning));
}

/**
 * How full the shield is at `atMs`, 0-1: 0 is down. What the enemy AI (#192)
 * scores for the player, and what the bubble's brightness follows.
 */
export function shieldFraction(shield: ShieldState, atMs: number, tuning: ShieldTuning): number {
	return Math.max(0, 1 - spentAt(shield, atMs, tuning) / shieldCapacity(shield, tuning));
}

/** Lands `blow` at `atMs`. No debounce: each call is one hit. */
export function strikeShield(
	shield: ShieldState,
	blow: Blow,
	atMs: number,
	tuning: ShieldTuning
): { shield: ShieldState; hit: ShieldHit } {
	const before = spentAt(shield, atMs, tuning);
	const capacity = shieldCapacity(shield, tuning);
	// A hair of slack, so five fifths make empty.
	const down = before >= capacity - 1e-9;
	const d = blow.direction;
	const hit: ShieldHit = {
		strength: blow.strength,
		direction: { x: d.x || 0, y: d.y || 0, z: d.z || 0 },
		down
	};
	return {
		shield: {
			...shield,
			touchedAt: atMs,
			hitAt: atMs,
			strength: hit.strength,
			direction: hit.direction,
			spent: Math.min(capacity, before + Math.max(0, blow.damage)),
			down,
			calmAt: isStray(blow, tuning) ? carriedWait(shield, atMs, tuning) : atMs
		},
		hit
	};
}

/** A light blow from afar (#692): it drains the shield but does not hold its refill. */
export function isStray(blow: Blow, tuning: ShieldTuning): boolean {
	const calm = tuning.calm;
	return !!calm && blow.damage < calm.strayDamage && (blow.range ?? 0) > calm.strayRange;
}

/**
 * The wait's start once the level is re-pinned at `atMs` without the fight
 * holding it: still waiting, it keeps its start; already refilling, the
 * refill carries on from the new level (the wait backdated to just done).
 */
function carriedWait(shield: ShieldState, atMs: number, tuning: ShieldTuning): number {
	const from = waitFrom(shield);
	return atMs - from - tuning.regenDelayMs > 0 ? atMs - tuning.regenDelayMs : from;
}

/**
 * The fight holds the refill at `atMs` (#692): a foe has a clear line on the
 * player. The wait starts again from here; what has refilled stays.
 */
export function holdShield(shield: ShieldState, atMs: number, tuning: ShieldTuning): ShieldState {
	if (shield.calmAt === atMs) return shield;
	return { ...shield, spent: spentAt(shield, atMs, tuning), calmAt: atMs };
}

/** A foe, as the fight reads it: where it is. */
export interface Watcher {
	readonly position: Vec3;
}

/**
 * Whether a foe keeps the player at `at` in the fight (#692): one within
 * `watchRange` with a clear line (`clear`, through the city) to them.
 * `covered` (#689's crouch, any cover later) takes every line away.
 */
export function watched(
	at: Vec3,
	foes: readonly (Watcher | null)[],
	clear: (from: Vec3, to: Vec3) => boolean,
	calm: CalmTuning,
	covered = false
): boolean {
	if (covered) return false;
	const reach = calm.watchRange * calm.watchRange;
	return foes.some((foe) => {
		if (!foe) return false;
		const dx = foe.position.x - at.x;
		const dy = foe.position.y - at.y;
		const dz = foe.position.z - at.z;
		return dx * dx + dy * dy + dz * dz <= reach && clear(foe.position, at);
	});
}

/**
 * A shield pack (#443): `hits` full hits' worth back at `atMs`, never past
 * full. Not a hit: no flare, no wait. A refill already under way carries on
 * from the new level.
 */
export function restoreShield(
	shield: ShieldState,
	hits: number,
	atMs: number,
	tuning: ShieldTuning
): ShieldState {
	const now = spentAt(shield, atMs, tuning);
	if (now <= 0 || !(hits > 0)) return shield;
	// Under way, the refill's clock restarts here, from the level the pack leaves.
	return { ...shield, spent: Math.max(0, now - hits), calmAt: carriedWait(shield, atMs, tuning) };
}

/**
 * Protoculture (#444): the shield holds `hits` more full hits for the rest of
 * the run, `filled` of them full (all, unless told: #2710); what was drained
 * stays drained. A refill under way carries on from the level it had reached.
 */
export function raiseShield(
	shield: ShieldState,
	hits: number,
	atMs: number,
	tuning: ShieldTuning,
	filled = hits
): ShieldState {
	if (!(hits > 0)) return shield;
	const now = spentAt(shield, atMs, tuning) + hits - filled;
	// The refill rate follows the capacity, so pin the level reached before raising it.
	return {
		...shield,
		spent: now,
		calmAt: now > 0 ? carriedWait(shield, atMs, tuning) : waitFrom(shield),
		capacity: shieldCapacity(shield, tuning) + hits
	};
}

/**
 * How hard a hit lands, 0-1, from the speed into the hull (Contact.impactSpeed).
 * A glancing touch still registers, just softer; full burner head-on is 1.
 */
export function hitStrength(impactSpeed: number): number {
	return Math.min(1, 0.35 + Math.max(0, impactSpeed) / 200);
}

/** Records a contact at `atMs`; `hit` is non-null when it fires the sound and the flare. */
export function touchShield(
	shield: ShieldState,
	contact: Contact,
	atMs: number,
	tuning: ShieldTuning
): { shield: ShieldState; hit: ShieldHit | null } {
	// A hair of slack: fixed steps of 1000/60 ms sum to 249.99... by the 15th.
	if (atMs - (shield.hitAt ?? -Infinity) < tuning.debounceMs - 1e-6) {
		return { shield: { ...shield, touchedAt: atMs }, hit: null };
	}
	const n = contact.normal;
	const strength = hitStrength(contact.impactSpeed);
	// A graze drains by how hard it lands: a scrape costs about a third of a hit.
	return strikeShield(
		shield,
		{ strength, direction: { x: -n.x, y: -n.y, z: -n.z }, damage: strength },
		atMs,
		tuning
	);
}

/** Frames of the low flicker, drawn on twos at 24 fps, ms. */
const FLICKER_MS = 1000 / 12;

/** The low shield's flicker at `atMs`: one frame in three drops out, as a failing cel would. */
function flicker(atMs: number): number {
	return Math.floor(atMs / FLICKER_MS) % 3 === 2 ? 0.25 : 1;
}

/** The bubble at `atMs`. */
export function shieldLook(shield: ShieldState, atMs: number, tuning: ShieldTuning): ShieldLook {
	const sinceHit = atMs - (shield.hitAt ?? -Infinity);
	// Flares at once, then dies away on a curve: bright, then a long soft tail.
	const pulse =
		sinceHit >= 0 && sinceHit < tuning.flareMs ? (1 - sinceHit / tuning.flareMs) ** 2 : 0;
	const charge = shieldFraction(shield, atMs, tuning);
	// Down, there is no bubble to light: the hit lands on the hull. The hit that
	// broke it still flares, red, as the last thing it stops (#796: a missile
	// empties a foe's shield in one).
	const broke = !shield.down && pulse > 0;
	if (charge <= 0 && !broke) return { shell: 0, flare: 0, direction: shield.direction, charge };
	// It fades as it drains, and flickers when low.
	// ...but breaking, it flares in full, steady: the one hit it cannot take again.
	const glow =
		charge <= 0
			? 1
			: (tuning.emptyGlow + (1 - tuning.emptyGlow) * charge) *
				(charge < tuning.lowAt ? flicker(atMs) : 1);
	const flare = shield.down ? 0 : shield.strength * pulse * glow;
	const sinceTouch = atMs - (shield.touchedAt ?? -Infinity) - tuning.graceMs;
	const held = sinceTouch <= 0 ? 1 : Math.max(0, 1 - sinceTouch / tuning.fadeMs);
	const shell = Math.max(tuning.hold * held * glow, tuning.shellPeak * flare);
	return { shell, flare, direction: shield.direction, charge };
}

/**
 * Swings the nose away from a blow from `direction` (unit, craft toward the
 * hit) by `angle` radians, in world space, as graze.ts deflects off the hull.
 * Dead ahead, the nose comes up, as a pilot would pull.
 */
export function knockNose(orientation: Quat, direction: Vec3, angle: number): Quat {
	if (!(angle > 0)) return orientation;
	const forward = rotateVector(orientation, { x: 0, y: 0, z: 1 });
	const away = { x: -direction.x, y: -direction.y, z: -direction.z };
	let axis = cross(forward, away);
	if (length(axis) < 1e-6) axis = cross(forward, rotateVector(orientation, { x: 0, y: 1, z: 0 }));
	const size = length(axis);
	if (size < 1e-9) return orientation;
	const s = Math.sin(angle / 2) / size;
	const turn = { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) };
	return normalizeQuat(multiply(turn, orientation));
}

/**
 * `?shield=off` turns the bubble and its sound off; anything else keeps them.
 * The bubble is always the banded shell (#233 verdict A).
 */
export function pickShield(search: string): boolean {
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return new URLSearchParams(search).get('shield')?.trim().toLowerCase() !== 'off';
}

/**
 * The shield's colour by how full it is (#796, David: "full shields should
 * show as blue when hit. then yellow, then red"): blue down to two thirds,
 * yellow down to a third, red below. Cel bands, never a blend. The player's
 * five-hit shield reads blue, yellow, yellow, red as it drains; the foes'
 * (core/combat/foeShield) read the same. The cuts are a ui guess, not yet
 * seen by David.
 */
export type ShieldTint = 'blue' | 'yellow' | 'red';

export const SHIELD_TINT_BANDS = { blueAt: 2 / 3, yellowAt: 1 / 3 } as const;

/** The band for a shield `charge` full (0-1, ShieldLook.charge). */
export function shieldTint(charge: number): ShieldTint {
	// A hair of slack: four sixths is two thirds.
	if (charge >= SHIELD_TINT_BANDS.blueAt - 1e-9) return 'blue';
	if (charge >= SHIELD_TINT_BANDS.yellowAt - 1e-9) return 'yellow';
	return 'red';
}

/** `?shieldtint=off` keeps every shield today's blue (#796's kill switch); anything else, the bands. */
export function pickShieldTint(search: string): boolean {
	const raw = new URLSearchParams(search).get('shieldtint')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Minmei's cassette put on (#450): the shield holds `hits` fewer full hits,
 * never fewer than the tuning's: the tick carrying it gave, taken back.
 */
export function lowerShield(
	shield: ShieldState,
	hits: number,
	atMs: number,
	tuning: ShieldTuning
): ShieldState {
	const was = shieldCapacity(shield, tuning);
	const capacity = Math.max(tuning.capacity, was - hits);
	if (!(hits > 0) || capacity === was) return shield;
	const now = spentAt(shield, atMs, tuning);
	const refilling = atMs - waitFrom(shield) - tuning.regenDelayMs > 0;
	// What was drained stays drained, so the bar is one tick shorter and one emptier.
	return {
		...shield,
		spent: Math.min(capacity, refilling ? now : shield.spent),
		calmAt: refilling && now > 0 ? atMs - tuning.regenDelayMs : waitFrom(shield),
		capacity
	};
}
