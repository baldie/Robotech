import { beforeAll, describe, expect, it } from 'vitest';
import { PILOT } from '../../src/core/onfoot/pilot';
import { SEAT } from '../../src/render/climb';
import { PILOT_NODES } from '../../src/render/cockpit';
import { BATTLOID_MARKS } from '../../src/render/transformMarks';
import { pose, readBattloid, vertices, type V } from './parkedPose.checks.ts';

/** The climb out (#4084) starts where the committed hero's own seated pilot is, in each form they can leave. */
describe.each([
	{ form: 'Fighter', seconds: 0, stance: false, seat: SEAT.guardian },
	{ form: 'Guardian', seconds: BATTLOID_MARKS.guardian, stance: true, seat: SEAT.guardian },
	// The New Veritech's cockpit (#4282) is a little smaller and further forward.
	{ form: 'new Fighter', seconds: 0, stance: false, seat: SEAT.guardian, model: 'new-veritech' },
	{ form: 'Battloid', seconds: BATTLOID_MARKS.battloid, stance: false, seat: SEAT.battloid }
] as const)('the seat of the $form', ({ seconds, stance, seat, ...of }) => {
	let figure: V[] = [];
	beforeAll(async () => {
		const doc = await readBattloid('model' in of ? of.model : 'vermillion');
		pose(doc, seconds, stance);
		const seated: readonly string[] = PILOT_NODES;
		figure = vertices(doc, 0, (n) => seated.includes(n.getName()));
	}, 60_000);

	it('is where the seated figure is, the climber stood up through its middle', () => {
		const span = (i: 0 | 1 | 2) => {
			const all = figure.map((v) => v[i]);
			return [Math.min(...all), Math.max(...all)] as const;
		};
		const [x0, x1] = span(0);
		const [y0, y1] = span(1);
		const [z0, z1] = span(2);
		expect(seat.x).toBeGreaterThan(x0);
		expect(seat.x).toBeLessThan(x1);
		expect(seat.z).toBeGreaterThan(z0);
		expect(seat.z).toBeLessThan(z1);
		const hips = seat.y + PILOT.height / 2;
		expect(hips).toBeGreaterThan(y0 - 0.1);
		expect(hips).toBeLessThan(y1);
	});
});
