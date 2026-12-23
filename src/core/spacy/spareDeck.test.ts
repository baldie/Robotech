/**
 * The spare waits on the hangar lift's lowered deck (#1774), not at a street
 * bay. David (2026-12-16): "the spare veritech should spawn on a lowered
 * platform in the bunker", "let's have it spawn at the furthest". On a real
 * city's run with the hangar on, stepped by `stepRun` through the input
 * record (core/net), as the game is.
 */
import { describe, expect, it } from 'vitest';
import { startRun } from '../net/start';
import { quarryOf } from '../run';
import { inSpacyHangar } from '../city/spacyHangar';
import type { SpacyPassage } from '../city/spacyPassage';
import { HOLDS } from '../hold/hold';
import { STEP_MS } from '../loop';
import { runway, blockedOver, TAKEOFF } from '../spare/takeoff';
import { LIFT, machineBelow } from './lift';
import { PASSAGE_DOOR, passageDoor } from './passage';
import {
	rules,
	hangars,
	play,
	onFootBy,
	lose,
	foeNear,
	furthest,
	deckOf,
	flatGap
} from './spareDeck.checks';

describe('the spare waits on the lowered deck of the furthest hangar (#1774)', () => {
	it('has several hangars, the spare, and death on this city', () => {
		expect(hangars.length).toBeGreaterThanOrEqual(3);
		expect(rules.spare?.tuning.hangar).toBe(true);
		expect(rules.death).toBeTruthy();
	});

	it('the parked machine lost: the spare on the lowered deck in the hangar furthest from the wreck, a Fighter on its wheels, untouched', () => {
		const run = onFootBy(0);
		const lost = { ...hangars[0]!.at };
		const spare = lose(run, lost);
		const far = furthest(lost);
		// Furthest of them all from where it went down, measured on plan.
		hangars.forEach((h) =>
			expect(flatGap(h.at, lost)).toBeLessThanOrEqual(flatGap(hangars[far]!.at, lost))
		);
		expect(far).not.toBe(0);
		expect(spare.hangar).toMatchObject({ spares: 0, bay: null, deck: far, untouched: true });
		expect(spare.hangar!.wreck!.at).toEqual(lost);
		expect(inSpacyHangar(hangars[far]!, spare.craft.position)).toBe(true);
		expect(spare.craft.position.y).toBeCloseTo(hangars[far]!.floor + TAKEOFF.rideHeight, 6);
		expect(spare.mode!.form).toBe('fighter');
		expect(spare.wheels).not.toBeNull();
		expect(spare.death.mia).toBeNull();
		// The next tick, the player's lift is that hangar's, its deck down and its street door shut.
		const after = play(spare, {}, 120);
		expect(after.spacy).toMatchObject({ hangar: far, deck: 1, ride: null, door: 0 });
		expect(after.craft.position).toEqual(spare.craft.position);
		// Not in any foe's world: no parked machine on the quarry.
		expect(quarryOf(after, rules.spare!.tuning).parked).toBeUndefined();
	});

	it("faces the longest clear run of street from its pad (#792), so it can take off from the top, or the test names the pad that can't", () => {
		const g = rules.guardian!;
		const short: string[] = [];
		hangars.forEach((h, i) => {
			const spare = lose(onFootBy(i), { ...h.at });
			const k = deckOf(spare);
			const p = hangars[k]!.pad;
			const mid = { x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2 };
			const best = runway(mid, blockedOver(g.ground, hangars[k]!.ground));
			const q = spare.craft.orientation;
			// The nose: +z turned by the craft's yaw.
			const nose = { x: 2 * (q.x * q.z + q.w * q.y), z: 1 - 2 * (q.x * q.x + q.y * q.y) };
			expect(Math.atan2(nose.x, nose.z)).toBeCloseTo(
				Math.atan2(Math.sin(best.heading), Math.cos(best.heading)),
				4
			);
			if (best.run < TAKEOFF.clearRun && !short.includes(`pad ${k}`)) short.push(`pad ${k}`);
		});
		// Seed 5's pads with no full run beside the blockhouse and the mast (#1617): from
		// these the pilot lifts off in Guardian, as from any street (Scout's review call).
		expect(short.sort()).toEqual(['pad 0', 'pad 3']);
	});

	it('boarded and held: rides up with a foe 200 m from the lift; at the top that foe stops a ride down', () => {
		const start = onFootBy(0);
		const withLead = startRun(rules, { from: 'chase', speed: 150, stages: [] });
		let run = play(lose(start, { ...hangars[0]!.at }), {}, 5);
		const k = deckOf(run);
		// Climbed in (the boarding press, as core/run marks it): the pilot in it, the spare in their world.
		run = { ...run, foot: null, footBefore: null, hangar: { ...run.hangar!, untouched: false } };
		run = foeNear(run, k, 200, withLead);
		run = play(run, {}, 10);
		const foeGap = () => flatGap(run.lead!.position, hangars[k]!.at);
		expect(foeGap()).toBeLessThan(LIFT.alarm);
		expect(run.spacy!.light).toBe('red');
		expect(run.spacy!.door).toBe(0);
		// Held: the hold fills under red with the door shut, and the deck rides up.
		run = play(run, { exit: true, held: true }, Math.ceil(HOLDS.lift / STEP_MS) + 3);
		expect(run.spacy!.ride).toBe('up');
		run = play(run, {}, Math.ceil((LIFT.rideMs + LIFT.doorMs) / STEP_MS) + 30);
		expect(run.spacy).toMatchObject({ deck: 0, ride: null, inside: false });
		expect(run.craft.position.y).toBeCloseTo(hangars[k]!.ground + TAKEOFF.rideHeight, 1);
		// The same foe 200 m away stops a ride down.
		expect(run.spacy!.light).toBe('red');
		run = play(run, { exit: true, held: true }, 120);
		expect(run.spacy!.ride).toBeNull();
		expect(run.spacy!.deck).toBe(0);
	});

	it('the pilot in another hangar when it is lost: the lift waits for them to come out, so their door never shuts on them', () => {
		const run = onFootBy(0);
		const lost = { ...hangars[0]!.at };
		const far = furthest(lost);
		const inside = { ...run, spacy: { ...run.spacy!, hangar: 0, inside: true } };
		const spare = lose(inside, lost);
		const held = play({ ...spare, foot: null }, {}, 1);
		// Still hangar 0's record while they are below there.
		expect(held.spacy!.hangar).toBe(0);
		// Out on the street: the record goes to the spare's hangar, its deck down.
		const out = play({ ...spare, spacy: { ...spare.spacy!, hangar: 0, inside: false } }, {}, 2);
		expect(out.spacy).toMatchObject({ hangar: far, deck: 1 });
	});

	it('the pilot already in that hall: the deck brings it down the shaft', () => {
		const run = onFootBy(0);
		const lost = { ...hangars[0]!.at };
		const far = furthest(lost);
		const h = hangars[far]!;
		const hall = { x: h.at.x - h.out[0] * 30, y: h.floor, z: h.at.z - h.out[1] * 30 };
		const pilot = rules.foot!.code.createPilot(hall, 0);
		const below = {
			...run,
			foot: pilot,
			footBefore: pilot,
			spacy: { ...run.spacy!, hangar: far, inside: true }
		};
		let spare = play(lose(below, lost), {}, 2);
		expect(spare.spacy!.ride).toBe('down');
		spare = play(spare, {}, Math.ceil(LIFT.rideMs / STEP_MS) + 120);
		expect(spare.spacy).toMatchObject({ hangar: far, deck: 1, ride: null, door: 0 });
		expect(spare.craft.position.y).toBeCloseTo(h.floor + TAKEOFF.rideHeight, 1);
	});

	it("an untouched spare waiting in one hangar leaves every other depot's passage door to open for the pilot on foot (#2159)", () => {
		const lost = { ...hangars[0]!.at };
		const far = furthest(lost);
		const spare = play(lose(onFootBy(0), lost), {}, 3);
		expect(spare.hangar).toMatchObject({ deck: far, untouched: true });
		const k = hangars.findIndex((h, i) => i !== far && !!(h as { passage?: unknown }).passage);
		expect(k, 'another hangar with a passage').toBeGreaterThanOrEqual(0);
		const p = (hangars[k] as unknown as { passage: SpacyPassage }).passage;
		// On foot in the depot's room, a metre before its door.
		const at = {
			x: p.door.at.x - p.door.out[0],
			y: p.top,
			z: p.door.at.z - p.door.out[1]
		};
		const pilot = rules.foot!.code.createPilot(at, 0);
		const walking = { ...spare, foot: pilot, footBefore: pilot };
		const after = play(walking, {}, Math.ceil(PASSAGE_DOOR.doorMs / STEP_MS) + 10);
		expect(passageDoor(after.spacy, k)).toBe(1);
	});

	it('a machine down in its hangar is off every foe list: no parked quarry, and never hit there', () => {
		const run = play(lose(onFootBy(0), { ...hangars[0]!.at }), {}, 5);
		// Boarded once and parked there again: an ordinary machine of theirs, down in the hall.
		const parked = play({ ...run, hangar: { ...run.hangar!, untouched: false } }, {}, 5);
		expect(machineBelow(parked.spacy)).toBe(true);
		expect(quarryOf(parked, rules.spare!.tuning).parked).toBeUndefined();
		// The same machine on the street would be on it.
		const street = { ...parked, spacy: { ...parked.spacy!, deck: 0 } };
		expect(quarryOf(street, rules.spare!.tuning).parked).toBeDefined();
	});

	it('two players on one world: each spare waits in the hangar furthest from their own wreck, on their own record', () => {
		// Each page runs its own run (the relay phases, #1771): one code path.
		const a = lose(onFootBy(0), { ...hangars[0]!.at });
		const fa = furthest(hangars[0]!.at);
		const b = lose(onFootBy(fa), { ...hangars[fa]!.at });
		const fb = furthest(hangars[fa]!.at);
		const [pa, pb] = [play(a, {}, 3), play(b, {}, 3)];
		expect(pa.spacy).toMatchObject({ hangar: fa, deck: 1 });
		expect(pb.spacy).toMatchObject({ hangar: fb, deck: 1 });
		expect(pa.hangar!.deck).toBe(fa);
		expect(pb.hangar!.deck).toBe(fb);
	});
});
