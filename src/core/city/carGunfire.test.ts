import { describe, expect, it } from 'vitest';
import { Breakables } from './breakables';
import { CAR_BLAST, CarDamage, type CarHit } from './carBlast';
import type { Placement } from './dressing';
import { VERITECH } from '../combat/damage';
import { GUN } from '../gun/gun';
import { METERS } from '../meters/meters';

/**
 * #890 (David): "shooting vehicles with gun does not appear to damage them."
 * The Veritech's gun pod, end to end in the core: rounds from a muzzle down
 * the street through a parked car, found by `carOnLine` and booked on
 * `CarDamage` at the Veritech's weight (#638), as core/city/street
 * does. Each one must land, and the car must show it: a dent partway, and a
 * blast before one full charge of the pod runs out.
 */

const car: Placement = { item: 'rivercars/classic', x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: -1 };
/** Its prop id: the one car of the street. */
const CAR = 0;
/** A Battloid's muzzle up the street, aiming at the car's flank to the ground past it. */
const muzzle = { x: 0, y: 6, z: -60 };
// Low enough through the car that it still passes through it dented to half its height.
const ground = { x: 0, y: 0, z: 3 };
const msPerRound = 60_000 / GUN.roundsPerMinute;
/** Rounds in a full charge of the pod (core/meters): it locks once they are spent (#799). */
const fullCharge = METERS.gun.base * METERS.gun.roundsPerTick;

/** Fires `rounds` at the car, one every `msPerRound`, and returns what landed. */
function fire(rounds: number): { hits: CarHit<number>[]; damage: CarDamage<number> } {
	const b = new Breakables([car], { lowPower: false });
	const damage = new CarDamage<number>();
	const hits: CarHit<number>[] = [];
	for (let i = 0; i < rounds; i++) {
		const now = i * msPerRound;
		const on = b.carOnLine(muzzle, ground, CAR_BLAST.pad);
		expect(on?.placement).toBe(car);
		const point = {
			x: muzzle.x + (ground.x - muzzle.x) * on!.t,
			y: muzzle.y + (ground.y - muzzle.y) * on!.t,
			z: muzzle.z + (ground.z - muzzle.z) * on!.t
		};
		damage.shoot(CAR, now + 40 * on!.t, VERITECH.round, point);
		const landed = damage.frame(now);
		// The view crumples the car on its dent, as a slam would.
		for (const h of landed) if (h.kind === 'dent') b.knock(car, h.point!, h.at);
		hits.push(...landed);
	}
	hits.push(...damage.frame(rounds * msPerRound + 1000));
	return { hits, damage };
}

describe('gun rounds damage a car (#890)', () => {
	it('every round that reaches the car lands on it, at the point it struck', () => {
		const { hits } = fire(5);
		expect(hits).toHaveLength(5);
		for (const h of hits) {
			expect(h.key).toBe(CAR);
			// On the car's near end (z = -2.1), within its height.
			expect(h.point!.z).toBeCloseTo(-2.1 - CAR_BLAST.pad, 0);
			expect(h.point!.y).toBeGreaterThan(0);
			expect(h.point!.y).toBeLessThan(1.6);
		}
	});

	it('dents it partway through a burst: the alarm and hazards go with the dent (#807)', () => {
		const { hits } = fire(fullCharge);
		const dent = hits.findIndex((h) => h.kind === 'dent');
		expect(dent).toBeGreaterThan(0);
		// Within a second and a half of fire.
		expect(dent * msPerRound).toBeLessThanOrEqual(1500);
		expect(hits.filter((h) => h.kind === 'dent')).toHaveLength(1);
	});

	it('empties it, lighting its fuse (#1853), before one full charge of the pod runs out', () => {
		const { hits, damage } = fire(fullCharge);
		expect(hits.filter((h) => h.kind === 'ignite')).toHaveLength(1);
		expect(damage.isBurning(CAR)).toBe(true);
		const blast = hits.findIndex((h) => h.kind === 'ignite');
		expect(blast).toBeLessThan(fullCharge);
		expect(blast).toBeGreaterThan(hits.findIndex((h) => h.kind === 'dent'));
	});
});
