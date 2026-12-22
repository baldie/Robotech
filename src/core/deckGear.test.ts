import { describe, expect, it } from 'vitest';
import { chaseCamera } from './camera/chase';
import { defaultGrazeTuning } from './collision/graze';
import { pushOut } from './collision/proxy';
import { hullProxies } from './collision/sdf1b';
import {
	DECK_GEAR,
	deckGear,
	deckGearBox,
	deckGearDrawn,
	deckGearSolid,
	spaceHull
} from './deckGear';
import {
	catapultX,
	createIntro,
	defaultIntroTuning,
	introCamera,
	PROMETHEUS_DECK,
	stepIntro
} from './intro/launch';
import { STEP_MS } from './loop';
import { createRun, stepRun } from './run';
import { buildSpaceRules, spaceRulesData } from './net/rules';

const D = PROMETHEUS_DECK;
const park = catapultX(defaultIntroTuning);
/** What each piece covers of the deck. Yaws are 0 or a half turn, so half sizes are the world's. */
const spans = deckGear().map((p) => ({ p, box: deckGearBox(p) }));

describe('the hardware on the Prometheus deck (#2457)', () => {
	it('stands mostly ahead of the parked fighter, for the takeoff run to pass', () => {
		const ahead = spans.filter(({ box }) => box.center.x - box.half.x > park);
		expect(ahead.length / spans.length).toBeGreaterThan(0.85);
		// All the way down the level deck, on both sides, not in one heap.
		for (const side of [-1, 1])
			for (let x = park + 100; x < D.deckEndX - 100; x += 100)
				expect(
					ahead.some(
						({ box }) => Math.sign(box.center.z - D.z) === side && Math.abs(box.center.x - x) < 60
					),
					`side ${side} at ${x}`
				).toBe(true);
	});

	it('keeps clear of the launch lane, the strobes and the wings', () => {
		for (const { p, box } of spans)
			expect(Math.abs(box.center.z - D.z) - box.half.z, p.item).toBeGreaterThanOrEqual(
				DECK_GEAR.laneClear
			);
	});

	it('is on the level deck, ahead of the island, all of it', () => {
		for (const { p, box } of spans) {
			expect(p.y, p.item).toBeGreaterThanOrEqual(D.top);
			expect(box.center.x - box.half.x, p.item).toBeGreaterThan(D.islandX);
			expect(box.center.x + box.half.x, p.item).toBeLessThan(D.deckEndX);
			expect(box.center.z - box.half.z, p.item).toBeGreaterThan(D.portZ);
			expect(box.center.z + box.half.z, p.item).toBeLessThan(D.starboardZ);
		}
	});

	it('stands every piece on the deck or on the house under it, a dish over its edge at most', () => {
		for (const { p, box } of spans) {
			if (p.y === D.top) continue;
			const under = spans.some(
				({ p: q, box: b }) =>
					q !== p &&
					Math.abs(b.center.y + b.half.y - p.y) < 0.1 &&
					Math.abs(b.center.x - box.center.x) + box.half.x <= b.half.x + 5 &&
					Math.abs(b.center.z - box.center.z) + box.half.z <= b.half.z + 5
			);
			expect(under, `${p.item} at ${p.x}, ${p.z}`).toBe(true);
		}
	});

	it('runs no cluster into another', () => {
		for (const [i, a] of spans.entries())
			for (const b of spans.slice(i + 1)) {
				const over = (['x', 'y', 'z'] as const).map(
					(k) => a.box.half[k] + b.box.half[k] - Math.abs(a.box.center[k] - b.box.center[k])
				);
				expect(Math.min(...over), `${a.p.item} and ${b.p.item} at ${a.p.x}, ${a.p.z}`).toBeLessThan(
					0.05
				);
			}
	});

	it('is big enough to see from the chase seat: 6 m tall or more every 100 m of the run', () => {
		for (let x = park + 60; x < D.deckEndX - 60; x += 100)
			expect(
				spans.some(
					({ box }) => Math.abs(box.center.x - x) < 60 && box.center.y + box.half.y - D.top >= 6
				),
				`at ${x}`
			).toBe(true);
	});

	it('leaves the fighter and every camera of the opening clear, from the title to the bow', () => {
		const { sealed } = spaceHull();
		let state = createIntro('deck');
		for (let i = 0; i < 60 * 60 && state.phase !== 'flight'; i++) {
			const eye = (introCamera(state) ?? chaseCamera(state.craft, null, 0, 0.12)).eye;
			expect(eye.x).toBeGreaterThan(D.islandX + 5);
			expect(pushOut(sealed, eye, 2)).toBeNull();
			for (const { box } of spans)
				expect(Math.abs(state.craft.position.z - box.center.z) - box.half.z).toBeGreaterThan(40);
			state = stepIntro(state, STEP_MS, false, defaultIntroTuning, defaultGrazeTuning.radius);
		}
		expect(state.phase).toBe('flight');
	});

	it('is solid where it is drawn: the fighter meets a tank, and flies over a light', () => {
		const rules = buildSpaceRules(spaceRulesData('?intro=0'), null);
		const at = (item: string) => spans.find(({ p }) => p.item === item)!.box;
		const tank = at('deckgear/tank');
		const from = { ...tank.center, x: tank.center.x - tank.half.x - 30 };
		const nose = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
		const fly = (x: number) => ({ position: { ...from, x }, orientation: nose, speed: 100 });
		for (const hull of [rules.hull.sealed, rules.hull.open])
			expect(hull(fly(from.x), fly(tank.center.x), STEP_MS).contact).not.toBeNull();
		expect(spans.some(({ p }) => p.item === 'deckgear/light' && deckGearSolid(p))).toBe(false);
		// The ship's own boxes are still all there, first.
		const ship = hullProxies();
		expect(spaceHull().sealed.slice(0, ship.sealed.length)).toEqual(ship.sealed);
		expect(spaceHull().open.slice(0, ship.open.length)).toEqual(ship.open);
	});

	it('launches a whole run past it: about 5.5 s, no contact, and no brake at the bow', () => {
		const rules = buildSpaceRules(spaceRulesData(''), null);
		const input = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
		};
		let run = createRun(rules, 'deck');
		let launching = 0;
		let hardest = 0;
		for (let i = 0; i < 60 * 16; i++) {
			const s = stepRun(run, input, rules);
			expect(s.contact).toBeNull();
			if (s.run.intro?.phase === 'launch') launching++;
			hardest = Math.max(hardest, (run.craft.speed - s.run.craft.speed) / (STEP_MS / 1000));
			run = s.run;
		}
		expect((launching * STEP_MS) / 1000).toBeGreaterThan(5);
		expect((launching * STEP_MS) / 1000).toBeLessThan(6);
		expect(hardest).toBeLessThan(40);
		expect(run.craft.speed).toBeCloseTo(120, 0);
	});

	it('draws every solid piece on low power, and nothing but them', () => {
		const low = deckGearDrawn(true);
		expect(low).toEqual(deckGear().filter(deckGearSolid));
		expect(low.length).toBeLessThan(deckGearDrawn(false).length);
	});
});
