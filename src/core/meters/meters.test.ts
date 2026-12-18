import { describe, expect, it } from 'vitest';
import {
	baseMeters,
	fillBar,
	gunBar,
	gunCharged,
	litTicks,
	loadBay,
	lowerBars,
	raiseBars,
	METERS,
	meterBars,
	pickMeters,
	raiseMax,
	salvoLoaded,
	spendRounds,
	spendSalvo,
	stepGunCharge,
	stepGunLock,
	type Meters,
	type MeterTuning
} from './meters';

const t: MeterTuning = METERS;

describe('base bars', () => {
	it('start every bar full at its base ticks', () => {
		const m = baseMeters(t);
		expect(m.missiles).toEqual({ level: t.missiles.base, max: t.missiles.base });
		expect(m.gun).toEqual({ level: t.gun.base, max: t.gun.base });
	});

	it('are a fresh object each time, so a retry never shares a spent run', () => {
		expect(baseMeters(t)).not.toBe(baseMeters(t));
	});

	it('hold no fuel (#1135): every bar a run has is missiles, the gun pod or the shield', () => {
		expect(Object.keys(baseMeters(t))).not.toContain('fuel');
		expect(Object.keys(t)).not.toContain('fuel');
		expect(Object.keys(meterBars(baseMeters(t), 1, 5)).sort()).toEqual(
			['bay', 'gun', 'missiles', 'shield'].sort()
		);
	});
});

describe('missiles', () => {
	it('count salvos down and stop at none', () => {
		let m = baseMeters(t);
		for (let i = 0; i < t.missiles.base; i++) {
			expect(salvoLoaded(m)).toBe(true);
			m = spendSalvo(m);
		}
		expect(salvoLoaded(m)).toBe(false);
		expect(spendSalvo(m).missiles.level).toBe(0);
	});

	it('spend a dumbfire as the whole bay: one shot empties every tick (#582)', () => {
		const m = { ...baseMeters(t), bay: 'dumbfire' as const };
		expect(salvoLoaded(m)).toBe(true);
		const spent = spendSalvo(m);
		expect(spent.missiles).toEqual({ level: 0, max: t.missiles.base });
		expect(salvoLoaded(spent)).toBe(false);
	});
});

describe('the gun pod charge', () => {
	it('drains a tick every roundsPerTick rounds', () => {
		const m = spendRounds(baseMeters(t), t.gun.roundsPerTick, t);
		expect(m.gun.level).toBeCloseTo(t.gun.base - 1);
	});

	it('runs dry, and is not charged until a round is back', () => {
		let m = spendRounds(baseMeters(t), t.gun.base * t.gun.roundsPerTick + 50, t);
		expect(m.gun.level).toBe(0);
		expect(gunCharged(m, t)).toBe(false);
		m = stepGunCharge(m, false, t.gun.refillDelayMs + 1000 / t.gun.refillPerSecond, t);
		expect(gunCharged(m, t)).toBe(true);
	});

	it('refills on its own after a pause off the trigger, never while firing', () => {
		let m = spendRounds(baseMeters(t), 60, t);
		const spent = m.gun.level;
		m = stepGunCharge(m, true, 2000, t);
		expect(m.gun.level).toBe(spent);
		m = stepGunCharge(m, false, t.gun.refillDelayMs - 1, t);
		expect(m.gun.level).toBe(spent);
		m = stepGunCharge(m, false, 1000, t);
		expect(m.gun.level).toBeGreaterThan(spent);
		m = stepGunCharge(m, false, 60000, t);
		expect(m.gun.level).toBe(t.gun.base);
	});
});

describe('bars for pickups and protoculture (#443, #444)', () => {
	it('fill to the bar, never past its max', () => {
		const bar = { level: 1, max: 4 };
		expect(fillBar(bar, 2)).toEqual({ level: 3, max: 4 });
		expect(fillBar(bar, 9)).toEqual({ level: 4, max: 4 });
	});

	it('raise the max by ticks, and fill the new ticks', () => {
		expect(raiseMax({ level: 2, max: 4 }, 1)).toEqual({ level: 3, max: 5 });
	});
});

describe('lit ticks', () => {
	it('show a tick lit while any of it is left, so empty reads only when empty', () => {
		expect(litTicks({ level: 0, max: 5 })).toBe(0);
		expect(litTicks({ level: 0.01, max: 5 })).toBe(1);
		expect(litTicks({ level: 4.5, max: 5 })).toBe(5);
		expect(litTicks({ level: 5, max: 5 })).toBe(5);
	});
});

