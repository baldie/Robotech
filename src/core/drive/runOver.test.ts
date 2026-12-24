/**
 * The Veritech walks over a car the player drove and left (#2879): it is
 * dented and costs the machine speed, as the same car does where the city
 * parked it (#413). Through `stepRun`, `stepWorld` and two pages in a room.
 */
import { describe, expect, it } from 'vitest';
import { afoot, calm, go, hands, start, two } from '../players/stepWorld.checks';
import { seatOf } from '../players/world';
import { stepRun, type Run } from '../run';
import { leftWhere, loneCar, shortOf, walkOn } from './runOver.checks';

const { id } = loneCar(calm);
const left = leftWhere(calm, id);
const FORMS = ['guardian', 'battloid'] as const;

/** Five seconds' walk: what the street cost, and the run after. */
function walk(run: Run) {
	let lost = 0;
	for (let i = 0; i < 300; i++) {
		const step = stepRun(run, walkOn, calm);
		lost += step.street?.lost ?? 0;
		run = step.run;
	}
	return { run, lost };
}
const carIn = (run: { readonly cars?: Run['cars'] | undefined }) =>
	run.cars?.find((c) => c.id === id);

describe('the Veritech walks over a car the player left (#2879)', () => {
	it.each(FORMS)('in %s it dents and slows the walk as the parked one does', (form) => {
		const from = shortOf(start(calm), calm, id, form);
		const parked = walk(from);
		calm.street!.stand(parked.run.street, parked.run.clock);
		expect(calm.drive!.condition(id)).toBe('dented');
		expect(parked.lost).toBeGreaterThan(1);

		const moved = walk({ ...from, cars: [left] });
		expect(carIn(moved.run)).toMatchObject({ id, dead: true, health: left.health });
		expect(moved.lost).toBeGreaterThan(1);
		// Dented, not emptied: no fire, no blast, as the parked one.
		expect(carIn(moved.run)!.burning).toBeUndefined();
	});
});

describe('...in a world of several (#2879)', () => {
	it.each(['ada', 'ben'])('%s walks over it: dented once, for everybody', (who) => {
		const walker: Run = { ...shortOf(start(calm), calm, id, 'battloid'), cars: [left] };
		const other: Run = { ...afoot(calm), cars: [left] };
		const world = who === 'ada' ? two(walker, other) : two(other, walker);
		const out = go({ ...world, cars: [left] }, 300, { [who]: walkOn }, calm);
		expect(carIn(out.world)).toMatchObject({ dead: true, health: left.health });
		for (const seat of ['ada', 'ben'])
			expect(carIn(seatOf(out.world, seat))).toMatchObject({ dead: true });
		// Told once, as the world's; the jolt to whoever walked over it alone.
		const told = out.events.flatMap((e) => (e.kind === 'street' ? [e] : []));
		const crushed = told.flatMap((e) => e.said.crushed ?? []);
		expect(crushed.filter((c) => c.id === id)).toHaveLength(1);
		const jolted = told.filter((e) => e.said.lost).map((e) => e.who);
		expect(jolted.length).toBeGreaterThan(0);
		expect(jolted.every((w) => !!w && 'player' in w && w.player === who)).toBe(true);
	});

	it('a car somebody sits in is not run over', () => {
		const walker: Run = shortOf(start(calm), calm, id, 'battloid');
		const world = two(walker, afoot(calm));
		const taken = { ...left, drivenBy: 'ben' };
		const out = go({ ...world, cars: [taken] }, 300, { ada: walkOn, ben: hands() }, calm);
		expect(carIn(out.world)!.dead).toBe(false);
	});
});
