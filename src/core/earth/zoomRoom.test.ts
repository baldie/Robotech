// The wheel's camera zoom on foot and in Cyclone armour, as a co-op room steps it (#3396).
import { describe, expect, it } from 'vitest';
import type { CameraZoom } from '../camera/zoom';
import { citySim } from '../city/simCity';
import { ARMOUR, standsArmoured } from '../drive/armour';
import type { Vec3 } from '../math';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { createLatch, latch, replayInput } from '../net/input';
import type { InputRecord, Press } from '../net/messages';
import { fromWire, PLAIN_SCREEN, withSight } from '../net/mp/roomSight';
import { record } from '../net/mp/script.checks';
import { isWireRecord, toWire } from '../net/mp/wire';
import { startRun } from '../net/start';
import { lookFrom, PILOT, type Pilot, type PilotTuning } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run } from '../run';

const SEARCH = '?biome=earth&cityseed=5&saddlegun=off';
const data = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const rules = buildCityRules(data, code, {
	sim: citySim(SEARCH, 5, { lowPower: false, graze: data.graze })
});
const FP: CameraZoom = { scale: 0.5, firstPerson: true };
const begin = () => startRun(rules, { from: 'deck', speed: 0, stages: [] });

/** One step of `run` on these hands, as the room reads them off the wire. */
function room(run: Run, zoom: CameraZoom | null, over: { presses?: Press[]; fire?: boolean }) {
	const r = record(0, over);
	const said: InputRecord = zoom ? { ...r, held: { ...r.held, zoom } } : r;
	const wire: unknown = JSON.parse(JSON.stringify(toWire(said)));
	if (!isWireRecord(wire)) throw new Error('refused at the door');
	const read = withSight(fromWire(wire), PLAIN_SCREEN, run, rules);
	const pending = createLatch();
	latch(pending, read);
	return stepRun(run, replayInput(pending, read), rules);
}
/** How far `to` is off the middle of `pilot`'s own eyes' view (m). */
function offSight(to: Vec3, pilot: Pilot, tuning: PilotTuning): number {
	const { head, dir } = lookFrom(pilot, tuning);
	const v = { x: to.x - head.x, y: to.y - head.y, z: to.z - head.z };
	const k = v.x * dir.x + v.y * dir.y + v.z * dir.z;
	return Math.hypot(v.x - dir.x * k, v.y - dir.y * k, v.z - dir.z * k);
}

describe('first person in a co-op room lands on the crosshair (#3396)', () => {
	it('with the hand blaster on foot', () => {
		const placed = placePilot(begin(), rules, { x: -40, y: 0, z: 0 }, Math.PI / 2);
		const run = { ...placed, scouts: [] };
		const at = (zoom: CameraZoom | null) => {
			const step = room(run, zoom, { presses: ['shoot'] });
			return offSight(step.blaster!.shot!.to, run.foot!, PILOT);
		};
		expect(at(FP)).toBeLessThan(0.05);
		expect(at(null)).toBeGreaterThan(0.3);
	});

	it('with the guns of the Cyclone’s armour', () => {
		const left = begin().cars![0]!;
		const near = placePilot(begin(), rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0);
		let run = stepRun(near, use, rules).run;
		const heading = Math.PI / 2;
		run = {
			...run,
			drive: { ...run.drive!, x: -40, z: 0, heading, vx: 0, vz: 0 },
			foot: { ...run.foot!, yaw: heading, facing: heading, pitch: 0 },
			tank: { level: 10, max: 10 },
			scouts: []
		};
		run = stepRun(run, hands({ transform: () => true }), rules).run;
		for (let t = 0; t < ARMOUR.changeMs / 16 + 4; t++) run = stepRun(run, hands(), rules).run;
		expect(standsArmoured(run.drive)).toBe(true);
		const at = (zoom: CameraZoom | null) => {
			let now = run;
			for (let t = 0; t < 30; t++) {
				const step = room(now, zoom, { fire: true });
				now = step.run;
				if (step.armour?.shot) return offSight(step.armour.shot.to, now.foot!, ARMOUR.legs);
			}
			throw new Error('it never fired');
		};
		expect(at(FP)).toBeLessThan(0.05);
		expect(at(null)).toBeGreaterThan(0.3);
	});
});
