// The checks behind signBands.test.ts and signBands.sweep.test.ts (#1386, #472):
// shop signs off the first floor's windows where the wall has a clear band.
// Not a test file itself.
import { expect } from 'vitest';
import type { CityLayout, Facade, Sign } from './layout';
import { panesOf } from './relief';
import { cityLayout } from './simCity';
import { placeSign, SIGN_BAND, signWall, type SignMove } from './signBands';
import { facetsOf } from './stairFrame';
import { hasTallLobby } from './tallLobby';

/** A seed's city as the game lays it, and as it was before (#1386: `?signband=off`). */
export function signCity(seed: number): { before: CityLayout; after: CityLayout } {
	return { before: cityLayout('?signband=off', seed), after: cityLayout('', seed) };
}

/** The shopfront signs: on a building's wall, not a roof's billboard. */
export const shopSignsOf = (layout: CityLayout): number[] =>
	layout.signs.flatMap((s, i) =>
		!s.roof && s.building !== undefined && s.building >= 0 ? [i] : []
	);

/**
 * Whether a board stands in front of a pane, read straight from the facade's
 * glass table (relief `panesOf`) on every wall of its building in line with it,
 * in world coordinates: no helper of signBands in the way.
 */
export function boardOverPane(layout: CityLayout, s: Sign): boolean {
	const b = layout.buildings[s.building!]!;
	const ground = Math.min(...b.parts.map((q) => q.y0));
	const n: [number, number] = [Math.sin(s.yaw), Math.cos(s.yaw)];
	const along: [number, number] = [Math.cos(s.yaw), -Math.sin(s.yaw)];
	const e = 0.02;
	return b.parts.some((p, part) => {
		if (p.shape === 'cylinder') return false;
		return facetsOf(p, () => false).some((f) => {
			if (f.out[0] * n[0] + f.out[1] * n[1] < 0.999) return false;
			if (Math.abs((s.x - f.a[0]) * f.out[0] + (s.z - f.a[1]) * f.out[1]) > 0.05) return false;
			const len = Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]);
			const dir = [(f.b[0] - f.a[0]) / len, (f.b[1] - f.a[1]) / len];
			return panesOf(p, f, ground, part === 0 && hasTallLobby(b)).some((r) => {
				const t = [r.u0, r.u1].map(
					(u) => (f.a[0] + dir[0]! * u - s.x) * along[0] + (f.a[1] + dir[1]! * u - s.z) * along[1]
				);
				const t0 = Math.min(...t),
					t1 = Math.max(...t);
				return (
					t0 < s.width / 2 - e &&
					t1 > -s.width / 2 + e &&
					r.y0 < s.y + s.height - e &&
					r.y1 > s.y + e
				);
			});
		});
	});
}

/**
 * Whether a board of this sign's width could stand anywhere clear on its wall,
 * at the smallest it may shrink to: a scan up the wall every 5 cm, against the
 * same panes (with their margin), awnings and doors signBands reads.
 */
export function anyClearSpot(layout: CityLayout, s: Sign): boolean {
	const wall = signWall(layout, s);
	if (!wall) return false;
	const h = s.height * SIGN_BAND.minScale;
	const lo = wall.ground + SIGN_BAND.floor;
	const hi = Math.min(wall.top, wall.ground + SIGN_BAND.reach);
	const cuts = [
		...wall.panes
			.filter((r) => -s.width / 2 < r.s1 + SIGN_BAND.side && s.width / 2 > r.s0 - SIGN_BAND.side)
			.map((r) => [r.y0 - SIGN_BAND.margin, r.y1 + SIGN_BAND.margin] as const),
		...wall.blocks.map((r) => [r.y0, r.y1] as const)
	];
	for (let y = lo; y + h <= hi + 1e-9; y += 0.05)
		if (!cuts.some(([a, b]) => y < b - 1e-6 && y + h > a + 1e-6)) return true;
	return false;
}

