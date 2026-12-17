import { describe, expect, it } from 'vitest';
import type { RoamShot } from '../guide/roam';
import * as deathModule from './death';
import {
	canRetry,
	createDeath,
	DEATH,
	fireKillsPilot,
	fireOnMachine,
	hullBar,
	hullMax,
	hullStruck,
	hullWarning,
	MIA_TIMELINE,
	miaFxClock,
	miaFxScale,
	miaInk,
	miaPhase,
	msSinceMia,
	pickDeath,
	pickMiaTurn,
	pilotKiller,
	pilotKilled,
	segmentDistance
} from './death';

const at = { x: 0, y: 50, z: 0 };
const round = (from: { x: number; y: number; z: number }, to: typeof from): RoamShot => ({
	from,
	to,
	travelMs: 10,
	lands: 'world',
	kind: 'pulse'
});

describe('death (#441)', () => {
	it('is on by default (#619); ?death=off is the kill switch', () => {
		expect(pickDeath('')).toBe(DEATH);
		expect(pickDeath('?death=on')).toBe(DEATH);
		expect(pickDeath('?death=off')).toBeNull();
		expect(pickDeath('?death=0')).toBeNull();
		expect(pickDeath('?death=OFF')).toBeNull();
	});

	it('takes a few hull hits to destroy the Veritech, and the last is MIA', () => {
		let d = createDeath();
		for (let i = 1; i < DEATH.hullHits; i++) {
			d = hullStruck(d, i * 1000, at, DEATH);
			expect(d.hits).toBe(i);
			expect(d.mia).toBeNull();
		}
		d = hullStruck(d, DEATH.hullHits * 1000, at, DEATH);
		expect(d.hits).toBe(DEATH.hullHits);
		expect(d.mia).toEqual({ atMs: DEATH.hullHits * 1000, afoot: false, at, from: null });
	});

	it('counts hits inside the gap as one, so a single burst is not a kill', () => {
		let d = hullStruck(createDeath(), 1000, at, DEATH);
		d = hullStruck(d, 1000 + DEATH.hullGapMs / 2, at, DEATH);
		expect(d.hits).toBe(1);
		d = hullStruck(d, 1000 + DEATH.hullGapMs, at, DEATH);
		expect(d.hits).toBe(2);
	});

	it('never changes once MIA', () => {
		const dead = pilotKilled(createDeath(), 500, at);
		expect(dead.mia?.afoot).toBe(true);
		expect(hullStruck(dead, 5000, at, DEATH)).toBe(dead);
		expect(pilotKilled(dead, 6000, at)).toBe(dead);
	});

	it('warns without a bar: smoke once damaged, everything one hit from MIA', () => {
		expect(hullWarning(createDeath(), DEATH)).toBe(0);
		const once = hullStruck(createDeath(), 0, at, DEATH);
		expect(hullWarning(once, DEATH)).toBe(DEATH.hullHits > 2 ? 1 : 2);
		const twice = hullStruck(once, 1000, at, DEATH);
		expect(hullWarning(twice, DEATH)).toBe(2);
	});

	it('offers the retry once the stamp has landed', () => {
		const d = pilotKilled(createDeath(), 1000, at);
		expect(msSinceMia(createDeath(), 5000)).toBeNull();
		expect(msSinceMia(d, 1200)).toBe(200);
		expect(canRetry(d, 1000 + DEATH.promptMs - 1, DEATH)).toBe(false);
		expect(canRetry(d, 1000 + DEATH.promptMs, DEATH)).toBe(true);
		expect(canRetry(createDeath(), 1e9, DEATH)).toBe(false);
	});

	it('measures a round by its whole line, not just where it lands', () => {
		expect(
			segmentDistance({ x: -10, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 0, y: 3, z: 0 })
		).toBe(3);
		expect(
			segmentDistance({ x: -10, y: 0, z: 0 }, { x: -5, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })
		).toBe(5);
	});

	it('lets the intruder’s rounds and shells hit a machine in their way', () => {
		const through = round({ x: -100, y: 52, z: 0 }, { x: 100, y: 52, z: 0 });
		const wide = round({ x: -100, y: 80, z: 0 }, { x: 100, y: 80, z: 0 });
		expect(fireOnMachine([wide], [], at, DEATH).damage).toBe(0);
		const hit = fireOnMachine([through, through], [], at, DEATH);
		expect(hit.damage).toBeCloseTo(2 * DEATH.roundDamage);
		expect(hit.from!.x).toBeLessThan(0);
		expect(fireOnMachine([], [{ x: 5, y: 50, z: 0 }], at, DEATH).damage).toBe(1);
		expect(fireOnMachine([], [{ x: 50, y: 50, z: 0 }], at, DEATH).damage).toBe(0);
	});

	it('kills the pilot with almost any hit, and only a hit', () => {
		const soles = { x: 0, y: 0, z: 0 };
		const onThem = round({ x: 0, y: 40, z: -60 }, { x: 0.5, y: 0.5, z: 0 });
		const short = round({ x: 0, y: 40, z: -60 }, { x: 0, y: 0, z: -4 });
		expect(fireKillsPilot([onThem], [], soles, DEATH)).toBe(true);
		expect(fireKillsPilot([short], [], soles, DEATH)).toBe(false);
		expect(fireKillsPilot([], [{ x: 4, y: 0, z: 0 }], soles, DEATH)).toBe(true);
		expect(fireKillsPilot([], [{ x: 30, y: 0, z: 0 }], soles, DEATH)).toBe(false);
	});
});

