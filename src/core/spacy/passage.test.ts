/**
 * The passage's door, each player's own (#1773). David, 2026-12-16: "It has a
 * door that behaves similar to the lift only opening for the current player."
 *
 * Its state lives on the player's lift record (#1771), stepped on the tick:
 * it slides open as that player's pilot comes near on foot and shuts behind
 * them; another player's record beside it stays shut; past its threshold the
 * player is in the hangar's instance (`inside`), back in the room they are
 * not. No red state: nothing outside keeps it shut. A shut door is a box the
 * pilot walks into; an open one is not.
 */
import { describe, expect, it } from 'vitest';
import { defaultGrazeTuning } from '../collision/graze';
import { citySim } from '../city/simCity';
import type { SpacyHangar } from '../city/spacyHangar';
import type { SpacyPassage } from '../city/spacyPassage';
import type { Vec3 } from '../math';
import { STEP_MS } from '../loop';
import { createLift, spacyInstance, type SpacyLift } from './lift';
import { PASSAGE_DOOR, passageDoor, passageDoorBoxes, stepPassage } from './passage';

let cached: readonly SpacyHangar[] | null = null;
function hangars(): readonly SpacyHangar[] {
	cached ??=
		citySim('?cityseed=5', 5, { lowPower: false, graze: defaultGrazeTuning }).layout.spacyHangars ??
		[];
	return cached;
}
const passageOf = (h: SpacyHangar | undefined) =>
	(h as { passage?: SpacyPassage | null } | undefined)?.passage ?? null;

/** Steps `n` ticks with the pilot at `at` (null: in the machine). */
function run(lift: SpacyLift, at: Vec3 | null, n: number): SpacyLift {
	let l = lift;
	for (let i = 0; i < n; i++) l = stepPassage(hangars(), l, at, STEP_MS);
	return l;
}
const ticks = (ms: number) => Math.ceil(ms / STEP_MS) + 1;

/** A point in the room before the door, `back` metres in from it. */
function before(p: SpacyPassage, back: number): Vec3 {
	return { x: p.door.at.x - p.door.out[0] * back, y: p.top, z: p.door.at.z - p.door.out[1] * back };
}
/** A point in the corridor past the door, `on` metres out. */
function past(p: SpacyPassage, on: number): Vec3 {
	return { x: p.door.at.x + p.door.out[0] * on, y: p.top, z: p.door.at.z + p.door.out[1] * on };
}

describe("the passage's door, each player's own (#1773)", () => {
	it('starts shut on a new record', () => {
		expect(createLift().passage).toBe(0);
	});

	it(
		'slides open as the pilot comes near on foot, and shuts behind them once they are away',
		{ timeout: 60_000 },
		() => {
			const hs = hangars();
			const k = hs.length - 1;
			const p = passageOf(hs[k]);
			expect(p, 'the last hangar has a passage').toBeTruthy();
			if (!p) return;
			const far = before(p, 8);
			let lift = run(createLift(k), far, 5);
			expect(passageDoor(lift, k)).toBe(0);
			lift = run(lift, before(p, 1.5), ticks(PASSAGE_DOOR.doorMs));
			expect(passageDoor(lift, k)).toBe(1);
			lift = run(lift, past(p, 6), ticks(PASSAGE_DOOR.doorMs));
			expect(passageDoor(lift, k)).toBe(0);
		}
	);

	it('does not open for a machine, only a pilot on foot', { timeout: 60_000 }, () => {
		const hs = hangars();
		const p = passageOf(hs[0]);
		expect(p).toBeTruthy();
		if (!p) return;
		const lift = run(createLift(0), null, ticks(PASSAGE_DOOR.doorMs));
		expect(passageDoor(lift, 0)).toBe(0);
	});

	it(
		"opens for one player only: another's record beside the door stays shut",
		{ timeout: 60_000 },
		() => {
			const hs = hangars();
			const p = passageOf(hs[0]);
			expect(p).toBeTruthy();
			if (!p) return;
			let mine = createLift(0);
			let theirs = createLift(0);
			for (let i = 0; i < ticks(PASSAGE_DOOR.doorMs); i++) {
				mine = stepPassage(hs, mine, before(p, 1), STEP_MS);
				// Beside the door, but more than the door's reach from its middle along the wall.
				theirs = stepPassage(hs, theirs, before(p, PASSAGE_DOOR.near + 1), STEP_MS);
			}
			expect(passageDoor(mine, 0)).toBe(1);
			expect(passageDoor(theirs, 0)).toBe(0);
			// Nobody but the record's hangar's door is ever open.
			for (let i = 1; i < hs.length; i++) expect(passageDoor(mine, i)).toBe(0);
		}
	);

	it(
		"past the threshold the player is in the hangar's instance; back in the room, they are not",
		{ timeout: 60_000 },
		() => {
			const hs = hangars();
			const k = 1;
			const p = passageOf(hs[k]);
			expect(p).toBeTruthy();
			if (!p) return;
			let lift = run(createLift(k), before(p, 1), ticks(PASSAGE_DOOR.doorMs));
			expect(spacyInstance(lift)).toBeNull();
			lift = run(lift, past(p, 1), 1);
			expect(spacyInstance(lift)).toBe(k);
			const end = p.route.at(-1)!;
			lift = run(lift, end, 1);
			expect(spacyInstance(lift)).toBe(k);
			lift = run(lift, before(p, 1), 1);
			expect(spacyInstance(lift)).toBeNull();
		}
	);

	it(
		'takes the record to the hangar whose door the pilot is at, only while the lift stands idle',
		{ timeout: 60_000 },
		() => {
			const hs = hangars();
			expect(hs.length).toBeGreaterThanOrEqual(2);
			const p = passageOf(hs[1]);
			expect(p).toBeTruthy();
			if (!p) return;
			const idle = run(createLift(0), before(p, 1), ticks(PASSAGE_DOOR.doorMs));
			expect(idle.hangar).toBe(1);
			expect(passageDoor(idle, 1)).toBe(1);
			// The deck down at the first hangar (the machine parked in its hall): the record stays, the door shut.
			const busy: SpacyLift = { ...createLift(0), deck: 1, door: 1 };
			const held = run(busy, before(p, 1), ticks(PASSAGE_DOOR.doorMs));
			expect(held.hangar).toBe(0);
			expect(passageDoor(held, 1)).toBe(0);
		}
	);

	it('a shut door is a box the pilot meets; an open one is none', { timeout: 60_000 }, () => {
		const hs = hangars();
		const p = passageOf(hs[0]);
		expect(p).toBeTruthy();
		if (!p) return;
		const at = before(p, 1);
		const shut = createLift(0);
		const boxes = passageDoorBoxes(hs, shut, at, 3);
		expect(boxes.length).toBe(1);
		const b = boxes[0]!;
		expect(Math.hypot(b.center.x - p.door.at.x, b.center.z - p.door.at.z)).toBeLessThan(1e-6);
		const open = run(shut, at, ticks(PASSAGE_DOOR.doorMs));
		expect(passageDoorBoxes(hs, open, at, 3)).toEqual([]);
		// Far from every door: nothing.
		expect(passageDoorBoxes(hs, shut, { x: 0, y: 0, z: 0 }, 3)).toEqual([]);
	});
});
