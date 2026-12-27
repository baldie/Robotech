// Streets and sidewalks only (#810, #3314): a car driven at a laid-out park
// (#2274) stops at its lawns, and its diagonal paths between them stay open.
// On real cities, a boarded car stepped by the real `stepRun`.
import { describe, expect, it } from 'vitest';
import { grassAreas, overGrass } from '../city/grass';
import { groundAt } from '../city/levels';
import type { CityLayout, Rect } from '../city/layout';
import { parkPlan } from '../city/parkPlan';
import { citySim } from '../city/simCity';
import { defaultGrazeTuning } from '../collision/graze';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { stepRun, type Run, type RunInput } from '../run';
import type { Drive } from './drive';
import { driveFence, fenceWorld } from './fence';
import { GAS } from './gasButton.checks';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const ahead: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => GAS
};

function city(seed: number) {
	const search = `?cityseed=${seed}&death=off`;
	const sim = citySim(search, seed, { lowPower: true, graze: defaultGrazeTuning });
	const rules = buildCityRules(
		cityRulesData(search, { seed, lowPower: true, arrival: true }),
		code,
		{
			sim
		}
	);
	const seated = startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: [{ kind: 'drive', dying: false }]
	});
	return { layout: sim.layout, rules, seated };
}

/** The laid-out parks a car can reach from the street: none up on a terrace. */
const streetParks = (layout: CityLayout): Rect[] =>
	layout.open.filter(
		(o) =>
			o.kind === 'park' &&
			parkPlan(o, 'park') &&
			groundAt(layout, (o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2) === 0
	);

/** The button held from rest at (x, z) toward (tx, tz) for `seconds`: every place the car was. */
function drive(
	c: ReturnType<typeof city>,
	x: number,
	z: number,
	tx: number,
	tz: number,
	seconds = 6
) {
	const heading = Math.atan2(tx - x, tz - z);
	const from: Drive = { ...c.seated.drive!, x, y: 0, z, heading, vx: 0, vz: 0, vy: 0 };
	let run: Run = { ...c.seated, drive: from };
	const track: Drive[] = [];
	for (let i = 0; i < seconds * 60 && run.drive; i++) {
		run = stepRun(run, ahead, c.rules).run;
		if (run.drive) track.push(run.drive);
	}
	return track;
}

const onLawn = (layout: CityLayout, d: Drive) =>
	grassAreas(layout).some(
		(a) => a.kind === 'park' && Math.abs(d.y - a.y) < 0.5 && overGrass(a, d.x, d.z)
	);

describe('a car driven at a park (#3314)', () => {
	it.each([2, 4, 6])(
		'city seed %i: never stands on a lawn, from any side',
		(seed) => {
			const c = city(seed);
			const parks = streetParks(c.layout);
			expect(parks.length).toBeGreaterThan(0);
			let met = 0;
			for (const p of parks) {
				const starts: [number, number, number, number][] = [];
				for (const f of [0.35, 0.5, 0.65]) {
					const x = p.x0 + f * (p.x1 - p.x0),
						z = p.z0 + f * (p.z1 - p.z0);
					starts.push([x, p.z0 - 9.7, x, p.z0], [x, p.z1 + 9.7, x, p.z1]);
					starts.push([p.x0 - 9.7, z, p.x0, z], [p.x1 + 9.7, z, p.x1, z]);
				}
				for (const [x, z, tx, tz] of starts) {
					const track = drive(c, x, z, tx, tz);
					const on = track.find((d) => onLawn(c.layout, d));
					expect(
						on && `on the lawn at ${on.x.toFixed(1)}, ${on.y.toFixed(2)}, ${on.z.toFixed(1)}`,
						`from ${x.toFixed(1)}, ${z.toFixed(1)}`
					).toBeUndefined();
					// It got to the lawn's edge, not stopped by something short of it.
					if (track.some((d) => Math.hypot(d.x - tx, d.z - tz) < 3.5)) met++;
				}
			}
			expect(met).toBeGreaterThan(parks.length);
		},
		120_000
	);

	it('city seed 2: stops short of the lawn the ticket drove over', () => {
		const c = city(2);
		const track = drive(c, -628.3, 29.3, -628.3, 39);
		expect(track.find((d) => onLawn(c.layout, d))?.z).toBeUndefined();
		expect(track.at(-1)!.z).toBeGreaterThan(33);
		expect(track.at(-1)!.z).toBeLessThan(39);
	}, 60_000);

	it.each([2, 4, 6])(
		'city seed %i: runs up the diagonal paths as if no lawn were fenced',
		(seed) => {
			const c = city(seed);
			const kit = c.rules.drive!;
			const fence = fenceWorld(driveFence(c.layout).filter((f) => f.kind !== 'lawn'));
			const open = { ...c, rules: { ...c.rules, drive: { ...kit, fence } } };
			const parks = streetParks(c.layout);
			let clear = 0;
			for (const p of parks) {
				const court = parkPlan(p, 'park')!.court!;
				for (const [ax, az, bx, bz] of [
					[p.x0, p.z0, court.x0, court.z0],
					[p.x1, p.z0, court.x1, court.z0],
					[p.x0, p.z1, court.x0, court.z1],
					[p.x1, p.z1, court.x1, court.z1]
				] as const) {
					const len = Math.hypot(bx - ax, bz - az);
					const ux = (bx - ax) / len,
						uz = (bz - az) / len;
					for (const side of [-1, 1]) {
						// From 4 m in, a metre off the path's middle, to the court or for 5 s.
						const x = ax + ux * 4 + uz * side,
							z = az + uz * 4 - ux * side;
						const run = (on: typeof c) => {
							const track = drive(on, x, z, x + ux, z + uz, 5);
							const end = track.findIndex((d) => (d.x - ax) * ux + (d.z - az) * uz > len);
							return end < 0 ? track : track.slice(0, end);
						};
						const free = run(open);
						// A bin or a post on this path turns the car off it, fence or none.
						if (free.some((d) => Math.abs((d.x - x) * uz - (d.z - z) * ux) > 0.01)) continue;
						clear++;
						expect(run(c), `from ${ax.toFixed(0)}, ${az.toFixed(0)}, side ${side}`).toEqual(free);
					}
				}
			}
			// Nearly every path is clear: eight runs a park.
			expect(clear).toBeGreaterThan(parks.length * 6);
		},
		120_000
	);

	it('city seed 2: slides along a lawn’s slanted edge, met from its path at any angle', () => {
		const c = city(2);
		const p = streetParks(c.layout)[0]!;
		const court = parkPlan(p, 'park')!.court!;
		const along = Math.atan2(court.x0 - p.x0, court.z0 - p.z0);
		for (const deg of [-60, -40, -20, 20, 40, 60]) {
			const x = p.x0 + Math.sin(along) * 6,
				z = p.z0 + Math.cos(along) * 6;
			const a = along + (deg * Math.PI) / 180;
			const track = drive(c, x, z, x + Math.sin(a), z + Math.cos(a), 3);
			const end = track.at(-1)!;
			expect(track.find((d) => onLawn(c.layout, d))?.x, `${deg} degrees`).toBeUndefined();
			expect(Math.hypot(end.vx, end.vz), `${deg} degrees`).toBeGreaterThan(5);
			expect(end.health, `${deg} degrees`).toBe(c.seated.drive!.health);
		}
	}, 60_000);
});
