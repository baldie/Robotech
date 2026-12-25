/** Two players' spares in one world (#3032; multiplayer spec section 7.4): never up the same bay. */
import { describe, expect, it } from 'vitest';
import { spareUp, type Run, type RunRules } from '../run';
import { cityRules, onFootBy } from '../spacy/spareDeck.checks';
import { createWorld, joinWorld, seatOf, withSeat } from './world';

/** A city whose spares come up its street bays, as one with no hangar has them. */
const rules: RunRules = cityRules('&sparehangar=off');

describe("two players' spares (#3032)", () => {
	const from = onFootBy(0, rules);
	const lost = from.craft.position;
	const bayOf = (run: Run | null) => run!.hangar!.bay!.at;

	it('the pick is the player’s own: two lost at one place and moment do not share it', () => {
		const picks = ['ada', 'ben', 'cid', 'dee', 'eve'].map((you) =>
			JSON.stringify(bayOf(spareUp({ ...from, you }, lost, rules)))
		);
		expect(new Set(picks).size).toBeGreaterThan(1);
		// A player alone has the one they always had.
		expect(bayOf(spareUp(from, lost, rules))).toEqual(bayOf(spareUp({ ...from }, lost, rules)));
	});

	it('nor does one ever come up where another’s still waits', () => {
		for (let i = 0; i < 12; i++) {
			const clock = 60_000 + i * 977;
			const at = { ...from, clock };
			let world = joinWorld(createWorld(at, 'ada'), 'ben', at);
			world = withSeat(world, 'ada', spareUp(seatOf(world, 'ada'), lost, rules)!);
			world = withSeat(world, 'ben', spareUp(seatOf(world, 'ben'), lost, rules)!);
			const [a, b] = ['ada', 'ben'].map((id) => bayOf(seatOf(world, id)));
			expect(Math.hypot(a!.x - b!.x, a!.z - b!.z), `at ${clock}`).toBeGreaterThan(10);
		}
	});
});