describe('the switch (standard since #619)', () => {
	it('is on by default; ?meters=off is the kill switch', () => {
		expect(pickMeters('')).toEqual(METERS);
		expect(pickMeters('?meters=on')).toEqual(METERS);
		expect(pickMeters('?meters=off')).toBeNull();
		expect(pickMeters('?meters=OFF')).toBeNull();
		expect(pickMeters('?meters=0')).toBeNull();
	});

	it('hands out a copy, so the dev panel can edit it in place', () => {
		expect(pickMeters('')).not.toBe(METERS);
	});
});

describe('the bars the HUD draws', () => {
	it('read the shield as ticks of its capacity', () => {
		const bars = meterBars(baseMeters(t), 0.6, 5);
		expect(bars.shield).toEqual({ level: 3, max: 5 });
		expect(litTicks(bars.shield)).toBe(3);
		expect(bars.gun).toEqual({ level: t.gun.base, max: t.gun.base });
	});
});

describe('the missile bay (#445)', () => {
	it('starts on salvos; ?bay=dumbfire (capture and debug only) starts on dumbfires', () => {
		expect(baseMeters(t).bay).toBe('salvo');
		expect(baseMeters(pickMeters('')!).bay).toBe('salvo');
		expect(baseMeters(pickMeters('?bay=dumbfire')!).bay).toBe('dumbfire');
		expect(pickMeters('?meters=off&bay=dumbfire')).toBeNull();
	});

	it('fills with the kind it holds, never past its max', () => {
		const m = { ...baseMeters(t), missiles: { level: 1, max: 3 } };
		expect(loadBay(m, 'salvo', 2).missiles).toEqual({ level: 3, max: 3 });
		expect(loadBay(m, 'salvo', 5).missiles).toEqual({ level: 3, max: 3 });
	});

	it('swaps for the other kind: what it held is gone, only the new load in it', () => {
		const m = baseMeters(t);
		const dumb = loadBay(m, 'dumbfire', 1);
		expect(dumb.bay).toBe('dumbfire');
		// One dumbfire fills the bay: its ticks go as one shot (#582).
		expect(dumb.missiles).toEqual({ level: t.missiles.base, max: t.missiles.base });
		const back = loadBay(dumb, 'salvo', 2);
		expect(back.bay).toBe('salvo');
		expect(back.missiles).toEqual({ level: 2, max: t.missiles.base });
	});

	it('shows what it holds on the bars', () => {
		const m = loadBay(baseMeters(t), 'dumbfire', 1);
		expect(meterBars(m, 1, 5).bay).toBe('dumbfire');
	});

	it('draws a loaded dumbfire as every tick lit, a spent one as none (#582)', () => {
		const m = { ...baseMeters(t), bay: 'dumbfire' as const, missiles: { level: 3, max: 4 } };
		expect(meterBars(m, 1, 5).missiles).toEqual({ level: 4, max: 4 });
		expect(meterBars(spendSalvo(m), 1, 5).missiles).toEqual({ level: 0, max: 4 });
	});
});

describe("lowerBars: Minmei's cassette put on (#450)", () => {
	it('takes back the tick carrying it gave, off every bar, never below the base', () => {
		const base = baseMeters(t);
		const raised = raiseBars(base, 1);
		expect(lowerBars(raised, 1, t)).toEqual(base);
		// What was spent stays spent; a bar fuller than the new max is cut to it.
		const spent = { ...raised, gun: { level: 4, max: raised.gun.max } };
		expect(lowerBars(spent, 1, t).gun).toEqual({ level: 4, max: t.gun.base });
		expect(lowerBars(base, 1, t)).toEqual(base);
	});
});

