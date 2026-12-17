/**
 * What a hit does to an enemy (#227, David's #235 verdict B): every target
 * holds a small whole number of hits left, hidden from the player. A weapon
 * takes off a fixed amount; at half the target starts to smoke, at zero it
 * pops. No numbers on screen: the world shows the hit (#220).
 *
 * The seam for the weapons and the AI: the gun (#220) and the missiles (#221)
 * call hitTarget with DAMAGE.round or DAMAGE.missile (the dumbfire DAMAGE.dumbfire) and draw the event it
 * returns (hit flash, smoke, pop); the city's breakables (#224) use the
 * `breakable` tier; the enemy AI (#192) scores healthFraction and isSmoking.
 * The player's own health is the shield (core/collision/shield).
 *
 * Engine-free, and the numbers are the card's starting guesses, to be tuned
 * by feel (Taste.md, pacing).
 */

/**
 * The Veritech's own weapons, as a share of what they did before #638 (David,
 * 2026-12-10: "the guns should be nerfed by a factor of 8. the missiles should
 * be nerfed by a factor of 2"). The one place each cut lives: the foes take it
 * through DAMAGE, the buildings (core/city/ruin) and the cars (core/city/carBlast)
 * through the player's hits in main. The Zentraedi's fire and the dumbfire keep
 * their full weight.
 */
export const VERITECH = { round: 1 / 8, missile: 1 / 2 } as const;

/**
 * What one hit takes off a foe, by weapon: before #638 a round was 1 and a
 * missile 6. A dumbfire's blast counts in hits of `dumbfire` each
 * (core/missile/dumbfire blastHits), today's missile weight, uncut.
 */
export const DAMAGE = {
	round: 1 * VERITECH.round,
	missile: 6 * VERITECH.missile,
	dumbfire: 6
} as const;

/**
 * Everything the player takes, as a share (#1241, David, 2026-12-13: "nerf all
 * incoming damage by about 1.5%"): core/run `applyHit`, the one damage path,
 * scales every hit on the machine's shield by it. The hull counts hits, and
 * the pilot on foot dies to one, so neither has an amount to scale.
 */
export const INCOMING = 0.985;

/**
 * Hits to kill, by tier: a grunt (pod class) took a half-second burst or one
 * missile before #638; now 48 rounds or two. `siege` (#1836, the Torrak's
 * heavy HP, David): twice the officer's pod, a third of the boss. Taste call
 * (pacing): a guess, not yet seen by David.
 */
export const TIERS = { grunt: 6, heavy: 18, siege: 36, leader: 60, breakable: 1 } as const;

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

/**
 * `hits` hits of `damage` each, in order: the health after, and each one's
 * event. With a `floor`, the hits never take it below that many left (the
 * space intruder must live to lead the way in, #221): a hit at the floor
 * still flashes ('hit') but takes nothing off.
 */
export function hitMany(
	health: Health,
	hits: number,
	damage: number,
	floor = 0
): { health: Health; events: HitEvent[] } {
	const events: HitEvent[] = [];
	for (let i = 0; i < hits; i++) {
		if (isDown(health)) break;
		const take = Math.min(damage, health.left - floor);
		if (take <= 0) {
			events.push('hit');
			continue;
		}
		const hit = hitTarget(health, take);
		health = hit.health;
		if (hit.event) events.push(hit.event);
	}
	return { health, events };
}
