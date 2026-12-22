/**
 * The hardware on the Prometheus's flight deck (#2457, David's verdict on
 * #2440): tank farms, vent houses, dishes, radio masts and machinery built up
 * from EH98's Hard-Surface Kitbash plating (the sealed `deckgear` kit), down
 * both sides of the launch lane.
 *
 * Laid from the parked fighter (intro/launch `catapultX`), so nearly all of it
 * stands ahead of the start and goes by on the takeoff run. Three rows a side:
 * low pipe runs nearest the lane, which give the run its speed; machinery
 * behind them; and the tallest, half as big again, toward the deck's edges.
 *
 * Whatever stands over `solidOver` is solid, in the box it is drawn in
 * (`spaceHull`): the fighter, the Guardian, the wheels and every round meet it
 * as they meet the hull.
 *
 * Engine-free: render/spaceDressView.ts draws it.
 */
import { seeded } from './breach/random';
import { ITEM_SIZES, type DeckGearItem } from './city/kits';
import type { Placement } from './city/dressing';
import type { Box } from './collision/proxy';
import { hullProxies } from './collision/sdf1b';
import { catapultX, defaultIntroTuning, PROMETHEUS_DECK } from './intro/launch';

/** The tuning, in one place: every figure is a taste guess, cheap to change. Metres. */
export const DECK_GEAR = {
	/** Nothing stands closer to the middle of the launch lane than this: the wings, the strobes and the title's camera pass inside it. */
	laneClear: 50,
	/** Each row: how far its middles are from the lane's, how far apart along it, and how big its clusters are. */
	kerb: { out: 57, every: 72, size: 1 },
	inner: { out: 88, every: 84, size: 1 },
	outer: { out: [142, 178] as readonly [number, number], every: 104, size: 1.5 },
	/** The first stands this far ahead of the parked fighter, the last this far short of the deck's end. */
	ahead: 24,
	short: 34,
	/** One more cluster of the inner row each side stands this far behind the fighter, for the title's view. */
	behind: 70,
	/** What rises less than this off the deck is only drawn. */
	solidOver: 1.5
} as const;

const DECK_GEAR_SEED = 2457;

/**
 * One piece of a cluster, in the cluster's own frame: x along the lane, z
 * toward it, `y` off the deck. `scale` is on the pack's hand-sized part.
 */
interface Part {
	readonly item: DeckGearItem;
	readonly x: number;
	readonly z: number;
	readonly y?: number;
	readonly scale: number;
	readonly stretch?: number;
	readonly tall?: number;
}

/** A plated deckhouse: the raised panel pulled up into a block `high` metres tall, `wide` square. */
const house = (wide: number, high: number, x = 0, z = 0): Part => ({
	item: 'plate',
	x,
	z,
	scale: wide,
	tall: high / (ITEM_SIZES['deckgear/plate']![1] * wide)
});

type ClusterKind = 'tanks' | 'vents' | 'dish' | 'mast' | 'machinery' | 'kerb';

const CLUSTERS: Readonly<Record<ClusterKind, readonly Part[]>> = {
	tanks: [
		house(24, 2),
		{ item: 'tank', x: 0, z: -6.4, y: 2, scale: 34 },
		{ item: 'tank', x: 0, z: 3, y: 2, scale: 34 },
		{ item: 'canister', x: -5, z: 9.6, y: 2, scale: 16 },
		{ item: 'canister', x: 5, z: 9.6, y: 2, scale: 16 },
		{ item: 'light', x: 0, z: 13, scale: 14 }
	],
	vents: [
		house(17, 6),
		{ item: 'mushroom', x: -4.5, z: 4, y: 6, scale: 20 },
		{ item: 'mushroom', x: 4.5, z: 4, y: 6, scale: 20 },
		{ item: 'fan', x: 0, z: -4, y: 6, scale: 20 },
		{ item: 'scoop', x: 15.5, z: 0, scale: 30 },
		{ item: 'light', x: 0, z: 9.5, scale: 14 }
	],
	dish: [
		house(13, 6.5),
		{ item: 'dish', x: 0, z: 0, y: 6.5, scale: 30 },
		{ item: 'greeble', x: -12.5, z: 0, scale: 26 }
	],
	mast: [
		house(12, 4),
		{ item: 'mast', x: 0, z: 0, y: 4, scale: 42 },
		{ item: 'radar', x: 14, z: 0, scale: 28 },
		{ item: 'stack', x: -12, z: 0, scale: 28 }
	],
	machinery: [
		{ item: 'heatsink', x: -10, z: -2, scale: 42 },
		{ item: 'greeble', x: 9, z: -2, scale: 40 },
		{ item: 'pipes', x: 0, z: 8, scale: 24, stretch: 3 }
	],
	kerb: [
		{ item: 'pipes', x: 0, z: 0, scale: 20, stretch: 3 },
		{ item: 'vented', x: -17, z: 0, scale: 9 },
		{ item: 'mushroom', x: -17, z: 0, y: 0.38, scale: 14 },
		{ item: 'light', x: 15, z: 0, scale: 14 }
	]
};

