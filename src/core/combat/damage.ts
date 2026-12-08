/**
 * What a hit does to an enemy (#227, David's #235 verdict B): every target
 * holds a small whole number of hits left, hidden from the player. A weapon
 * takes off a fixed amount; at half the target starts to smoke, at zero it
 * pops. No numbers on screen: the world shows the hit (#220).
 *
 * The seam for the weapons and the AI: the gun (#220) and the missiles (#221)
 * call hitTarget with DAMAGE.round or DAMAGE.missile and draw the event it
 * returns (hit flash, smoke, pop); the city's breakables (#224) use the
 * `breakable` tier; the enemy AI (#192) scores healthFraction and isSmoking.
 * The player's own health is the shield (core/collision/shield).
 *
 * Engine-free, and the numbers are the card's starting guesses, to be tuned
 * by feel (Taste.md, pacing).
 */

/** What one hit takes off, by weapon. */
export const DAMAGE = { round: 1, missile: 6 } as const;

/** Hits to kill, by tier: a grunt (pod class) is a half-second burst or one missile. */
export const TIERS = { grunt: 6, heavy: 18, leader: 60, breakable: 1 } as const;

export type Tier = keyof typeof TIERS;

export interface Health {
	readonly max: number;
	readonly left: number;
}

/**
 * What a hit did: `hit` is the flash and sparks; `smoking` is a hit that took
 * it to half or below (it trails smoke from now on); `killed` is the pop.
 * Null when it did nothing: no damage, or the target was already down.
 */
export type HitEvent = 'hit' | 'smoking' | 'killed' | null;

export function createHealth(tier: Tier): Health {
	return { max: TIERS[tier], left: TIERS[tier] };
}

export const isDown = (health: Health) => health.left <= 0;

/** At half or below: the one damage state, smoke and sparks, "nearly down". */
export const isSmoking = (health: Health) => !isDown(health) && health.left * 2 <= health.max;

/** Hits left as a fraction, 0-1: what the enemy AI scores. */
export const healthFraction = (health: Health) => Math.max(0, health.left) / health.max;

export function hitTarget(health: Health, damage: number): { health: Health; event: HitEvent } {
	if (!(damage > 0) || isDown(health)) return { health, event: null };
	const next = { ...health, left: Math.max(0, health.left - damage) };
	const event = isDown(next) ? 'killed' : isSmoking(next) && !isSmoking(health) ? 'smoking' : 'hit';
	return { health: next, event };
}
