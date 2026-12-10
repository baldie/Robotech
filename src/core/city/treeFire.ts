/**
 * Burning trees (#480): a tree shot down, or felled by a missile's burst,
 * burns where it lies. Flames along its trunk for a while, smoke rising off it
 * a while longer, and the tree charring black as it goes; the charred tree
 * stays for the run. Engine-free: the fire's clock, the pool its puffs come
 * from, and where they burn. render/city/breakablesView draws the pool (one
 * draw call, on the soft smoke system of #402) and the char (the props' own
 * shader).
 *
 * The pool is fixed: a few fire slots, each with its own flame and smoke
 * emitters and caps, so a street of burning trees costs no more than the
 * slots. Past them, a new fire takes the oldest slot (its puffs already in the
 * air finish their lives); that tree still chars, it only stops smoking.
 *
 * Taste call (colour-lighting, pacing): every number is a guess, not yet seen
 * by David.
 */
import { FIRE } from '../smoke/column';
import {
	addEmitter,
	createSmokeSystem,
	steadyRate,
	stepSmoke,
	type Emitter,
	type SmokeSpec,
	type SmokeSystem
} from '../smoke/system';
import type { Vec3 } from '../math';

export const TREE_FIRE = {
	/** Seconds after it catches: the flames go out, then the smoke, and by this it is charred through. */
	flameS: 12,
	smokeS: 20,
	charS: 6,
	/** Trees burning at once, and each one's live puffs: flames per emitter, and smoke. */
	slots: { desktop: 6, lowPower: 3 },
	cap: { desktop: { flame: 10, smoke: 22 }, lowPower: { flame: 6, smoke: 10 } },
	/** Where its flames burn along the trunk, as shares of its length from the foot, and its smoke. */
	flames: [0.3, 0.65],
	smokeAt: 0.5,
	/** Metres over the trunk line the flames and smoke start from. */
	over: 0.4
} as const;

/** Flames licking along a fallen trunk: the evacuation's fire (#336), a little smaller and wider spread. */
export const TREE_FLAME: SmokeSpec = {
	...FIRE,
	size: [1.15, 0.4],
	rise: 3.4,
	spread: 1.4
};

/** Thick dark smoke off a burning tree, lightening as it rises and thins. */
export const TREE_SMOKE: SmokeSpec = {
	life: [3.5, 6],
	size: [0.9, 3.4],
	sizeJitter: [0.8, 1.2],
	rise: 2.4,
	scatter: 0.6,
	drag: 1.2,
	spread: 1.3,
	wind: [0.25, 0.1],
	spin: 0.4,
	alpha: 0.62,
	fadeIn: 0.08,
	fadeOut: 0.55,
	tone: [1, 0.3],
	flame: false
};

/** How burnt a tree is `ageS` seconds after it caught: 0 whole, 1 charred through. */
export function charAt(ageS: number): number {
	if (!(ageS > 0)) return 0;
	const x = Math.min(1, ageS / TREE_FIRE.charS);
	return x * (2 - x);
}

/** Whether the flames and the smoke are going `ageS` seconds after it caught. */
export function burnAt(ageS: number): { flame: boolean; smoke: boolean } {
	return {
		flame: ageS >= 0 && ageS < TREE_FIRE.flameS,
		smoke: ageS >= 0 && ageS < TREE_FIRE.smokeS
	};
}

interface Slot<K> {
	key: K | null;
	/** When it caught, seconds on the fires' clock. */
	startS: number;
	readonly flames: readonly Emitter[];
	readonly smoke: Emitter;
}

/** Where a burning tree lies now: its trunk from foot to top. */
export type TrunkAt<K> = (key: K) => { readonly foot: Vec3; readonly top: Vec3 } | null;

/** The pooled fires, keyed by whatever names a tree (a placement). */
export class TreeFires<K> {
	system: SmokeSystem;
	private slots: Slot<K>[] = [];
	private readonly caps: { flame: number; smoke: number };
	private readonly count: number;
	private readonly rnd: () => number;

	constructor(lowPower: boolean, rnd: () => number) {
		this.count = lowPower ? TREE_FIRE.slots.lowPower : TREE_FIRE.slots.desktop;
		this.caps = lowPower ? TREE_FIRE.cap.lowPower : TREE_FIRE.cap.desktop;
		this.rnd = rnd;
		this.system = this.build();
	}

	/** The pool's whole capacity: two triangles a puff, the most it can ever draw. */
	get capacity(): number {
		return this.system.capacity;
	}

	private build(): SmokeSystem {
		const per = this.caps.flame * TREE_FIRE.flames.length + this.caps.smoke;
		const system = createSmokeSystem(this.count * per, this.rnd);
		const flameLife = (TREE_FLAME.life[0] + TREE_FLAME.life[1]) / 2;
		const smokeLife = (TREE_SMOKE.life[0] + TREE_SMOKE.life[1]) / 2;
		const at = { x: 0, y: 0, z: 0 };
		this.slots = [];
		for (let i = 0; i < this.count; i++)
			this.slots.push({
				key: null,
				startS: -Infinity,
				flames: TREE_FIRE.flames.map(() =>
					addEmitter(system, TREE_FLAME, {
						at,
						cap: this.caps.flame,
						rate: steadyRate(this.caps.flame, flameLife, 0.85),
						on: false
					})
				),
				smoke: addEmitter(system, TREE_SMOKE, {
					at,
					cap: this.caps.smoke,
					rate: steadyRate(this.caps.smoke, smokeLife, 0.9),
					on: false
				})
			});
		return system;
	}

	/** Trees with a fire slot now, burning or smoking. */
	get lit(): number {
		return this.slots.filter((s) => s.key !== null).length;
	}

	/** Whether `key` has a slot. */
	has(key: K): boolean {
		return this.slots.some((s) => s.key === key);
	}

	/**
	 * Sets `key` burning from `startS`: a free slot, or one whose smoke is
	 * done, or else the oldest fire's.
	 */
	ignite(key: K, startS: number): void {
		let slot = this.slots.find((s) => s.key === null);
		if (!slot) slot = this.slots.reduce((a, b) => (b.startS < a.startS ? b : a));
		for (const e of slot.flames) e.on = false;
		slot.smoke.on = false;
		slot.key = key;
		slot.startS = startS;
	}

	/**
	 * A step to `nowS` (`dtS` long): each fire's emitters follow its trunk and
	 * go out on time, and the puffs are born and die.
	 */
	frame(nowS: number, dtS: number, trunk: TrunkAt<K>): void {
		for (const slot of this.slots) {
			if (slot.key === null) continue;
			const age = nowS - slot.startS;
			const line = trunk(slot.key);
			const { flame, smoke } = burnAt(age);
			if (!line || !smoke) {
				for (const e of slot.flames) e.on = false;
				slot.smoke.on = false;
				if (!line || age >= TREE_FIRE.smokeS) slot.key = null;
				continue;
			}
			const place = (e: Emitter, share: number) => {
				e.x = line.foot.x + (line.top.x - line.foot.x) * share;
				e.y = line.foot.y + (line.top.y - line.foot.y) * share + TREE_FIRE.over;
				e.z = line.foot.z + (line.top.z - line.foot.z) * share;
			};
			slot.flames.forEach((e, i) => {
				place(e, TREE_FIRE.flames[i]!);
				e.on = flame;
			});
			place(slot.smoke, TREE_FIRE.smokeAt);
			slot.smoke.on = true;
		}
		if (dtS > 0) stepSmoke(this.system, nowS, dtS);
	}

	/** A new run: every fire out and every puff gone. */
	clear(): void {
		this.system = this.build();
	}
}
