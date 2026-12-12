/**
 * The city's decks as fire and sight read them (#934): every slab the pilot or
 * a Veritech can stand on over the street, and the tram stations' canopies.
 * Walking always stood on these (core/city/biome cityProxies); the intruder's
 * rounds and eyes read only the buildings, so a round from under a bridge
 * flew up through it into whoever stood on top. Now a deck stops a round, a
 * shell's blast and a look from either side, the way a wall does.
 *
 * Only the slabs: a footbridge's rails, the highway's barriers and the
 * columns under them are left out, so a pilot on a deck is no harder to see
 * from the deck's own level than they were.
 *
 * Engine-free: the roam brain (guide/roam), the learned minds (mind/world)
 * and the run's hit tests (run.ts) share it.
 */
import { box, raycast, type Box } from '../collision/proxy';
import { length, sub, type Vec3 } from '../math';
import type { CityLayout, DeckSpan, Highway } from './layout';
import { levelsOf, OVERPASS, TRAM } from './levels';

/** A footbridge's deck, its walkway down to its underside, metres (render/city/build draws it). */
export const FOOTBRIDGE_DECK = 1.2;

const span = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box =>
	box(
		{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
		{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
	);

/** One piece of the highway's road slab, deck underside to road surface, turned to its heading. */
export function highwaySlab(hw: Highway, s: DeckSpan): Box {
	const y0 = hw.y - hw.depth;
	return box(
		{ x: s.x, y: (y0 + hw.y) / 2, z: s.z },
		{ x: hw.width / 2, y: hw.depth / 2, z: s.length / 2 },
		{ x: 0, y: Math.sin(s.yaw / 2), z: 0, w: Math.cos(s.yaw / 2) }
	);
}

/**
 * Every deck in `layout`: the footbridges', the road bridges' (#297), the
 * highway's road, the tram's beam, its stations' platforms and their canopies.
 */
export function deckBoxes(layout: CityLayout): Box[] {
	const out: Box[] = [];
	for (const b of layout.bridges)
		out.push(span(b.x0, b.x1, b.y - FOOTBRIDGE_DECK, b.y, b.z0, b.z1));
	const hw = layout.highway;
	if (hw) for (const s of hw.spans) out.push(highwaySlab(hw, s));
	const lv = levelsOf(layout);
	for (const o of lv.overpasses) out.push(span(o.x0, o.x1, o.y - OVERPASS.depth, o.y, o.z0, o.z1));
	const tram = lv.tram;
	if (tram) {
		const { y, z } = tram;
		const half = TRAM.beam / 2;
		out.push(span(tram.x0, tram.x1, y - TRAM.depth, y, z - half, z + half));
		const edge = half + 0.3;
		for (const s of tram.stations) {
			out.push(span(s.x0, s.x1, y - 1, y + TRAM.floor, z + edge, z + edge + TRAM.platform));
			out.push(span(s.x0, s.x1, y - 1, y + TRAM.floor, z - edge - TRAM.platform, z - edge));
			const roof = y + TRAM.canopy;
			const across = edge + TRAM.platform;
			out.push(span(s.x0 + 2, s.x1 - 2, roof, roof + 0.6, z - across, z + across));
		}
	}
	return out;
}

/** The decks, by `GRID` m cell of their footprint: a lookup, not a sweep. */
export interface Decks {
	readonly boxes: readonly Box[];
	readonly grid: ReadonlyMap<number, readonly number[]>;
}

const GRID = 32;
const cellOf = (v: number) => Math.floor(v / GRID);
const key = (cx: number, cz: number) => (cx + 2048) * 4096 + (cz + 2048);

/** `boxes` (deckBoxes) indexed by the cells their footprints cover. */
export function decksOf(boxes: readonly Box[]): Decks {
	const grid = new Map<number, number[]>();
	boxes.forEach((b, k) => {
		// The footprint of a turned box: its corners' reach on x and z.
		const c = Math.abs(b.orientation.w * b.orientation.w - b.orientation.y * b.orientation.y);
		const s = Math.abs(2 * b.orientation.w * b.orientation.y);
		const ex = b.half.x * c + b.half.z * s;
		const ez = b.half.x * s + b.half.z * c;
		for (let cx = cellOf(b.center.x - ex); cx <= cellOf(b.center.x + ex); cx++)
			for (let cz = cellOf(b.center.z - ez); cz <= cellOf(b.center.z + ez); cz++) {
				const at = key(cx, cz);
				const list = grid.get(at);
				if (list) list.push(k);
				else grid.set(at, [k]);
			}
	});
	return { boxes, grid };
}

/** The decks of `layout`, indexed. */
export function cityDecks(layout: CityLayout): Decks {
	return decksOf(deckBoxes(layout));
}

/**
 * How far along the unit ray from `origin` the first deck is, within `reach`;
 * null for none. Walks the cells under the ray, each deck tried once.
 */
export function deckHit(decks: Decks, origin: Vec3, dir: Vec3, reach: number): number | null {
	if (!decks.boxes.length || reach <= 0) return null;
	const flat = Math.hypot(dir.x, dir.z) * reach;
	const samples = Math.max(1, Math.ceil(flat / (GRID / 2)));
	const seen = new Set<number>();
	let best: number | null = null;
	for (let i = 0; i <= samples; i++) {
		const f = (i / samples) * reach;
		const x = origin.x + dir.x * f;
		const z = origin.z + dir.z * f;
		// The cell and its neighbours: a sample every half cell never skips a corner.
		for (let cx = cellOf(x) - 1; cx <= cellOf(x) + 1; cx++)
			for (let cz = cellOf(z) - 1; cz <= cellOf(z) + 1; cz++)
				for (const k of decks.grid.get(key(cx, cz)) ?? []) {
					if (seen.has(k)) continue;
					seen.add(k);
					const d = raycast([decks.boxes[k]!], origin, dir, best ?? reach);
					if (d !== null && (best === null || d < best)) best = d;
				}
	}
	return best;
}

/** A hair off each end, so a point on a deck's surface is not hidden by that deck. */
const SKIN = 0.05;

/**
 * Whether no deck stands between `from` and `to`. `short` metres short of
 * `to`, as the buildings' line is (guide/alert clearLine), so a pilot whose
 * soles are on a deck is seen from above it.
 */
export function decksClear(decks: Decks | undefined, from: Vec3, to: Vec3, short = 0): boolean {
	if (!decks?.boxes.length) return true;
	const line = sub(to, from);
	const reach = length(line);
	if (reach < 1e-6) return true;
	const dir = { x: line.x / reach, y: line.y / reach, z: line.z / reach };
	const start = { x: from.x + dir.x * SKIN, y: from.y + dir.y * SKIN, z: from.z + dir.z * SKIN };
	return deckHit(decks, start, dir, reach - SKIN - Math.max(short, SKIN)) === null;
}
