// What stands behind a shop's sign (#1487): the checks shared by the seeded
// sample (signedFronts.test.ts) and the whole city on more seeds
// (signedFronts.sweep.test.ts). David, from play (2026-12-14): a shop signed
// MARKET showed an office through its glass. The sign wins: behind every
// shopfront sign stands that kind's floor, never the office pack's.
// Plain checks gathered into lists, one expect each at the end (#472).
import type { Placement } from './dressing';
import { interiorFor, type Interior } from './interior';
import type { CityLayout, Sign } from './layout';
import { furnishOfficeFloor } from './office';
import { fitOf, fixtureItem, shopFitOf, shopUnits } from './shopFit';
import { DRAGON_ITEMS } from './whiteDragon';

/** What the office pack and the flats stand on a floor: never behind a shop's sign. */
export const isOfficeFurniture = (item: string): boolean =>
	item.startsWith('office/') || item.startsWith('furniture/');

/** How far behind its sign a shop's floor is looked at (m): a passer-by's look through the glass. */
export const LOOK = { from: 0.4, to: 8, side: 0.5 } as const;

/** Is (x, z) behind sign `s`: inside its facade, within `LOOK.to`, across the sign's width? */
export function behindSign(s: Sign, x: number, z: number): boolean {
	const out = [Math.sin(s.yaw), Math.cos(s.yaw)] as const;
	const along = [Math.cos(s.yaw), -Math.sin(s.yaw)] as const;
	const dx = x - s.x,
		dz = z - s.z;
	const v = -(dx * out[0] + dz * out[1]);
	const u = dx * along[0] + dz * along[1];
	return v > LOOK.from && v < LOOK.to && Math.abs(u) < s.width / 2 - LOOK.side;
}

export interface SignTally {
	/** Shopfront signs looked behind, and those with their kind's fixtures there, by kind. */
	signs: Map<string, { seen: number; fitted: number }>;
	/** The plans and lot kinds seen under a sign. */
	plans: Set<string>;
}

export const newSignTally = (): SignTally => ({ signs: new Map(), plans: new Set() });

/** Every shopfront sign of the layout: the furniture behind it is its kind's, never the office's. */
export function checkSignedFronts(
	layout: CityLayout,
	bad: string[],
	tally: SignTally,
	interior: (id: number) => Interior = (id) => interiorFor(layout, id),
	/** Which buildings' floors to look behind: every signed one by default. */
	look: (id: number) => boolean = () => true
): void {
	const byBuilding = new Map<number, Sign[]>();
	for (const s of layout.signs) {
		if (s.roof || s.building === undefined || s.building < 0) continue;
		const b = layout.buildings[s.building];
		if (!b) continue;
		// A pre-built building (#1295, #1381) carries no sign of the city's: its old building's went with it.
		if (b.prefab) bad.push(`seed ${layout.seed}: a ${s.label} sign on pre-built ${s.building}`);
		if (b.depot || !look(s.building)) continue;
		byBuilding.set(s.building, [...(byBuilding.get(s.building) ?? []), s]);
	}
	for (const [id, signs] of byBuilding) {
		const inside = interior(id);
		const floor = inside.floors[0];
		if (!floor) continue;
		const b = layout.buildings[id]!;
		tally.plans.add(
			`${floor.plan}${b.prefab?.open ? ' walk-in' : ''}${b.tallLobby ? ' tall' : ''}${signs.length > 1 ? ' corner' : ''}`
		);
		// What a unit's back wall hides from the street it fronts: the back of house behind it.
		const units = shopUnits(inside, 0);
		const hidden = (p: Placement, sign: Sign) =>
			units.some((x) => {
				if (x.n[0] * Math.sin(sign.yaw) + x.n[1] * Math.cos(sign.yaw) > -0.99) return false;
				const q = [p.x - x.door[0], p.z - x.door[1]] as const;
				const s = q[0] * x.u[0] + q[1] * x.u[1],
					v = q[0] * x.n[0] + q[1] * x.n[1];
				return s > x.left && s < x.right && v > x.depth;
			});
		const placed: Placement[] = [...furnishOfficeFloor(inside, 0), ...shopFitOf(inside, 0)];
		for (const s of signs) {
			const at = `seed ${layout.seed} building ${id} (${floor.plan}) ${s.label} sign`;
			const behind = placed.filter((p) => behindSign(s, p.x, p.z) && !hidden(p, s));
			// The White Dragon's restaurant (#1318) borrows a few office pieces (cups, mugs, the till's
			// calculator) on purpose; anything else of the office pack behind its signs is still a fault.
			const borrowed = new Set<string>(inside.dragon ? Object.values(DRAGON_ITEMS) : []);
			const office = behind.filter((p) => isOfficeFurniture(p.item) && !borrowed.has(p.item));
			if (office.length)
				bad.push(
					`${at}: office behind it (${[...new Set(office.map((p) => p.item))].slice(0, 4).join(', ')})`
				);
			// The kind on the sign is the kind the floor is fitted as.
			if (inside.shop !== s.label && !(inside.shop && s.drawn === inside.shop))
				bad.push(`${at}: the floor is fitted as ${inside.shop ?? 'no shop'}`);
			const own = new Set<string>([
				...(inside.dragon ? [] : fitOf(s.label)).flatMap((p) =>
					[p.item, ...(p.or ? [p.or] : [])].map(fixtureItem)
				),
				...borrowed
			]);
			const t = tally.signs.get(s.label) ?? { seen: 0, fitted: 0 };
			t.seen++;
			if (behind.some((p) => own.has(p.item))) t.fitted++;
			tally.signs.set(s.label, t);
		}
	}
}

/** The kinds with a fit of their own whose fixtures stand behind fewer than `share` of their signs. */
export function thinKinds(tally: SignTally, share: number): string[] {
	const thin: string[] = [];
	for (const [kind, t] of tally.signs)
		if (fitOf(kind).length && t.fitted < t.seen * share)
			thin.push(`${kind}: ${t.fitted} of ${t.seen}`);
	return thin;
}
