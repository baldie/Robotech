/**
 * Crates left against the Earth town's houses (#2896): something for the hand
 * blaster to break, and a step up to a window. The city's own breaking crates
 * (#1210), on a random stream of their own, so nothing else in the town moves.
 *
 * Engine-free. Every number is a guess (taste:pacing), not yet seen by David.
 */
import { seeded } from '../breach/random';
import { doorwayAt } from '../city/doorways';
import type { Placement } from '../city/dressing';
import { itemSize, type ItemRef } from '../city/kits';
import { SIDEWALK, type CityLayout } from '../city/layout';
import { atOfficeStair } from './officeStair';

export const CRATES = {
	/** About this share of the houses have a pile. */
	share: 0.45,
	/** A pile's middle stands this far (m) off the wall. */
	off: 0.8,
	/** ...and this far (m) clear of everything else that stands in the town. */
	clear: 1.2,
	/** ...and this far (m) off the office's outside stair, so the pilot can walk round to it (#4216). */
	stair: 0.8
} as const;

const KINDS: readonly ItemRef[] = [
	'breakprops/crate',
	'breakprops/crate-large',
	'breakprops/crate-long'
];
/** Half a footprint's diagonal (m): how far from its middle an item reaches, however it is turned. */
const reachOf = (item: ItemRef) => Math.hypot(itemSize(item)[0], itemSize(item)[2]) / 2;

/** The piles in `layout`, clear of its roads, doorways, office stair and `standing` things. */
export function leftCrates(layout: CityLayout, standing: readonly Placement[]): Placement[] {
	const rnd = seeded((layout.seed ^ 0x2896_c8) >>> 0);
	const out: Placement[] = [];
	/** Room for a thing reaching `r` round (x, z): off the streets and the doors' ways out, clear of the rest. */
	const free = (x: number, z: number, r: number) =>
		layout.streets.every((s) => {
			const [along, across] = s.axis === 'x' ? [x, z] : [z, x];
			const off = Math.abs(across - s.at) - s.width / 2 - SIDEWALK;
			return off > r || along < s.from - r || along > s.to + r;
		}) &&
		!doorwayAt(layout, x, z, r) &&
		!atOfficeStair(layout.officeStair, x, z, r + CRATES.stair) &&
		[...standing, ...out].every((p) => Math.hypot(p.x - x, p.z - z) > r + CRATES.clear);
	for (const { lot } of layout.buildings) {
		// Every draw is made whatever comes of it, so one house's pile never moves another's.
		const wanted = rnd() < CRATES.share;
		const first = Math.floor(rnd() * 4);
		const along = 0.2 + rnd() * 0.6;
		const kinds = [0, 1].map(() => KINDS[Math.floor(rnd() * KINDS.length)]!);
		const turns = [rnd() - 0.5, rnd() - 0.5];
		const pair = rnd() < 0.5;
		if (!wanted) continue;
		for (let k = 0; k < 4; k++) {
			const side = (first + k) % 4;
			const x = side === 0 ? lot.x0 - CRATES.off : lot.x1 + CRATES.off;
			const z = side === 2 ? lot.z0 - CRATES.off : lot.z1 + CRATES.off;
			const by = side < 2;
			const at = by
				? { x, z: lot.z0 + (lot.z1 - lot.z0) * along }
				: { x: lot.x0 + (lot.x1 - lot.x0) * along, z };
			if (!free(at.x, at.z, reachOf(kinds[0]!))) continue;
			const put = (k: number, x: number, z: number) =>
				out.push({ item: kinds[k]!, x, y: 0, z, yaw: turns[k]! * 0.8, scale: 1, prop: -1 });
			// A second beside the first, along the same wall, where that is free too.
			const next = reachOf(kinds[0]!) + reachOf(kinds[1]!) + 0.05;
			const beside = by ? { x: at.x, z: at.z + next } : { x: at.x + next, z: at.z };
			const held = by ? beside.z < lot.z1 : beside.x < lot.x1;
			const room = pair && held && free(beside.x, beside.z, reachOf(kinds[1]!));
			put(0, at.x, at.z);
			if (room) put(1, beside.x, beside.z);
			break;
		}
	}
	return out;
}
