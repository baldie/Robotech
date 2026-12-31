/**
 * Towns kept between runs (#4051). Laying one out is most of what a run costs before its
 * first tick, and the ground worked out from it is most of what the first ticks do; both
 * are the same every time. Only the town itself is kept: every run has rules, a street and
 * a record of its own.
 *
 * A town is lent again only if the last run left it as it was made: every box where it was,
 * nothing gone, nothing fallen. One that is not is thrown away, never mended.
 */
import { citySim, type CitySim } from '../../../../src/core/city/simCity';
import type { Box } from '../../../../src/core/collision/proxy';
import type { SwarmProfile } from '../../../../src/core/earth/swarm';
import type { Vec3 } from '../../../../src/core/math';
import type { SwarmCase } from '../cases';
import { runCase, type Sink, type Summary } from '../runner';

/** The numbers a run could change in a town, box by box: where each is, how big, how it is turned. */
function boxesOf({ world }: CitySim): Float64Array {
	const out: number[] = [];
	for (const { box, layers } of world.boxes) {
		out.push(layers);
		const { center: c, half: h, orientation: o, slope, chamfer } = box;
		out.push(c.x, c.y, c.z, h.x, h.y, h.z, o.x, o.y, o.z, o.w, slope?.drop ?? 0, chamfer ?? 0);
	}
	return Float64Array.from(out);
}

interface Kept {
	readonly sim: CitySim;
	readonly made: Float64Array;
	/** The rocks in the pass (#2905), each with the middle it was laid with. */
	readonly rocks: readonly { readonly box: Box; readonly center: Vec3 }[];
}
const keep = (sim: CitySim): Kept => ({
	...{ sim, made: boxesOf(sim) },
	rocks: sim.world.boxes.flatMap(({ box, rock }) => (rock ? [{ box, center: box.center }] : []))
});

/** Every step puts the rocks where the pass is shut, which is where they were laid but for rounding (m). */
const ROUNDING = 1e-9;

/**
 * Whether `sim` is as it was made. What a run breaks, fells or opens stays so to its end, so
 * looking then is enough. The rocks' last bits are put back first: a new town would start with them.
 */
function unchanged({ sim, made, rocks }: Kept): boolean {
	if (sim.world.gone?.size || sim.world.fallen?.size) return false;
	for (const { box, center } of rocks)
		if (Math.abs(box.center.y - center.y) < ROUNDING) box.center = center;
	const now = boxesOf(sim);
	return now.length === made.length && now.every((v, k) => Object.is(v, made[k]));
}

export class Scenes {
	/** By what they were laid out from, the one used longest ago first. */
	private readonly kept = new Map<string, Kept>();
	/** How many towns were laid out, lent again, and thrown away because a run had changed them. */
	readonly counts = { laid: 0, lent: 0, changed: 0 };

	/** `most`: how many towns are held at once. */
	constructor(private readonly most = 2) {
		if (!(Number.isInteger(most) && most >= 0)) throw new Error(`No room for ${most} towns`);
	}

	get size(): number {
		return this.kept.size;
	}

	/** `runCase` in every way, on a kept town where there is one. */
	run(c: SwarmCase, sink?: Sink, tells = false, orderLog = false, profile?: SwarmProfile): Summary {
		let used: { key: string; town: Kept } | null = null;
		const lay: typeof citySim = (...asked) => {
			const key = JSON.stringify(asked);
			let town = this.kept.get(key);
			// Out of the store while it is played on, so a run that throws leaves nothing behind.
			this.kept.delete(key);
			if (town) this.counts.lent++;
			else {
				const sim = citySim(...asked);
				town = keep(sim);
				this.counts.laid++;
			}
			used = { key, town };
			return town.sim;
		};
		const summary = runCase(c, sink, tells, orderLog, profile, lay);
		const { key, town } = used! as { key: string; town: Kept };
		if (unchanged(town)) this.kept.set(key, town);
		else this.counts.changed++;
		for (const old of this.kept.keys()) {
			if (this.kept.size <= this.most) break;
			this.kept.delete(old);
		}
		return summary;
	}
}
