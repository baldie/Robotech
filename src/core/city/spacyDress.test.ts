import { describe, expect, it } from 'vitest';
import { PILOT } from '../onfoot/pilot';
import { HOLD_JOIN } from './holdJoin';
import { itemTriangles } from './kits';
import { cityLayout } from './simCity';
import { spacySolids, type SpacyHangar } from './spacyHangar';
import { SPACY_DRESS, spacyDress, type WallPiece } from './spacyDress';

/**
 * Each piece's box in the pack's own frame, as the committed `bunkerdress` kit
 * holds it (decoded from public/assets/sealed/bunkerdress): y up, z out of the
 * wall for a wall piece; a run's piece lies along its +x, centred on its axis.
 */
const LOCAL: Record<string, { y: readonly [number, number]; z: readonly [number, number] }> = {
	'pipe-m-100': { y: [-0.119, 0.119], z: [-0.125, 0.125] },
	'pipe-m-200': { y: [-0.119, 0.119], z: [-0.125, 0.125] },
	'valve-m-gate': { y: [-0.13, 0.44], z: [-0.148, 0.148] },
	'pipe-l-200': { y: [-0.255, 0.255], z: [-0.255, 0.255] },
	'pipe-l-clamp': { y: [-0.218, 0.218], z: [-0.5, 0.218] },
	tray: { y: [0, 0.08], z: [-0.17, 0.17] },
	'tray-cables': { y: [0.02, 0.057], z: [-0.126, 0.126] },
	'breaker-panel': { y: [0, 0.9], z: [0, 0.195] },
	cabinet: { y: [0, 0.7], z: [0, 0.245] },
	'meter-box': { y: [-0.08, 0.34], z: [0, 0.133] },
	'wall-lamp': { y: [-0.304, 0.055], z: [0, 0.375] },
	// Stood upright (tip a quarter turn): its 1 m side up, its 0.043 m thickness off the wall.
	'panel-vented': { y: [-0.5, 0.5], z: [0, 0.043] }
};

const freshHangar = (seed: number) =>
	cityLayout('?unhangar=on', seed).spacyHangars?.[0] as SpacyHangar;
/** A city's first hangar, its city laid out once for every test here (#2713). */
const hangars = new Map<number, SpacyHangar>();
function hangarOf(seed: number): SpacyHangar {
	const h = hangars.get(seed) ?? freshHangar(seed);
	hangars.set(seed, h);
	return h;
}

/** A piece's bottom and top over the floor, and how far it reaches off its wall, as drawn. */
function reachOf(h: SpacyHangar, p: WallPiece) {
	const { item, x, y, z, scale } = p.placement;
	const box = LOCAL[item.split('/')[1]!];
	if (!box) throw new Error(`no box for ${item}`);
	const r = h.hall;
	const off = Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);
	return {
		bottom: y - h.floor + box.y[0] * scale,
		top: y - h.floor + box.y[1] * scale,
		reach: off + box.z[1] * scale
	};
}

