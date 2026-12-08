/**
 * The graze shield (#190): what tells the player a hit on the SDF-1 was a
 * save, not a miss. Fed every contact from the graze (./graze.ts), it decides
 * when a hit fires (the crash sound and a flare at the contact) and how
 * bright the bubble around the fighter is. No damage, no physics: the graze
 * itself is unchanged.
 *
 * The shield is an invention, not a canon VF-1 system (Canon.md: the Pinpoint
 * Barrier is the SDF-1's). David kept it as gameplay feedback, 2026-12-07.
 *
 * Every value is a starting guess, to be dialled in by feel.
 */
import type { Vec3 } from '../math';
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
}

export const defaultShieldTuning: ShieldTuning = {
	debounceMs: 250,
	graceMs: 80,
	flareMs: 450,
	fadeMs: 350,
	hold: 0.22,
	shellPeak: 0.55
};

export interface ShieldState {
	/** When the craft last touched the hull, ms; -Infinity before it has. */
	readonly touchedAt: number;
	/** When the last hit fired, ms. */
	readonly hitAt: number;
	/** That hit's strength, 0-1. */
	readonly strength: number;
	/** Unit direction from the craft to that hit's contact, in world space. */
	readonly direction: Vec3;
}

/** One hit: the sound and the flare fire on it. */
export interface ShieldHit {
	readonly strength: number;
	readonly direction: Vec3;
}

/** How the bubble looks at a moment. */
export interface ShieldLook {
	/** The whole bubble's brightness, 0-1. */
	readonly shell: number;
	/** The extra brightness at the contact, 0-1. */
	readonly flare: number;
	/** Unit direction from the craft to the contact, in world space. */
	readonly direction: Vec3;
}

export function createShield(): ShieldState {
	return { touchedAt: -Infinity, hitAt: -Infinity, strength: 0, direction: { x: 0, y: 0, z: 1 } };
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
	if (atMs - shield.hitAt < tuning.debounceMs - 1e-6) {
		return { shield: { ...shield, touchedAt: atMs }, hit: null };
	}
	const n = contact.normal;
	const hit: ShieldHit = {
		strength: hitStrength(contact.impactSpeed),
		direction: { x: -n.x || 0, y: -n.y || 0, z: -n.z || 0 }
	};
	return { shield: { touchedAt: atMs, hitAt: atMs, ...hit }, hit };
}

/** The bubble at `atMs`. */
export function shieldLook(shield: ShieldState, atMs: number, tuning: ShieldTuning): ShieldLook {
	const sinceHit = atMs - shield.hitAt;
	// Flares at once, then dies away on a curve: bright, then a long soft tail.
	const pulse =
		sinceHit >= 0 && sinceHit < tuning.flareMs ? (1 - sinceHit / tuning.flareMs) ** 2 : 0;
	const flare = shield.strength * pulse;
	const sinceTouch = atMs - shield.touchedAt - tuning.graceMs;
	const held = sinceTouch <= 0 ? 1 : Math.max(0, 1 - sinceTouch / tuning.fadeMs);
	const shell = Math.max(tuning.hold * held, tuning.shellPeak * flare);
	return { shell, flare, direction: shield.direction };
}

/** How the bubble is drawn: in flat cel bands (the guess) or as a smooth glow. */
export type ShieldStyle = 'banded' | 'smooth';

/**
 * `?shield=off` turns the bubble and its sound off; `?shield=smooth` draws the
 * bubble without its bands (taste card, #190); anything else is the banded shell.
 */
export function pickShield(search: string): ShieldStyle | null {
	const value = new URLSearchParams(search).get('shield')?.trim().toLowerCase();
	if (value === 'off') return null;
	return value === 'smooth' ? 'smooth' : 'banded';
}
