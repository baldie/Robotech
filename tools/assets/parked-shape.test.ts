import { beforeAll, describe, expect, it } from 'vitest';
import { defaultGuardianTuning } from '../../src/core/guardian/mode';
import { PILOT } from '../../src/core/onfoot/pilot';
import {
	BATTLOID_PARTS,
	expandParts,
	GUARDIAN_PARTS,
	type Part
} from '../../src/core/onfoot/shape';
import { BATTLOID_MARKS } from '../../src/render/transformMarks';
import { pose, readBattloid, vertices, type V } from './parkedPose.checks.ts';

const within = (p: Part, [x, y, z]: V, slack: number, below = slack) =>
	x >= p.x[0] - slack &&
	x <= p.x[1] + slack &&
	z >= p.z[0] - slack &&
	z <= p.z[1] + slack &&
	y >= p.y[0] - below &&
	y <= p.y[1] + slack;

/** The pilot's reach on foot: from the soles to the helmet, standing. */
const REACH = PILOT.height + 0.3;

/**
 * The parked machine's fitted parts (#523) against the committed hero, posed
 * as the game parks it: they hold the model (the soles sink a little into the
 * street, under `parkFootHeight`), and the places the pilot walks are clear
 * of it to the top of their helmet.
 */
describe.each([
	{
		form: 'Guardian',
		seconds: BATTLOID_MARKS.guardian,
		stance: true,
		foot: defaultGuardianTuning.parkFootHeight,
		parts: GUARDIAN_PARTS,
		// Under the nose, the forward fuselage, between the legs, under the tail and a wing.
		clear: [
			[0, 6],
			[0, 3],
			[0, -0.5],
			[0, -3],
			[-4.5, -4]
		]
	},
	{
		form: 'Battloid',
		seconds: BATTLOID_MARKS.battloid,
		stance: false,
		foot: defaultGuardianTuning.battloid.footHeight,
		parts: BATTLOID_PARTS,
		// Between the legs, and ahead of it under the gun.
		clear: [
			[0, 0.3],
			[0, 4]
		]
	}
])('the parked $form', ({ seconds, stance, foot, parts, clear }) => {
	let points: V[] = [];
	beforeAll(async () => {
		const doc = await readBattloid();
		pose(doc, seconds, stance);
		points = vertices(doc, foot);
	}, 60_000);

	it('holds the model in its parts, everything the pilot could walk into among them', () => {
		const boxes = expandParts(parts);
		const outside = points.filter((v) => !boxes.some((p) => within(p, v, 0.1, 0.35)));
		expect(outside.length / points.length).toBeLessThan(0.001);
		expect(outside.filter(([, y]) => y < REACH)).toEqual([]);
	});

	it('leaves room for the pilot where they should walk', () => {
		for (const [cx, cz] of clear) {
			const near = points.filter(
				([x, y, z]) => y < REACH && Math.hypot(x - cx!, z - cz!) < PILOT.radius + 0.2
			);
			expect(near, `at ${cx}, ${cz}`).toEqual([]);
		}
	});
});