// The hangar hall's walls dressed (#1489): pipes, conduits, cable runs, junction
// boxes, vents and wall lamps along every inside wall, at several heights.
// A sample of seeds (#472).
describe("the U.N. Spacy hangar's walls dressed (#1489)", () => {
	for (const seed of [1, 5, 9, 42])
		it(`city ${seed}: every wall carries pieces, spread along it and at several heights, in budget`, () => {
			const h = hangarOf(seed);
			expect(h).toBeTruthy();
			const pieces = spacyDress(h);
			for (let wall = 0; wall < 4; wall++) {
				const on = pieces.filter((p) => p.wall === wall);
				expect(on.length, `wall ${wall}`).toBeGreaterThanOrEqual(SPACY_DRESS.leastPerWall);
				// Several heights: floor-level boxes, conduit, lamps, the main pipe, the tray.
				const heights = new Set(on.map((p) => Math.round(p.placement.y - h.floor)));
				expect(heights.size, `wall ${wall} heights`).toBeGreaterThanOrEqual(5);
				// Spread along it: something in each third of the wall.
				for (const third of [0, 1, 2])
					expect(
						on.some((p) => p.s >= (third * p.length) / 3 && p.s <= ((third + 1) * p.length) / 3),
						`wall ${wall} third ${third}`
					).toBe(true);
				// Each kind the issue asks for, on every wall.
				const items = new Set(on.map((p) => p.placement.item));
				for (const kind of ['pipe-l-200', 'pipe-m-200', 'tray', 'wall-lamp', 'panel-vented'])
					expect(items.has(`bunkerdress/${kind}` as never), `wall ${wall} ${kind}`).toBe(true);
				expect(
					['breaker-panel', 'cabinet', 'meter-box'].some((k) =>
						items.has(`bunkerdress/${k}` as never)
					),
					`wall ${wall} junction box`
				).toBe(true);
			}
			const triangles = pieces.reduce((n, p) => n + itemTriangles(p.placement.item), 0);
			expect(triangles).toBeLessThanOrEqual(SPACY_DRESS.budget);
			const phone = spacyDress(h, true).reduce((n, p) => n + itemTriangles(p.placement.item), 0);
			expect(phone).toBeLessThanOrEqual(SPACY_DRESS.lowPowerBudget);
		});

	it('is relief on the walls: inside the hall, under its ceiling, never further off its wall than `deep`', () => {
		const h = hangarOf(5);
		const r = h.hall;
		for (const p of spacyDress(h)) {
			const { x, y, z } = p.placement;
			expect(x).toBeGreaterThanOrEqual(r.x0);
			expect(x).toBeLessThanOrEqual(r.x1);
			expect(z).toBeGreaterThanOrEqual(r.z0);
			expect(z).toBeLessThanOrEqual(r.z1);
			expect(y).toBeGreaterThan(h.floor);
			expect(y).toBeLessThan(h.ceiling);
			const off = Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);
			expect(off).toBeLessThanOrEqual(SPACY_DRESS.deep);
		}
		// Nothing of it is solid: the hall's boxes are what stands in it (the last its store console, #2176).
		expect(spacySolids(h).length).toBe(1 + h.destroids.length + h.veritechs.length + 1);
	});

	// The review of #1614: junction boxes at a pilot's head, 1 m off the wall,
	// not solid. Relief is what nothing walks into: holdJoin's rule (within a
	// pilot's reach of the floor, at most its footDepth off the wall; within a
	// Battloid's height, at most its deep).
	it('keeps clear of a pilot and a Battloid walking along a wall: shallow where they reach', () => {
		const { pilot, mech } = SPACY_DRESS.reach;
		expect(pilot.height).toBeGreaterThanOrEqual(
			PILOT.height + PILOT.jumpSpeed ** 2 / (2 * PILOT.gravity)
		);
		expect(pilot.depth).toBeLessThanOrEqual(HOLD_JOIN.footDepth);
		// Canon.md: a Battloid is about 12.7 m tall.
		expect(mech.height).toBeGreaterThanOrEqual(12.7);
		expect(mech.depth).toBeLessThanOrEqual(HOLD_JOIN.deep);
		for (const seed of [1, 5, 9, 42]) {
			const h = hangarOf(seed);
			const bad: string[] = [];
			for (const lowPower of [false, true])
				for (const p of spacyDress(h, lowPower)) {
					const { bottom, reach } = reachOf(h, p);
					const most =
						bottom < pilot.height
							? pilot.depth
							: bottom < mech.height
								? mech.depth
								: SPACY_DRESS.deep;
					if (reach > most + 1e-9)
						bad.push(`${p.placement.item} at ${bottom.toFixed(2)} m reaches ${reach.toFixed(2)} m`);
				}
			expect([...new Set(bad)].slice(0, 40), `city ${seed}: ${bad.length} pieces`).toEqual([]);
		}
	});

	// The review of #1614's question: the Destroids stand with their backs 17 m
	// off the far wall, and the committed `destroid` model's body runs to
	// z = -15.14 behind its origin between 5.4 m and 18 m up (its backpack,
	// 10.8 m wide; its lower body is wider and further off). Nothing on the
	// wall behind one reaches into it.
	it("keeps out of the Destroids' backs on the far wall", () => {
		const REAR = 15.15,
			HALF = 12.5,
			LOW = 5.3,
			HIGH = 18.1;
		for (const seed of [1, 5, 9, 42]) {
			const h = hangarOf(seed);
			const r = h.hall;
			const bad: string[] = [];
			for (const d of h.destroids)
				for (const p of spacyDress(h)) {
					const { x, z } = p.placement;
					// The wall behind it: the one it stands its back's distance off.
					const offs = [d.z - r.z0, r.x1 - d.x, r.z1 - d.z, d.x - r.x0];
					const back = offs.indexOf(Math.min(...offs));
					if (p.wall !== back) continue;
					const along = back % 2 ? Math.abs(z - d.z) : Math.abs(x - d.x);
					const { bottom, top, reach } = reachOf(h, p);
					if (along < HALF && top > LOW && bottom < HIGH && reach > offs[back]! - REAR - 0.2)
						bad.push(`${p.placement.item} at ${bottom.toFixed(2)} m reaches ${reach.toFixed(2)} m`);
				}
			expect(bad, `city ${seed}`).toEqual([]);
		}
	});

	it('lays the gate valve between two lengths of its conduit, never through one', () => {
		for (const seed of [1, 5, 9, 42]) {
			const h = hangarOf(seed);
			const pieces = spacyDress(h);
			const valves = pieces.filter((p) => p.placement.item === 'bunkerdress/valve-m-gate');
			expect(valves.length).toBe(4);
			for (const v of valves) {
				const long = 0.5 * v.placement.scale;
				for (const p of pieces)
					if (p.wall === v.wall && /pipe-m-/.test(p.placement.item)) {
						const len = 2 * p.placement.scale * (p.placement.stretch ?? 1);
						const end = p.s + len;
						// The straight's run and the valve's share no length.
						expect(
							Math.min(end, v.s + long) - Math.max(p.s, v.s),
							`wall ${v.wall}`
						).toBeLessThanOrEqual(1e-6);
					}
			}
		}
	});

	it('is deterministic: the same hangar, the same pieces', () => {
		const a = freshHangar(9);
		const b = freshHangar(9);
		expect(spacyDress(b)).toEqual(spacyDress(a));
	});
});