export interface SignTally {
	readonly moves: Map<SignMove, number>;
	/** Signs over a pane before, and after. */
	over: { before: number; after: number };
	/** By the shop's facade: which moves each saw. */
	readonly byFacade: Map<Facade, Set<SignMove>>;
}

export const newTally = (): SignTally => ({
	moves: new Map(),
	over: { before: 0, after: 0 },
	byFacade: new Map()
});

/**
 * Every rule, on the shop signs `which` (indices into `layout.signs`) of one
 * city: a sign over a window moves off it wherever its wall has a clear band;
 * one with none keeps today's place; none moves off its wall, grows, shrinks
 * past `minScale`, or drops onto the shopfront's glass; and the city's sign
 * list matches `placeSign` one for one.
 */
export function expectSignBands(
	city: { before: CityLayout; after: CityLayout },
	which: readonly number[],
	tally: SignTally = newTally()
): SignTally {
	const { before, after } = city;
	expect(after.signs.length).toBe(before.signs.length);
	const bad: string[] = [];
	for (const i of which) {
		const was = before.signs[i]!;
		const now = after.signs[i]!;
		const { sign, move } = placeSign(before, was);
		const what = `sign ${i} '${was.label}' (building ${was.building}, ${move})`;
		tally.moves.set(move, (tally.moves.get(move) ?? 0) + 1);
		const facade = before.buildings[was.building!]!.parts[0]!.facade;
		const seen = tally.byFacade.get(facade) ?? new Set<SignMove>();
		seen.add(move);
		tally.byFacade.set(facade, seen);
		if (JSON.stringify(sign) !== JSON.stringify(now))
			bad.push(`${what}: the city's is not placeSign's`);
		// Its own wall: same spot on plan, same way round, same name.
		if (now.x !== was.x || now.z !== was.z || now.yaw !== was.yaw || now.label !== was.label)
			bad.push(`${what}: left its spot on the wall`);
		const scale = now.height / was.height;
		if (scale > 1 + 1e-9 || scale < SIGN_BAND.minScale - 1e-9)
			bad.push(`${what}: scaled ${scale.toFixed(2)}`);
		if (Math.abs(now.width / was.width - scale) > 1e-9) bad.push(`${what}: lettering stretched`);
		const overBefore = boardOverPane(before, was);
		const overAfter = boardOverPane(after, now);
		if (overBefore) tally.over.before++;
		if (overAfter) tally.over.after++;
		if (move === 'kept' || move === 'clear' || move === 'none') {
			if (now !== was && JSON.stringify(now) !== JSON.stringify(was)) bad.push(`${what}: moved`);
		} else {
			const ground = Math.min(...before.buildings[was.building!]!.parts.map((q) => q.y0));
			if (now.y < ground + SIGN_BAND.floor - 1e-9) bad.push(`${what}: down onto the shopfront`);
		}
		// The heart of it: where a clear spot exists, the board is off every pane.
		if (overAfter && anyClearSpot(before, was))
			bad.push(`${what}: over a pane though its wall has a clear band`);
		// And a sign kept over a window had nowhere to go.
		if (move === 'kept' && anyClearSpot(before, was)) bad.push(`${what}: kept with a clear band`);
		if (move === 'clear' && overBefore) bad.push(`${what}: called clear over a pane`);
	}
	expect(bad.slice(0, 20), `${bad.length} sign failures`).toEqual([]);
	return tally;
}

/** A sample of a city's shop signs: up to `per` on each facade, in sign order. */
export function sampleByFacade(layout: CityLayout, per: number): number[] {
	const count = new Map<Facade, number>();
	return shopSignsOf(layout).filter((i) => {
		const f = layout.buildings[layout.signs[i]!.building!]!.parts[0]!.facade;
		const k = count.get(f) ?? 0;
		count.set(f, k + 1);
		return k < per;
	});
}