describe('the MIA timeline (#460: B), on the sim clock at full rate (#1604)', () => {
	const t = MIA_TIMELINE;
	it('plays the killing blow slowly on screen, then freezes the frame', () => {
		expect(miaFxScale(null)).toBe(1);
		expect(miaFxScale(0)).toBe(t.slowScale);
		expect(miaFxScale(t.slowMs - 1)).toBe(t.slowScale);
		// About a second of it: sim ms are real ms now, the sim never slows (#1553 B).
		expect(t.slowMs).toBeGreaterThanOrEqual(900);
		expect(t.slowMs).toBeLessThanOrEqual(1200);
		// Frozen after: nothing on screen moves, but the clock runs on for the stamp.
		expect(miaFxScale(t.slowMs)).toBe(0);
	});

	it('gives the sim no slow motion to read: nothing in core scales the step', () => {
		expect('miaSimScale' in deathModule).toBe(false);
	});

	it('keeps the felt timing #460 shipped: the slow blow 1 s, the stamp at 1.5 s, the retry at 1.85 s', () => {
		expect(t.slowMs).toBe(1000);
		expect(t.stampMs).toBe(1500);
		expect(DEATH.promptMs).toBe(1850);
	});

	it('runs the effects’ clock slowly through the slow blow, then holds it at the freeze', () => {
		const death = { ...createDeath(), mia: { atMs: 1000, afoot: false, at, from: null } };
		expect(miaFxClock(createDeath(), 5000)).toBe(5000);
		expect(miaFxClock(death, 1000)).toBe(1000);
		// 400 sim ms into the blow, a quarter of that has played on screen.
		expect(miaFxClock(death, 1400)).toBeCloseTo(1000 + 400 * t.slowScale, 9);
		expect(miaFxClock(death, 9000)).toBeCloseTo(1000 + t.slowMs * t.slowScale, 9);
	});

	it('drains to the inked panel after the freeze, then stamps, then offers the retry', () => {
		expect(miaInk(null)).toBe(0);
		expect(miaInk(t.slowMs)).toBe(0);
		expect(miaInk(t.slowMs + t.drainMs / 2)).toBeGreaterThan(0);
		expect(miaInk(t.slowMs + t.drainMs / 2)).toBeLessThan(1);
		expect(miaInk(t.slowMs + t.drainMs)).toBe(1);
		expect(miaPhase(null)).toBeNull();
		expect(miaPhase(0)).toBe('slow');
		expect(miaPhase(t.slowMs)).toBe('panel');
		expect(miaPhase(t.stampMs)).toBe('stamped');
		expect(t.stampMs).toBeGreaterThanOrEqual(t.slowMs + t.drainMs);
		expect(DEATH.promptMs).toBeGreaterThan(t.stampMs);
	});
});

describe('who killed you (#771)', () => {
	const gun = { x: 80, y: 50, z: 0 };
	it('records where the killing round was fired from, on the machine and on foot', () => {
		let d = createDeath();
		for (let i = 0; i < DEATH.hullHits; i++) d = hullStruck(d, i * 1000, at, DEATH, gun);
		expect(d.mia).toMatchObject({ afoot: false, from: gun });
		expect(pilotKilled(createDeath(), 500, at, gun).mia).toMatchObject({ afoot: true, from: gun });
	});

	it('keeps it as it was: the shooter moving or dying later changes nothing', () => {
		const moving = { ...gun };
		const d = pilotKilled(createDeath(), 500, at, moving);
		moving.x = -999;
		expect(d.mia!.from).toEqual(gun);
	});

	it('has no killer when nothing of the intruder did it', () => {
		expect(pilotKilled(createDeath(), 500, at).mia!.from).toBeNull();
		let d = createDeath();
		for (let i = 0; i < DEATH.hullHits; i++) d = hullStruck(d, i * 1000, at, DEATH);
		expect(d.mia!.from).toBeNull();
	});

	it('names the gun of the round that landed, not a shell', () => {
		const blow = fireOnMachine([round(gun, at)], [], at, DEATH);
		expect(blow.source).toEqual(gun);
		expect(fireOnMachine([], [{ x: 1, y: 50, z: 0 }], at, DEATH).source).toBeNull();
		const foot = { x: 0, y: 0, z: 0 };
		expect(pilotKiller([round(gun, { x: 0, y: 0.9, z: 0 })], [], foot, DEATH)).toEqual({
			from: gun
		});
		expect(pilotKiller([], [{ x: 1, y: 0.9, z: 0 }], foot, DEATH)).toEqual({ from: null });
		expect(pilotKiller([round(gun, { x: 0, y: 0.9, z: 40 })], [], foot, DEATH)).toBeNull();
	});

	it('is on by default; ?miaturn=off is the kill switch', () => {
		expect(pickMiaTurn('')).toBe(true);
		expect(pickMiaTurn('?miaturn=off')).toBe(false);
		expect(pickMiaTurn('?miaturn=0')).toBe(false);
		expect(pickMiaTurn('?miaturn=on')).toBe(true);
	});
});

describe('the hull on the HUD (#1823)', () => {
	it('reads its maximum through hullMax, and its ticks as hits left', () => {
		expect(hullMax(createDeath(), DEATH)).toBe(DEATH.hullHits);
		expect(hullBar(createDeath(), DEATH)).toEqual({ level: DEATH.hullHits, max: DEATH.hullHits });
		const d = hullStruck(createDeath(), 1000, { x: 0, y: 0, z: 0 }, DEATH);
		expect(hullBar(d, DEATH)).toEqual({ level: DEATH.hullHits - 1, max: DEATH.hullHits });
	});
});