const INNER: readonly ClusterKind[] = ['tanks', 'vents', 'machinery'];
const OUTER: readonly ClusterKind[] = ['mast', 'tanks', 'dish', 'vents'];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function lay(): Placement[] {
	const G = DECK_GEAR;
	const D = PROMETHEUS_DECK;
	const rnd = seeded(DECK_GEAR_SEED);
	const out: Placement[] = [];
	const park = catapultX(defaultIntroTuning);
	const from = park + G.ahead;
	const to = D.deckEndX - G.short;
	const stand = (kind: ClusterKind, x: number, off: number, side: -1 | 1, size: number) => {
		// Port's +z is toward the lane already; starboard is turned about.
		const yaw = side < 0 ? 0 : Math.PI;
		const turn = -side;
		for (const p of CLUSTERS[kind])
			out.push({
				item: `deckgear/${p.item}`,
				x: x + turn * p.x * size,
				y: D.top + (p.y ?? 0) * size,
				z: D.z + side * off + turn * p.z * size,
				yaw,
				scale: p.scale * size,
				...(p.stretch ? { stretch: p.stretch } : {}),
				...(p.tall ? { tall: p.tall } : {}),
				prop: -1,
				still: true
			});
	};
	for (const side of [-1, 1] as const) {
		const starboard = side > 0;
		// The two sides are half a step apart, so they never stand in pairs.
		const row = (every: number, put: (x: number, i: number) => void) => {
			const first = from + (starboard ? every / 2 : 0);
			for (let i = 0; first + i * every <= to; i++) put(first + i * every, i);
		};
		row(G.kerb.every, (x) => stand('kerb', x, G.kerb.out, side, G.kerb.size));
		row(G.inner.every, (x, i) =>
			stand(INNER[(i + (starboard ? 1 : 0)) % INNER.length]!, x, G.inner.out, side, G.inner.size)
		);
		row(G.outer.every, (x, i) =>
			stand(
				OUTER[(i + (starboard ? 2 : 0)) % OUTER.length]!,
				x,
				lerp(G.outer.out[0], G.outer.out[1], rnd()),
				side,
				G.outer.size
			)
		);
		stand(starboard ? 'machinery' : 'vents', park - G.behind, G.inner.out, side, G.inner.size);
	}
	return out;
}

let laid: readonly Placement[] | null = null;

/** Every piece on the deck: the same every run. */
export function deckGear(): readonly Placement[] {
	return (laid ??= lay());
}

/** The box a piece is drawn in: the baked model's bounds, which the kit centres on its footprint. */
export function deckGearBox(p: Placement): Box {
	const [w, h, d] = ITEM_SIZES[p.item]!;
	const half = {
		x: (w / 2) * p.scale * (p.stretch ?? 1),
		y: (h / 2) * p.scale * (p.tall ?? 1),
		z: (d / 2) * p.scale
	};
	return {
		center: { x: p.x, y: p.y + half.y, z: p.z },
		half,
		orientation: { x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }
	};
}

/** Whether a piece stops what flies into it: all but the lights and plates lying on the deck. */
export function deckGearSolid(p: Placement): boolean {
	const box = deckGearBox(p);
	return box.center.y + box.half.y - PROMETHEUS_DECK.top > DECK_GEAR.solidOver;
}

/** The pieces drawn: on low power the solid ones alone, so nothing solid is ever unseen. */
export function deckGearDrawn(lowPower: boolean): readonly Placement[] {
	return lowPower ? deckGear().filter(deckGearSolid) : deckGear();
}

let hull: { readonly sealed: readonly Box[]; readonly open: readonly Box[] } | null = null;

/**
 * What the space run collides with: the ship's own boxes (collision/sdf1b
 * `hullProxies`), sealed and with the breach open, then the deck's hardware.
 * Built on first use, not at load: intro/launch and city/pick lead back here.
 */
export function spaceHull(): { readonly sealed: readonly Box[]; readonly open: readonly Box[] } {
	if (!hull) {
		const ship = hullProxies();
		const gear = deckGear().filter(deckGearSolid).map(deckGearBox);
		hull = { sealed: [...ship.sealed, ...gear], open: [...ship.open, ...gear] };
	}
	return hull;
}
