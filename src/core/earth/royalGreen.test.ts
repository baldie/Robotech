// The green Royal Command Battloid (#3432): it fires the moment it sees you, finds you poorly, and breaks what you hide in.
import { describe, expect, it } from 'vitest';
import { clearLine } from '../guide/alert';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { FEEL } from './feel';
import { give, RANK } from './invidOrders';
import { HUES, ROYAL, royalAt, type RoyalHue, type RoyalMind, type RoyalSenses } from './royal';
import { attacks, strayed, watch } from './royal.checks';
import { isRoyalStage, pickShotRoyal } from './royalPose';
import { scoutAt, type Scout } from './scout';
import { apart, at, townOf } from './scout.checks';

const { world } = townOf(5, '&saddlegun=off');
const EAST = Math.PI / 2;
const HERE = at(0, 0);
const green = (x = -30, z = 0, up = 3, more: Partial<RoyalMind> = {}): Scout => {
	const s = royalAt(world, { x, z }, EAST, 7, up, 'green');
	return { ...s, royal: { ...s.royal!, ...more } };
};
/** A plain house with its lot clear of the others. */
const HOUSE = world.layout.buildings.findIndex((b) => !b.prefab && b.parts[0]!.y1 === 4);
const { lot } = world.layout.buildings[HOUSE]!;
const MID = at((lot.x0 + lot.x1) / 2, (lot.z0 + lot.z1) / 2);
const inLot = (p: Vec3, by = 1) =>
	p.x > lot.x0 - by && p.x < lot.x1 + by && p.z > lot.z0 - by && p.z < lot.z1 + by;

describe('it does not hesitate (#3432)', () => {
	it('attacks somebody who has not fired as soon as it has made them out, its warning first all the same', () => {
		const { steps } = watch(green(), world, 8, () => HERE);
		const saw = steps.find((s) => s.raised === 'spotted');
		const began = steps.find(attacks);
		const shot = steps.find((s) => s.fires || s.launches);
		expect(shot).toBeDefined();
		// It comes down to where its warning can be seen first.
		expect(began!.ms - saw!.ms).toBeLessThan(2000);
		expect(shot!.ms - began!.ms).toBeGreaterThan(900);
		expect(began!.warns).toBeDefined();
	});

	it('goes on at them for as long as it sees them, with nobody firing back', () => {
		const { steps } = watch(green(), world, 40, () => HERE);
		const late = steps.filter((s) => s.ms > 25_000 && (s.fires || s.launches));
		expect(late.length).toBeGreaterThan(2);
	});
});

describe('it finds you poorly (#3432)', () => {
	/** How long one of `hue` takes to see somebody stood behind a house whose engine ran for a second (ms). */
	const finds = (hue: RoyalHue, from: Vec3, hid: Vec3) => {
		const s = royalAt(world, from, EAST, 7, ROYAL.high.rounds, hue);
		const engine = [{ at: hid, reach: FEEL.engine, runs: true as const }];
		const { steps } = watch(
			s,
			world,
			90,
			() => hid,
			(ms) => (ms < 1000 ? { pulses: engine } : {}),
			(x) => x.scout.alert.state === 'spotted'
		);
		return steps.length * STEP_MS;
	};

	it('takes clearly longer than the pink one to find the same hidden player, from the same spot and start', () => {
		const hid = world.places.hiding.filter((p) => p.building !== undefined && Math.abs(p.x) < 90);
		const from = at(-170, 60);
		const out = hid.filter(
			(p) => !clearLine(world.sight, at(from.x, from.z, 20), at(p.x, p.z, 1.4))
		);
		const picks = [0.1, 0.3, 0.5, 0.7, 0.9]
			.map((k) => out[Math.floor(k * out.length)]!)
			.map((p) => at(p.x, p.z));
		expect(picks.length).toBeGreaterThan(2);
		const sum = (hue: RoyalHue) => picks.reduce((ms, p) => ms + finds(hue, from, p), 0);
		expect(sum('green')).toBeGreaterThan(1.5 * sum('pink'));
	}, 30_000);

	it('feels an engine and a shot only from nearby', () => {
		expect(HUES.green.feels).toBeLessThan(1);
		const hears = (off: number, senses: (p: Vec3) => RoyalSenses) => {
			const p = at(-30 + off, 0);
			return watch(
				green(),
				world,
				0.5,
				() => null,
				() => senses(p)
			).s.alert.state;
		};
		const engine = (p: Vec3) => ({ pulses: [{ at: p, reach: FEEL.engine, runs: true as const }] });
		const shot = (p: Vec3) => ({ shots: [p] });
		expect([hears(50, engine), hears(200, engine)]).toEqual(['heard', 'unaware']);
		expect([hears(40, shot), hears(200, shot)]).toEqual(['heard', 'unaware']);
	});

	it('sends the others to look, at places and never at somebody it has not seen', () => {
		const hid = at(MID.x, MID.z);
		const { steps } = watch(green(-60, 40, 20), world, 50, () => null);
		const orders = steps.flatMap((s) => s.order ?? []);
		expect(orders.length).toBeGreaterThan(1);
		expect(steps.filter((s) => s.calls).length).toBe(orders.length);
		for (const o of orders) {
			expect(o.rank).toBe(RANK.royalCommand);
			expect(world.places.rounds.some((p) => apart(p, o.at) < 1)).toBe(true);
			expect(apart(o.at, hid)).toBeGreaterThan(1);
		}
	});

	it('goes where its own have somebody, the pink one among them', () => {
		const pink = royalAt(world, { x: 60, z: 0 }, EAST, 8, 6, 'pink');
		const seeing: Scout = {
			...pink,
			alert: { ...pink.alert, state: 'spotted', at: at(90, 0), sees: true, seeMs: 900 }
		};
		const { s } = watch(
			green(-60, 0, 20),
			world,
			12,
			() => null,
			() => ({ others: [seeing] })
		);
		expect(apart(s.position, seeing.position)).toBeLessThan(45);
	});
});

