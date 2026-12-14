// The Destroid strike's cutscene (#1030): its beats on the fixed step, the
// Monster's ride up and down, the cameras, the kill switch.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import {
	BEACON,
	createBeacon,
	headingTo,
	plant,
	roundsAim,
	volley,
	volleyAim,
	type Beacon
} from './beacon';
import {
	CUT_SHOTS,
	cutFlight,
	cutMuzzles,
	cutOver,
	cutPose,
	cutShot,
	cutTimes,
	cutView,
	cutWatching,
	DESTROID_CUT,
	destroidCutOn,
	hatchAt,
	strikeDelayed,
	withCut
} from './cutscene';

const roof = { building: 3, x0: -20, x1: 20, z0: -20, z1: 20, y0: 0, y1: 20 };
const beaconAt = { x: 0, y: 20, z: 0 };
const hatch = { at: { x: 500, y: 0, z: 40 }, yaw: Math.PI / 2 };

function planted(clock = 10_000): Beacon {
	const carried: Beacon = { ...createBeacon(), phase: 'carried' };
	const b = plant(carried, beaconAt, [roof], clock, { from: hatch.at, post: hatch.at });
	return withCut(b, hatch);
}

/** Two Zentraedi inside the beacon's marks, off to one side (#1282): what it fires at. */
const marked = [
	{ x: 30, y: 0, z: 160 },
	{ x: -20, y: 0, z: 150 }
];

/** The strike with its volley fired on the beat at the marked: as core/run works it out. */
function fired(b = planted()) {
	const s = b.strike!;
	const rounds = volley(s.post, beaconAt, marked, s.fireAt, 7, 0, cutFlight(BEACON));
	return { ...s, rounds, aim: roundsAim(rounds)! };
}