describe('the gun overheat lock (#799)', () => {
	const empty = () => spendRounds(baseMeters(t), t.gun.base * t.gun.roundsPerTick, t);

	it('locks and cues the overheat when a round takes the last charge', () => {
		const out = stepGunLock(empty(), true, 1, true, t);
		expect(out.cue).toBe('overheat');
		expect(out.meters.gunLocked).toBe(true);
		expect(gunCharged(out.meters, t)).toBe(false);
	});

	it('does not lock while rounds remain', () => {
		const m = spendRounds(baseMeters(t), 10, t);
		expect(stepGunLock(m, true, 1, true, t)).toMatchObject({ cue: null });
	});

	it('cues a dry click on each fresh press, not on a hold, and only when the gun could fire', () => {
		let m = stepGunLock(empty(), true, 1, true, t).meters;
		expect(stepGunLock(m, true, 0, true, t).cue).toBeNull(); // still held
		m = stepGunLock(m, false, 0, true, t).meters;
		const press = stepGunLock(m, true, 0, true, t);
		expect(press.cue).toBe('dry');
		expect(stepGunLock(press.meters, true, 0, true, t).cue).toBeNull();
		expect(stepGunLock(m, true, 0, false, t).cue).toBeNull();
	});

	it('unlocks only when the charge is full', () => {
		let m = stepGunLock(empty(), false, 1, true, t).meters;
		m = { ...m, gun: { ...m.gun, level: m.gun.max - 0.5 } };
		expect(stepGunLock(m, false, 0, true, t).meters.gunLocked).toBe(true);
		m = { ...m, gun: { ...m.gun, level: m.gun.max } };
		expect(stepGunLock(m, false, 0, true, t).meters.gunLocked).toBe(false);
	});

	it('is off with ?overheat=old', () => {
		const old = pickMeters('?overheat=old')!;
		expect(pickMeters('')!.gun.locks).toBe(true);
		const out = stepGunLock(empty(), true, 1, true, old);
		expect(out).toMatchObject({ cue: null });
		expect(out.meters.gunLocked).toBe(false);
	});
});

// #1981: the capacity upgrade is the pilot's (core/economy), never baked into
// the machine's max: the bar is the machine's own max plus the wallet's ticks.
describe('the gun pod with the pilot’s capacity ticks (#1981)', () => {
	const STEP = 1000 / 60;
	const ownMax = (max: number, level: number): Meters => ({
		...baseMeters(t),
		gun: { level, max },
		gunIdleMs: 0,
		gunLocked: true
	});

	it('reads the bar as the machine’s own max and the extra ticks, the level never past it', () => {
		const m = ownMax(11, 17);
		expect(gunBar(m, 6)).toEqual({ level: 17, max: 17 });
		expect(gunBar(m, 3)).toEqual({ level: 14, max: 14 });
		expect(gunBar(m, 0)).toEqual({ level: 11, max: 11 });
		expect(gunBar({ ...m, gun: { level: 5, max: 11 } }, 6)).toEqual({ level: 5, max: 17 });
	});

	it('refills and unlocks on the same steps as the bar raised by the buy did', () => {
		const scale = 1.6;
		const trace = (start: Meters, extra: number) => {
			let m = start;
			const out: string[] = [];
			for (let i = 0; i < 400; i++) {
				m = stepGunCharge(m, false, STEP, t, scale, extra);
				m = stepGunLock(m, false, 0, true, t, extra).meters;
				out.push(`${m.gun.level.toFixed(6)}:${!!m.gunLocked}`);
			}
			return out;
		};
		// As it was: the buy put 6 ticks on the max (raiseMax).
		const before = trace(ownMax(16, 0), 0);
		const after = trace(ownMax(10, 0), 6);
		expect(after).toEqual(before);
		expect(after.at(-1)).toBe('16.000000:false');
	});

	it('keeps the charge inside a bar the wallet shrank', () => {
		const m = { ...ownMax(10, 16), gunLocked: false, gunIdleMs: 5000 };
		const stepped = stepGunCharge(m, false, STEP, t, 1.3, 3);
		expect(stepped.gun).toEqual({ level: 13, max: 10 });
	});

	it('takes the cassette’s tick off the machine’s max, keeping the capacity ticks', () => {
		const m = ownMax(11, 17);
		const lowered = lowerBars(m, 1, t, 6);
		expect(lowered.gun).toEqual({ level: 16, max: 10 });
		expect(gunBar(lowered, 6)).toEqual({ level: 16, max: 16 });
	});

	it('draws the pilot’s bar on the HUD', () => {
		const m = ownMax(10, 16);
		expect(meterBars(m, 1, 3, null, 6).gun).toEqual({ level: 16, max: 16 });
		expect(meterBars(m, 1, 3, null, 3).gun).toEqual({ level: 13, max: 13 });
	});
});