it('is staged for a capture by a word (`?shotroyal=30:green`)', () => {
	const stage = pickShotRoyal('?shotroyal=30:green');
	expect(stage).toEqual({ kind: 'royal', off: 30, roused: false, hue: 'green' });
	expect(isRoyalStage({ ...stage })).toBe(true);
	expect(isRoyalStage({ ...stage, hue: 'blue' })).toBe(false);
	expect(pickShotRoyal('?shotroyal=30:blue')).toBeNull();
});

describe('it breaks things to find you (#3432)', () => {
	const out = at(lot.x0 - 3, MID.z);
	const from = green(lot.x0 - 30, MID.z);

	it('saw somebody go into a house: it fires at that house, warned, and at nothing else', () => {
		// In plain view by the wall, then gone inside.
		const { steps } = watch(from, world, 30, (ms) => (ms < 1200 ? out : null));
		const shots = steps.filter((s) => s.ms > 4000).flatMap((s) => s.fires ?? s.launches ?? []);
		expect(shots.length).toBeGreaterThan(5);
		for (const { at: p } of shots) expect(inLot(p)).toBe(true);
		expect(strayed(world, steps)).toEqual([]);
	});

	it('stops once it has come down', () => {
		const { steps } = watch(
			from,
			world,
			30,
			(ms) => (ms < 1200 ? out : null),
			(ms) => ({
				fallen: (id) => id === HOUSE && ms > 12_000
			})
		);
		expect(steps.some((s) => s.ms < 12_000 && (s.fires || s.launches))).toBe(true);
		expect(steps.filter((s) => s.ms > 13_000 && (s.fires || s.launches))).toEqual([]);
	});

	/** Three Scouts by the house's west wall, each `as`. */
	const round = (as: (s: Scout) => Scout) =>
		[-3, 0, 3].map((z, k) => as(scoutAt(world, { x: lot.x0 - 3, z: MID.z + z }, EAST, k + 20)));
	const shotsWith = (others: readonly Scout[]) =>
		watch(
			from,
			world,
			25,
			() => null,
			() => ({ others })
		).steps.flatMap((s) => s.fires ?? s.launches ?? []);

	it('does the same to one its crowd is round, once they have seen somebody or feel an engine there', () => {
		const lost = (s: Scout): Scout => ({
			...s,
			alert: { ...s.alert, state: 'spotted', at: MID, unseenMs: 400 }
		});
		const feel = (s: Scout): Scout => ({
			...s,
			alert: { ...s.alert, state: 'heard', at: MID },
			mind: { ...s.mind, felt: { at: MID, ms: 900, quietMs: 0 } }
		});
		for (const as of [lost, feel]) {
			const theirs = shotsWith(round(as));
			expect(theirs.length).toBeGreaterThan(3);
			for (const { at: p } of theirs) expect(inLot(p)).toBe(true);
			// Two are no crowd.
			expect(shotsWith(round(as).slice(0, 2))).toEqual([]);
		}
	});

	it('never brings one down at random: not for Scouts on their rounds, nor for those somebody only sent there', () => {
		expect(shotsWith(round((s) => s))).toEqual([]);
		const by = { id: 7, rank: RANK.royalCommand, position: from.position };
		const order = { by: 7, rank: by.rank, at: MID, leave: [] };
		const sent = give(
			round((s) => s),
			by,
			order
		);
		expect(sent.map((s) => s.alert.state)).toEqual(['heard', 'heard', 'heard']);
		expect(shotsWith(sent)).toEqual([]);
		// Nor once the order has worn off, and they are there still.
		expect(shotsWith(sent.map(({ told, ...s }) => (void told, s)))).toEqual([]);
	});

	it('fires at it too with an engine running in there, felt all the while', () => {
		const running = { pulses: [{ at: MID, reach: FEEL.engine, runs: true as const }] };
		const { steps } = watch(
			from,
			world,
			20,
			(ms) => (ms < 1200 ? out : null),
			() => running
		);
		const shots = steps.filter((s) => s.ms > 4000).flatMap((s) => s.fires ?? s.launches ?? []);
		expect(shots.length).toBeGreaterThan(5);
		for (const { at: p } of shots) expect(inLot(p)).toBe(true);
	});

	it('leaves the house once it hears them somewhere else', () => {
		const { s } = watch(
			from,
			world,
			8,
			(ms) => (ms < 1200 ? out : null),
			(ms) => (ms > 5000 ? { shots: [at(from.position.x - 45, MID.z)] } : {})
		);
		expect(s.royal!.razes).toBeUndefined();
	});

	it('is the green one’s way alone: the pink one leaves the house be, though roused', () => {
		const pink = { ...from, royal: { ...from.royal!, hue: 'pink' as const } };
		const shots = (s: Scout) =>
			watch(
				s,
				world,
				9,
				(ms) => (ms < 1200 ? out : null),
				(ms) => (ms < 100 ? { shots: [out] } : {})
			)
				.steps.filter((x) => x.ms > 4500)
				.flatMap((x) => x.fires ?? x.launches ?? []).length;
		expect(shots(pink)).toBe(0);
		expect(shots(from)).toBeGreaterThan(0);
	});
});
