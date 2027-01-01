/**
 * What raises dust on Earth, and where: the rule of the dust trails (#3238), apart
 * from the puffs that show it (./dustTrails). The picture (render/city/dustView) and
 * what the Invid could see of it (earth/colony/trails, #4056) both go by this, so
 * neither can say there is dust where the other has none.
 *
 * It asks only how fast a thing goes, how it slides and what is under it: never who
 * looks, how it is drawn, or how good the graphics are. Engine-free, nothing random.
 *
 * Dry ground is sand and bare earth. The town has no water and no rain; grass and
 * paving raise none.
 */
import { streetPavedAt, type CityLayout } from '../city/layout';
import { inArmour, standsArmoured } from '../drive/armour';
import { CYCLONE_SIZE } from '../drive/cyclone';
import type { Drive, MovedCar } from '../drive/drive';
import { landTop, outwards, RINGS } from '../earth/land';
import { tunnelAt } from '../earth/passage';
import type { Vec3 } from '../math';

export const DUST_RAISED = {
	/** Speeds (m/s): nothing up to the first, the most from the second. */
	speed: { cyclone: [8, 50], invid: [5.5, 13] },
	/** Further over the ground than this (m), nothing is raised. */
	low: 0.6,
	/** Sliding round (#3587), it is as if it went this many times as fast. */
	fan: 2
} as const;

const ramp = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));

/** 0 to 1: how hard a Cyclone or an Invid going `speed` (m/s) raises dust. */
export const raisedAt = (who: keyof typeof DUST_RAISED.speed, speed: number): number => {
	const [from, full] = DUST_RAISED.speed[who];
	return ramp(Math.abs(speed), from, full);
};

/** Whether `at` is on a street's paving, on plan. */
export function onStreet(layout: Pick<CityLayout, 'streets'>, { x, z }: Vec3): boolean {
	return layout.streets.some((s) => {
		const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
		return (
			Math.abs(across - s.at) < s.width / 2 &&
			along > s.from &&
			along < s.to &&
			streetPavedAt(s, along)
		);
	});
}

/**
 * 0 to 1: how dusty the ground under `at` is. The land's rings wander as they
 * are drawn (render/city/land), so it starts where the last of the green has
 * given out and is all there by the sand. The storm needs no word here: its air
 * hides what is in it as it hides everything (render/sky/stormAir).
 */
export function dustGround(layout: Pick<CityLayout, 'land' | 'streets'>, at: Vec3): number {
	const { x, z } = at;
	if (!layout.land) return 0;
	const bare = ramp(outwards(x, z), RINGS.green[1], RINGS.sand[0]);
	if (bare <= 0 || tunnelAt(x, z)) return 0;
	if (onStreet(layout, at)) return 0;
	if (at.y - landTop(layout, x, z) > DUST_RAISED.low) return 0;
	return bare;
}

/** What throws it up: the back wheel, a sliding one's whole side, or the boots of one that skids into its armour (#3372). */
export interface Raised {
	readonly from: 'wheel' | 'side' | 'boots';
	/** Where it touches the ground. */
	readonly at: Vec3;
	/** As fast as it goes, for `raisedAt` (m/s). */
	readonly speed: number;
	/** `side`: how far either way of `at` it is raised (m). */
	readonly side?: { readonly x: number; readonly z: number };
}

/** Where a Cyclone's back wheel meets the ground. */
const backWheel = (p: Vec3, facing: number): Vec3 => ({
	x: p.x - Math.sin(facing) * CYCLONE_SIZE.hd * 0.8,
	y: p.y,
	z: p.z - Math.cos(facing) * CYCLONE_SIZE.hd * 0.8
});

/**
 * What of `d`, standing at `at` and facing `facing`, would raise dust, were the ground
 * dry and it fast enough. Null for one with no wheel or boot on the ground, for a wreck,
 * and for one that is no Cyclone. Folded into armour (#2915) it runs on its feet, and raises none.
 */
export function raisedBy(
	d: Pick<Drive, 'cls' | 'dead' | 'air' | 'vx' | 'vz' | 'slide' | 'armour'>,
	at: Vec3,
	facing: number
): Raised | null {
	if (d.cls !== 'cyclone' || d.dead || d.air) return null;
	const speed = Math.hypot(d.vx, d.vz);
	if (d.armour?.skid && standsArmoured(d)) return { from: 'boots', at, speed };
	if (d.slide && !d.slide.grips)
		return {
			...{ from: 'side', at, speed: speed * DUST_RAISED.fan },
			side: {
				x: Math.sin(facing) * CYCLONE_SIZE.hd * 0.8,
				z: Math.cos(facing) * CYCLONE_SIZE.hd * 0.8
			}
		};
	return inArmour(d) ? null : { from: 'wheel', at: backWheel(at, facing), speed };
}

/**
 * The Cyclones of `cars` that roll on with nobody on them (#3816), and what each raises: the
 * same for the picture and for whoever goes by the dust (#4056, #4065). `ridden` is the one with somebody on it.
 */
export function looseBikes(
	cars: readonly MovedCar[] | undefined,
	clsOf: (id: number) => Drive['cls'] | undefined,
	ridden?: number
): readonly { readonly id: number; readonly raised: Raised }[] {
	return (cars ?? []).flatMap((m) => {
		const cls = clsOf(m.id);
		if (!m.loose || !cls || m.id === ridden) return [];
		const { dead, vx = 0, vz = 0 } = m;
		const rolling = { cls, dead: dead || !!m.blown, vx, vz };
		const air = m.vy === undefined ? {} : { air: true as const };
		const raised = raisedBy({ ...rolling, ...air }, m, m.heading);
		return raised ? [{ id: m.id, raised }] : [];
	});
}
