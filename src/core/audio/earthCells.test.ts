import { describe, expect, it } from 'vitest';
import {
	CRACK_TAKES,
	EARTH_CELL_CLIPS,
	EARTH_CELL_CLIP_NAMES,
	EARTH_CELL_LOOP,
	EARTH_CELL_ONESHOTS,
	EARTH_CELL_SOUND,
	EARTH_CELL_TURNS_IDLE,
	THROW_TAKES,
	crackFalloff,
	crackVoice,
	dropletStreamDue,
	earthCellGain,
	earthCellStepCues,
	isPouring,
	nextTake,
	pourVoice,
	tankFullChimeDue
} from './earthCells';
import type { Ear } from './intruder';
import { rules, standing, STREET, withCells } from '../earth/pickups.checks';
import { hands } from '../players/hands.checks';
import { stepRun, type Run, type RunRules } from '../run';
import { createWaves, WAVES } from '../waves/waves';

const EAR: Ear = {
	eye: { x: 0, y: 1.7, z: 0 },
	target: { x: 0, y: 1.7, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};

describe('core/audio/earthCells (#3457)', () => {
	it('lists all seven supplied clips with measured positive lengths and headroom-safe output peaks', () => {
		expect(EARTH_CELL_CLIP_NAMES).toEqual([
			'earth_canister_pickup',
			'earth_droplets',
			'earth_canister_throw_1',
			'earth_canister_throw_2',
			'earth_canister_crack_1',
			'earth_canister_crack_2',
			'earth_pour_loop'
		]);
		const targets = {
			earth_canister_pickup: EARTH_CELL_SOUND.lufs.pickup,
			earth_droplets: EARTH_CELL_SOUND.lufs.droplets,
			earth_canister_throw_1: EARTH_CELL_SOUND.lufs.throw,
			earth_canister_throw_2: EARTH_CELL_SOUND.lufs.throw,
			earth_canister_crack_1: EARTH_CELL_SOUND.lufs.crack,
			earth_canister_crack_2: EARTH_CELL_SOUND.lufs.crack,
			earth_pour_loop: EARTH_CELL_SOUND.lufs.pour
		} as const;
		for (const name of EARTH_CELL_CLIP_NAMES) {
			const clip = EARTH_CELL_CLIPS[name];
			expect(clip.seconds).toBeGreaterThan(0);
			const gain = earthCellGain(name, targets[name]);
			expect(gain).toBeGreaterThan(0);
			// Every clip keeps at least 2 dB of headroom at target gain so nothing clips on stereo output.
			const outPeakDb = clip.peakDb + 20 * Math.log10(gain);
			expect(outPeakDb, name).toBeLessThan(-2);
		}
		expect(Object.keys(EARTH_CELL_ONESHOTS)).toHaveLength(6);
		expect(Object.keys(EARTH_CELL_LOOP)).toEqual(['earth_pour_loop']);
	});

	it('never repeats back to back on multi-take throws or cracks even with equal step parity', () => {
		let last = -1;
		const seen: string[] = [];
		for (const pick of [10, 12, 14, 16, 100, 102]) {
			const next = nextTake(THROW_TAKES, last, pick);
			if (seen.length) expect(next.clip).not.toBe(seen.at(-1));
			seen.push(next.clip);
			last = next.index;
		}
		expect(new Set(seen)).toEqual(new Set(THROW_TAKES));

		// Also holds for 3+ takes when future takes are added.
		let last3 = -1;
		for (const pick of [0, 3, 6, 9, 10, 11]) {
			const next = nextTake(['a', 'b', 'c'], last3, pick);
			expect(next.index).not.toBe(last3);
			last3 = next.index;
		}
	});

	it('groups a rapid run of droplets into one sound and allows a fresh stream after the gap', () => {
		expect(dropletStreamDue(null, 1)).toBe(true);
		expect(dropletStreamDue(1, 1.05)).toBe(false);
		expect(dropletStreamDue(1, 1 + EARTH_CELL_SOUND.dropletGapS - 0.01)).toBe(false);
		expect(dropletStreamDue(1, 1 + EARTH_CELL_SOUND.dropletGapS)).toBe(true);
		// A context reset (time jumping backwards) never wedges the cooldown.
		expect(dropletStreamDue(5, 0.2)).toBe(true);
	});

	it('climbs pour pitch smoothly from empty to full tank and silences when not pouring', () => {
		expect(pourVoice(false, 0.5)).toBeNull();
		const empty = pourVoice(true, 0)!;
		const mid = pourVoice(true, 0.5)!;
		const full = pourVoice(true, 1)!;
		expect(empty.rate).toBe(EARTH_CELL_SOUND.pourRate.empty);
		expect(full.rate).toBe(EARTH_CELL_SOUND.pourRate.full);
		expect(mid.rate).toBeGreaterThan(empty.rate);
		expect(mid.rate).toBeLessThan(full.rate);
		expect(empty.gain).toBeCloseTo(earthCellGain('earth_pour_loop', EARTH_CELL_SOUND.lufs.pour), 9);
	});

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

	it('spatializes canister cracks with falloff and pan, dropping cracks out of range', () => {
		expect(crackFalloff(0)).toBe(1);
		expect(crackFalloff(EARTH_CELL_SOUND.crack.near)).toBe(1);
		const at18 = crackFalloff(18);
		expect(at18).toBeGreaterThan(0.4);
		expect(at18).toBeLessThan(0.7);
		expect(crackFalloff(EARTH_CELL_SOUND.crack.far)).toBe(0);
		expect(crackFalloff(EARTH_CELL_SOUND.crack.far + 10)).toBe(0);

		const right = crackVoice({ x: 18, y: 1.7, z: 0 }, EAR);
		expect(right.share).toBeCloseTo(at18, 6);
		expect(right.pan).toBeGreaterThan(0.5);

		const left = crackVoice({ x: -18, y: 1.7, z: 0 }, EAR);
		expect(left.pan).toBeCloseTo(-right.pan, 6);

		const far = crackVoice({ x: 200, y: 1.7, z: 0 }, EAR);
		expect(far.share).toBe(0);
	});

	it('turns step.cells events into matched cues and advances take turns without repeating', () => {
		const first = earthCellStepCues(
			{
				gathered: { cans: 1, beads: 2 },
				thrown: true,
				cracked: [
					{ x: 15, y: 0, z: 10 },
					{ x: -12, y: 0, z: 8 },
					{ x: 300, y: 0, z: 0 }
				]
			},
			EARTH_CELL_TURNS_IDLE,
			40,
			EAR
		);
		expect(first.pickup?.clip).toBe('earth_canister_pickup');
		expect(first.droplet?.clip).toBe('earth_droplets');
		expect(THROW_TAKES).toContain(first.thrown?.clip);
		expect(first.cracks).toHaveLength(2);
		expect(first.cracks[0]!.clip).not.toBe(first.cracks[1]!.clip);
		expect(CRACK_TAKES).toContain(first.cracks[0]!.clip);
		expect(first.cracks[0]!.pan).toBeGreaterThan(0);
		expect(first.cracks[1]!.pan).toBeLessThan(0);

		const second = earthCellStepCues(
			{ thrown: true, cracked: [{ x: 0, y: 0, z: 15 }] },
			first.turns,
			40,
			EAR
		);
		expect(second.thrown?.clip).not.toBe(first.thrown?.clip);
		expect(second.cracks[0]!.clip).not.toBe(first.cracks[1]!.clip);
	});
});
