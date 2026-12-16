import { describe, expect, it } from 'vitest';
import { FULL_NOTICE, fullNotice, quietNotice, type NoticeState } from './fullNotice';
import type { Supply, SupplyKind } from './supplies';

const crate = (id: number, kind: SupplyKind): Supply => ({ id, kind, x: 0, y: 0, z: 0, yaw: 0 });

/** Steps the notice through `frames` (what is touched at each clock), and returns what it said. */
function run(frames: [clock: number, touching: Supply[]][], from: NoticeState = quietNotice()) {
	let state = from;
	const said: [number, SupplyKind][] = [];
	for (const [clock, touching] of frames) {
		const next = fullNotice(state, touching, clock);
		state = next.state;
		if (next.say) said.push([clock, next.say]);
	}
	return { said, state };
}

describe('fullNotice (#868)', () => {
	const box = crate(3, 'missiles');
	const pack = crate(5, 'dumbfire');

	it('says nothing while nothing full is touched', () => {
		expect(
			run([
				[0, []],
				[100, []]
			]).said
		).toEqual([]);
	});

	it('says it once on contact, never again while the contact lasts', () => {
		const frames: [number, Supply[]][] = [];
		for (let t = 0; t <= 20_000; t += 100) frames.push([t, [box]]);
		expect(run(frames).said).toEqual([[0, 'missiles']]);
	});

	it('says it again on coming back once the cooldown is over', () => {
		const back = FULL_NOTICE.cooldownMs + 500;
		expect(
			run([
				[0, [box]],
				[100, []],
				[back, [box]]
			]).said
		).toEqual([
			[0, 'missiles'],
			[back, 'missiles']
		]);
	});

	it('does not repeat when the contact flickers at the edge of reach', () => {
		expect(
			run([
				[0, [box]],
				[100, []],
				[200, [box]],
				[300, []],
				[400, [box]]
			]).said
		).toEqual([[0, 'missiles']]);
	});

	it('the cooldown is a few seconds', () => {
		expect(FULL_NOTICE.cooldownMs).toBeGreaterThanOrEqual(2000);
		expect(FULL_NOTICE.cooldownMs).toBeLessThanOrEqual(8000);
	});

	it('another item touched is its own contact', () => {
		const later = FULL_NOTICE.gapMs + 100;
		expect(
			run([
				[0, [box]],
				[later, [box, pack]]
			]).said
		).toEqual([
			[0, 'missiles'],
			[later, 'dumbfire']
		]);
	});

	it('says one word at a time when two are touched at once, the other once the first has cleared', () => {
		const gap = FULL_NOTICE.gapMs;
		expect(
			run([
				[0, [box, pack]],
				[100, [box, pack]],
				[gap, [box, pack]],
				[gap + 100, [box, pack]]
			]).said
		).toEqual([
			[0, 'missiles'],
			[gap, 'dumbfire']
		]);
	});

	it('touched again inside the cooldown, it stays quiet for that whole contact', () => {
		const frames: [number, Supply[]][] = [
			[0, [box]],
			[100, []]
		];
		for (let t = 200; t <= 20_000; t += 100) frames.push([t, [box]]);
		expect(run(frames).said).toEqual([[0, 'missiles']]);
	});

	it('forgets an item it last spoke for long ago, and keeps its state small', () => {
		const { state } = run([
			[0, [box]],
			[100, []],
			[FULL_NOTICE.cooldownMs + 200, []]
		]);
		expect(state.spoken).toEqual([]);
		expect(state.touching).toEqual([]);
	});

	it('a word just said for one item holds back another touched straight after', () => {
		// Two crates side by side: the second waits for the first word to clear.
		const gap = FULL_NOTICE.gapMs;
		expect(gap).toBeGreaterThan(0);
		expect(
			run([
				[0, [box]],
				[100, []],
				[200, [pack]],
				[gap + 100, [pack]]
			]).said
		).toEqual([
			[0, 'missiles'],
			[gap + 100, 'dumbfire']
		]);
	});
});