describe('the Destroid cutscene (#1030)', () => {
	it('starts `leadMs` after the plant, the volley leaving on its beat', () => {
		const b = planted(10_000);
		const s = b.strike!;
		const c = DESTROID_CUT;
		expect(s.cut!.at).toBe(10_000 + c.leadMs);
		expect(s.fireAt).toBe(s.cut!.at + c.liftAt + c.liftMs + c.turnMs + c.settleMs);
		expect(s.from).toEqual(hatch.at);
		expect(s.post).toEqual(hatch.at);
	});

	it('plays its six shots in order on the fixed step, each its length', () => {
		const s = fired();
		const k = cutTimes(s);
		const seen: { shot: string; from: number }[] = [];
		for (let clock = k.hatch - 500; clock < k.end + 500; clock += STEP_MS) {
			const shot = cutShot(s, clock);
			if (shot && seen[seen.length - 1]?.shot !== shot) seen.push({ shot, from: clock });
		}
		expect(seen.map((x) => x.shot)).toEqual(CUT_SHOTS);
		const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(STEP_MS);
		near(seen[0]!.from, k.hatch);
		near(seen[1]!.from, k.lift);
		near(seen[2]!.from, k.up);
		near(seen[3]!.from, k.fire + DESTROID_CUT.crossAfter);
		near(seen[4]!.from, k.cross + DESTROID_CUT.crossMs);
		near(seen[5]!.from, k.down);
		// Shot 5 holds past the last round's landing; shot 6 smokes, lowers, then the doors shut.
		expect(k.down).toBeGreaterThanOrEqual(Math.max(...s.rounds.map((r) => r.landAt)));
		expect(k.end - k.down).toBe(DESTROID_CUT.smokeMs + DESTROID_CUT.lowerMs + DESTROID_CUT.closeMs);
	});

	it('the rounds cross in shot 4 and come down from shot 5 on', () => {
		const s = fired();
		const k = cutTimes(s);
		const first = Math.min(...s.rounds.map((r) => r.landAt));
		expect(first).toBeGreaterThanOrEqual(k.impact - 100);
		expect(s.rounds.some((r) => r.launchAt < k.cross && r.landAt > k.impact)).toBe(true);
	});

	it('holds the player only while it runs', () => {
		const b = planted();
		const s = fired(b);
		const k = cutTimes(s);
		const live = { ...b, strike: s };
		expect(cutWatching(live, k.hatch - STEP_MS)).toBe(false);
		expect(cutWatching(live, k.hatch)).toBe(true);
		expect(cutWatching(live, k.end - 1)).toBe(true);
		expect(cutWatching(live, k.end)).toBe(false);
		expect(cutWatching({ ...live, phase: 'spent' }, k.fire)).toBe(false);
		expect(cutOver({ ...s, landed: s.rounds.length }, k.end)).toBe(true);
		expect(cutOver({ ...s, landed: 0 }, k.end)).toBe(false);
	});

	it('the lift brings the Monster up, it turns its few steps, and rides down again', () => {
		const s = fired();
		const k = cutTimes(s);
		const c = DESTROID_CUT;
		expect(cutPose(s, beaconAt, k.hatch + 100)!.at.y).toBeCloseTo(-c.depth);
		expect(cutPose(s, beaconAt, k.up)!.at.y).toBeCloseTo(0);
		const turning = cutPose(s, beaconAt, k.up + c.turnMs / 2)!;
		expect(turning.walking).toBe(1);
		const faced = cutPose(s, beaconAt, k.fire)!;
		// Its aim: where its volley lands on the marked (#1282, below), never the beacon.
		const face = headingTo(hatch.at, s.aim);
		expect(Math.cos(faced.yaw - face)).toBeCloseTo(1);
		expect(faced.walking).toBe(0);
		expect(faced.walked).toBeCloseTo(c.steps * BEACON.stride);
		expect(cutPose(s, beaconAt, k.lowered - 1)!.at.y).toBeLessThan(-c.depth + 0.5);
		expect(cutPose(s, beaconAt, k.lowered)).toBeNull();
	});

	it('the hatch opens before the lift, and shuts once it is down', () => {
		const s = fired();
		const k = cutTimes(s);
		expect(hatchAt(s, k.hatch)!.open).toBe(0);
		expect(hatchAt(s, k.lift)!.open).toBe(1);
		expect(hatchAt(s, k.down)!.open).toBe(1);
		expect(hatchAt(s, k.end - 1)!.open).toBeLessThan(0.01);
		expect(hatchAt(s, k.end)).toBeNull();
	});

	it('every shot has a camera, the cross shot high and inside the hold', () => {
		const s = fired();
		const k = cutTimes(s);
		for (const at of [k.hatch, k.lift, k.up, k.cross, k.impact, k.down]) {
			const v = cutView(s, beaconAt, at + 1)!;
			expect(v).not.toBeNull();
			expect(Number.isFinite(v.eye.x + v.eye.y + v.eye.z)).toBe(true);
		}
		const cross = cutView(s, beaconAt, k.cross + 1)!;
		expect(cross.eye.y).toBeGreaterThan(100);
		expect(cutView(s, beaconAt, k.end)).toBeNull();
	});

	it('four muzzles, high on its back', () => {
		const m = cutMuzzles(cutPose(fired(), beaconAt, cutTimes(fired()).down)!);
		expect(m).toHaveLength(4);
		for (const p of m) expect(p.y).toBeGreaterThan(15);
	});

	it('turns to face the foes its volley is fired at, not the beacon (#1282)', () => {
		const s0 = planted().strike!;
		const foes = marked;
		const aim = volleyAim(beaconAt, foes, 7)!;
		const rounds = volley(s0.post, beaconAt, foes, s0.fireAt, 7, 0, cutFlight(BEACON));
		expect(roundsAim(rounds)).toEqual(aim);
		const s = { ...s0, rounds, aim };
		const k = cutTimes(s);
		const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
		// It comes up `turnBy` off its aim and turns to it.
		expect(turn(cutPose(s, beaconAt, k.up)!.yaw, headingTo(hatch.at, aim))).toBeCloseTo(
			DESTROID_CUT.turnBy
		);
		const yaw = cutPose(s, beaconAt, k.fire)!.yaw;
		expect(turn(yaw, headingTo(hatch.at, { x: 5, y: 0, z: 155 }))).toBeLessThan(0.1);
		expect(turn(yaw, headingTo(hatch.at, beaconAt))).toBeGreaterThan(0.2);
		// The smoke curls from the tips the shells left.
		const tips = cutMuzzles(cutPose(s, beaconAt, k.fire)!);
		for (const r of rounds.filter((r) => r.kind === 'shell')) expect(tips).toContainEqual(r.from);
	});

	it('with no foe to fire at it holds fire: no rounds, never facing the beacon, and the cut ends (#1282)', () => {
		const s0 = planted().strike!;
		// No target seen: it comes up and stays down its hatch's street.
		const k0 = cutTimes(s0);
		const yaw0 = cutPose(s0, beaconAt, k0.fire)!.yaw;
		const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
		expect(turn(yaw0, hatch.yaw)).toBeLessThan(1e-9);
		expect(turn(yaw0, headingTo(hatch.at, beaconAt))).toBeGreaterThan(0.2);
		const held = { ...s0, held: true, backAt: s0.fireAt };
		const k = cutTimes(held);
		// Straight from the fire shot to its ride down: nothing to watch cross or land.
		expect(k.down).toBe(held.fireAt);
		expect(cutShot(held, held.fireAt + 1)).toBe('down');
		expect(cutOver(held, k.end - 1)).toBe(false);
		expect(cutOver(held, k.end)).toBe(true);
	});

	it('a raid holding it pushes every beat later together', () => {
		const s = fired();
		const later = strikeDelayed(s, 160);
		const a = cutTimes(s),
			b = cutTimes(later);
		for (const key of Object.keys(a) as (keyof typeof a)[]) expect(b[key]).toBe(a[key] + 160);
	});

	it('`?destroidcut=off` is the kill switch; on by default', () => {
		expect(destroidCutOn('')).toBe(true);
		expect(destroidCutOn('?destroidcut=off')).toBe(false);
		expect(destroidCutOn('?destroidcut=0')).toBe(false);
		expect(destroidCutOn('?destroidcut=on')).toBe(true);
	});
});
