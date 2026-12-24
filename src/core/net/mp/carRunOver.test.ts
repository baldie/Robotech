// A left car one player's Battloid walks over is dented on the other page too
// (#2879): each page steps its own run, and the room tells the rest (#2489).
import { describe, expect, it } from 'vitest';
import type { MovedCar } from '../../drive';
import { leftWhere, loneCar, shortOf, walkOn } from '../../drive/runOver.checks';
import { start } from '../../players/stepWorld.checks';
import { applyAct } from '../acts';
import { stepRun, type Run } from '../../run';
import { createPageCars, createRoomCars } from './cars';
import { rules } from './sharedCars.checks';

describe('a left car run over in one player’s run (#2879)', () => {
	it('is dented on the other page, where it stands, its health kept', () => {
		const { id } = loneCar(rules);
		const left = leftWhere(rules, id);
		const stock = rules.drive!.cars;
		const room = createRoomCars();
		const seats = [0, 1].map((seat) => {
			room.join(seat);
			const run: Run = seat
				? start(rules)
				: { ...shortOf(start(rules), rules, id, 'battloid'), cars: [left] };
			return { seat, run, page: createPageCars() };
		});
		const carIn = (run: Run): MovedCar | undefined => run.cars?.find((c) => c.id === id);
		let whole = false;
		for (let t = 0; t < 300; t++) {
			for (const s of seats) {
				const act = s.page.act({ cars: s.run.cars, stock });
				if (act) s.run = applyAct(s.run, rules, act);
				// The walker walks; the other's run stands as it is, hearing only.
				if (!s.seat) s.run = stepRun(s.run, walkOn, rules).run;
				s.page.stepped({ cars: s.run.cars, stock });
				room.up(s.seat, s.page.up());
				s.page.heard(room.down(s.seat), s.seat);
			}
			// The other page had it whole first: the dent is news to it.
			whole ||= carIn(seats[1]!.run)?.dead === false;
		}
		expect(whole).toBe(true);
		for (const { run } of seats)
			expect(carIn(run)).toMatchObject({ id, dead: true, health: left.health });
	});
});
