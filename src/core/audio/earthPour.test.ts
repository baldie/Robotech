import { describe, expect, it } from 'vitest';
import { rules, standing, STREET, withCells } from '../earth/pickups.checks';
import { hands } from '../players/hands.checks';
import { stepRun, type Run, type RunRules } from '../run';
import { createWaves, WAVES } from '../waves/waves';
import { isPouring, tankFullChimeDue } from './earthPour';

describe('core/audio/earthPour (#3457)', () => {
	it('detects active pouring from core state and stops when tank fills, belt empties, or paused', () => {
		const cells = { belt: 3, whole: 3, pourMs: 120, nextMs: 1000, laid: 1, seed: 1 };
		const base: Run = {
			...standing(STREET.x, STREET.z),
			cells,
			tank: { level: 4, max: 10 }
		};
		expect(isPouring(base, rules, true)).toBe(true);
		expect(isPouring(base, rules, false)).toBe(false);
		expect(isPouring({ ...base, cells: { ...cells, pourMs: 0 } }, rules, true)).toBe(true);
		const { pourMs: _omit, ...notPouring } = cells;
		void _omit;
		expect(isPouring({ ...base, cells: notPouring }, rules, true)).toBe(false);
		expect(isPouring({ ...base, tank: { level: 9.95, max: 10 } }, rules, true)).toBe(false);
		expect(isPouring({ ...base, cells: { ...cells, belt: 0, whole: 0 } }, rules, true)).toBe(false);
		expect(
			isPouring({ ...base, cells: { ...cells, belt: 0, whole: 0, pod: 1 } }, rules, true)
		).toBe(true);
	});

	it('is never pouring once the run stands still mid-pour: MIA, the victory stamp, End run', () => {
		const pouring = withCells(standing(STREET.x, STREET.z, 6, 5), { pourMs: 120 });
		const waved: RunRules = { ...rules, waves: WAVES };
		const waves = createWaves(WAVES);
		const { victoryMs } = WAVES;
		expect(isPouring(pouring, waved, true)).toBe(true);
		const mia: Run = {
			...pouring,
			waves,
			death: {
				...pouring.death,
				mia: { atMs: pouring.clock, afoot: true, at: pouring.foot!.position, from: null }
			}
		};
		const won = (phaseMs: number): Run => ({
			...pouring,
			waves: { ...waves, phase: 'won', phaseMs }
		});
		const quit: Run = { ...pouring, waves: { ...waves, quit: true } };
		for (const held of [mia, won(victoryMs), quit]) {
			expect(isPouring(held, waved, true)).toBe(false);
			// The frozen step keeps the pour's clock, which is what would leave the loop running.
			const next = stepRun(held, hands({ exitHeld: () => true }), waved).run;
			expect(next.cells!.pourMs).toBe(120);
			expect(isPouring(next, waved, true)).toBe(false);
		}
		// Down in a shared world the others play on, and it is still over for this pilot.
		expect(isPouring({ ...mia, others: { onFoot: [], racks: [], up: true } }, waved, true)).toBe(
			false
		);
		// The last Invid down, but the stamp not yet: still theirs to pour.
		expect(isPouring(won(victoryMs - 100), waved, true)).toBe(true);
	});

	it('keeps today’s chime on tank full until earth_tank_full lands, and suppresses mid-pour chimes once loop is ready', () => {
		const midPour = {
			run: { tank: { level: 6, max: 10 } },
			cells: { filled: true as const }
		};
		const topped = {
			run: { tank: { level: 9.95, max: 10 } },
			cells: { filled: true as const }
		};
		expect(tankFullChimeDue(midPour, false)).toBe(true);
		expect(tankFullChimeDue(midPour, true)).toBe(false);
		expect(tankFullChimeDue(topped, true)).toBe(true);
		expect(tankFullChimeDue({ run: { tank: { level: 10, max: 10 } }, cells: {} }, true)).toBe(
			false
		);
	});
});
