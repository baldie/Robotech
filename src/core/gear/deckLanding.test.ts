/**
 * The Fighter sets down on the Prometheus's flight deck (#2266): gear down,
 * throttle shut, about 40 m/s, a shallow descent onto the deck in the space
 * run. As on a city street (#1513), its wheels meet the deck, no hit, and it
 * rolls to a stop. The same approach over every kind of ground the gear
 * measures takes the wheels too: both carriers' decks in space, and the
 * city's street, a roof and the highway's deck.
 */
import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { citySim } from '../city/simCity';
import { floorBelow } from '../collision/floor';
import { nearBoxes } from '../collision/near';
import { localTop, type Box } from '../collision/proxy';
import { crosses, ramRules } from '../collision/rams.checks';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { PROMETHEUS_DECK } from '../intro/launch';
import { STEP_MS } from '../loop';
import { multiply, rotateVector, type Quat } from '../math';
import type { GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { buildSpaceRules, cityRulesData, spaceRulesData } from '../net/rules';
import {
	createRun,
	stepRun,
	wheelsGround,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { shipLength } from '../sdf1';
import { blockedOver, levelAt, noseBlocked, TAKEOFF } from '../spare/takeoff';
import { LANDING } from './landing';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim } };

/** Throttle shut, hands off the stick. */
const idle: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};

/** The report's approach: 40 m/s, the nose 6 degrees down. */
const SPEED = 40;
const PITCH = -6;

/** Nose `pitchDeg` up (negative down) on heading `psi` (radians from +z toward +x). */
function pitched(psi: number, pitchDeg: number): Quat {
	const h = -(pitchDeg * Math.PI) / 180 / 2;
	return multiply(levelAt(psi), { x: Math.sin(h), y: 0, z: 0, w: Math.cos(h) });
}

/** The gear's ground in this run's sealed phase: what the wheels land on. */
const groundOf = (rules: RunRules): readonly Box[] => rules.gear!.ground.sealed;

/** The top (m) of the ground under (x, z), probed from under the hold's ceiling. */
const floorAt = (rules: RunRules, x: number, z: number) => floorBelow(groundOf(rules), x, 400, z);

/** The Fighter `height` m over the ground at (x, z), on heading `psi`, gear down, the report's approach. */
function approach(rules: RunRules, at: { x: number; z: number; psi: number }, height: number): Run {
	const run = createRun(rules, 'title');
	const craft = {
		position: { x: at.x, y: floorAt(rules, at.x, at.z) + height, z: at.z },
		orientation: pitched(at.psi, PITCH),
		speed: SPEED
	};
	return { ...run, craft, craftBefore: craft, gear: { down: true, extension: 1 } };
}

function flyFor(run: Run, rules: RunRules, seconds: number, done?: (s: RunStep) => boolean) {
	const steps: RunStep[] = [];
	for (let i = 0; i < (seconds * 1000) / STEP_MS; i++) {
		const s = stepRun(run, idle, rules);
		steps.push(s);
		run = s.run;
		if (done?.(s)) break;
	}
	return { run, steps };
}

/** The approach comes down on its wheels, onto the ground under it, with no hit. */
function expectTouchdown(rules: RunRules, at: { x: number; z: number; psi: number }, height = 5) {
	const { run, steps } = flyFor(
		approach(rules, at, height),
		rules,
		3,
		(s) => !!s.landing?.touchdown
	);
	const down = steps.find((s) => s.landing?.touchdown);
	expect(down, 'the wheels never touched down').toBeDefined();
	expect(steps.every((s) => s.hit === null && s.contact === null)).toBe(true);
	expect(run.death.hits).toBe(0);
	expect(run.wheels).toMatchObject({ taxi: true });
	const p = run.craft.position;
	expect(p.y).toBeCloseTo(floorAt(rules, p.x, p.z) + TAKEOFF.rideHeight, 3);
}

describe('touchdown on the Prometheus deck (#2266)', () => {
	const rules = buildSpaceRules(spaceRulesData('?intro=0'), code);
	// Well aft on the deck, clear of the island, heading for the bow (+x).
	const aft = { x: PROMETHEUS_DECK.islandX + 140, z: PROMETHEUS_DECK.z, psi: Math.PI / 2 };

	it('gear down, throttle shut, about 40 m/s: the wheels take the deck, no hit', () => {
		const { run, steps } = flyFor(approach(rules, aft, 12), rules, 6);
		expect(
			steps.find((s) => s.landing?.touchdown),
			'the wheels never touched the deck'
		).toBeDefined();
		expect(steps.every((s) => s.hit === null)).toBe(true);
		expect(run.death.hits).toBe(0);
		expect(run.wheels).toMatchObject({ taxi: true });
		const p = run.craft.position;
		expect(p.y).toBeCloseTo(floorAt(rules, p.x, p.z) + TAKEOFF.rideHeight, 3);
	});

	it('then rolls to a stop on the deck, throttle shut', () => {
		const { run } = flyFor(approach(rules, aft, 12), rules, 12);
		expect(run.wheels).toMatchObject({ taxi: true });
		expect(run.craft.speed).toBe(0);
		const p = run.craft.position;
		expect(p.x).toBeLessThan(PROMETHEUS_DECK.bowX);
		expect(p.y).toBeCloseTo(floorAt(rules, p.x, p.z) + TAKEOFF.rideHeight, 3);
	});

	it('throttle up off the deck: it rolls, lifts off past the bow and flies on', () => {
		const { run } = flyFor(approach(rules, aft, 12), rules, 12);
		let next = run;
		const go: RunInput = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: false })
		};
		for (let i = 0; i < (20 * 1000) / STEP_MS && next.wheels; i++)
			next = stepRun(next, go, rules).run;
		expect(next.wheels ?? null).toBeNull();
		expect(next.death.hits).toBe(0);
	});
});

describe('touchdown on every deck in space (#2266)', () => {
	const rules = buildSpaceRules(spaceRulesData('?intro=0'), code);

	it('the Prometheus deck, ahead of the island', () => {
		expectTouchdown(rules, {
			x: PROMETHEUS_DECK.islandX + 140,
			z: PROMETHEUS_DECK.z,
			psi: Math.PI / 2
		});
	});

	it("the Daedalus's deck (the other arm, carrier 1009)", () => {
		// Its deck (collision/sdf1b) runs x -431..-51 at z -356..-225; its island stands aft of x -290.
		expectTouchdown(rules, { x: shipLength(-200), z: shipLength(-290), psi: Math.PI / 2 });
	});
});

describe("on the Daedalus's sloped bow (#2931)", () => {
	const rules = buildSpaceRules(spaceRulesData('?intro=0'), code);
	const go: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: false })
	};

	// Down the slope is off the bow within a length or two.
	for (const [name, psi] of [
		['up the slope', -Math.PI / 2],
		['along it to +z', 0],
		['along it to -z', Math.PI]
	] as const)
		it(`lands ${name}, and rolls away under throttle`, () => {
			// Over the bow's plate, then drawn back 15 m along its way in: that may start past the edge.
			const over = approach(rules, { x: -368, z: -1507, psi }, 7);
			const { x, y, z } = over.craft.position;
			const craft = {
				...over.craft,
				position: { x: x - Math.sin(psi) * 15, y, z: z - Math.cos(psi) * 15 }
			};
			const start = { ...over, craft, craftBefore: craft };
			const { run, steps } = flyFor(start, rules, 3, (s) => !!s.landing?.touchdown);
			expect(steps.some((s) => s.landing?.touchdown)).toBe(true);
			const at = run.craft.position;
			// The plate it stands on does slope.
			expect(
				Math.abs(floorAt(rules, at.x - 5, at.z) - floorAt(rules, at.x + 5, at.z))
			).toBeGreaterThan(0.5);
			let next = run;
			for (let i = 0; i < 1000 / STEP_MS && next.wheels; i++) next = stepRun(next, go, rules).run;
			const p = next.craft.position;
			expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeGreaterThan(10);
			expect(next.death.hits).toBe(0);
		});
});

describe("stopped at one of the SDF-1's walls, the stick held over (#2943)", () => {
	const rules = ramRules();
	const near = nearBoxes(groundOf(rules));
	/** Flown in at 60 m/s through open space, hands off, the nose `down` degrees under level. */
	const landings = [
		{
			name: 'rolling, turning left',
			from: { x: -1929.618, y: -602.725, z: -1948.855 },
			psi: 0.84638,
			down: 16.3434,
			throttle: 1,
			yaw: -1
		},
		{
			name: 'rolling, turning right',
			from: { x: -2086.414, y: -473.811, z: -1417.82 },
			psi: 0.87234,
			down: 12.4826,
			throttle: 1,
			yaw: 1
		},
		{
			name: 'taxiing, turning left',
			from: { x: -2134.65, y: -972.606, z: -885.102 },
			psi: 1.41512,
			down: 11.9017,
			throttle: 0.3,
			yaw: -1
		},
		{
			name: 'taxiing, turning right',
			from: { x: -2020.912, y: -110.971, z: 653.699 },
			psi: 2.98113,
			down: 10.9614,
			throttle: 0.3,
			yaw: 1
		}
	];

	for (const { name, from, psi, down, throttle, yaw } of landings)
		it(`${name}: never rolls through it, and gets away`, () => {
			const craft = { position: from, orientation: pitched(psi, -down), speed: 60 };
			let run: Run = {
				...createRun(rules, 'title'),
				craft,
				craftBefore: craft,
				gear: { down: true, extension: 1 }
			};
			const step = (intent: { throttle: number; yaw: number }) => {
				const input = { pitch: 0, roll: 0, boost: false, ...intent };
				run = stepRun(run, { launch: () => false, intent: () => input }, rules).run;
			};
			for (let i = 0; i < 240 && !run.wheels; i++) step({ throttle: 0, yaw: 0 });
			expect(run.wheels, 'it never landed').toMatchObject({ taxi: true });
			for (let i = 0; i < 300 && run.craft.speed > 0; i++) step({ throttle, yaw: 0 });
			expect(run.craft.speed, 'no wall stopped it').toBe(0);

			const at = run.craft.position;
			let through: string | null = null;
			let away = 0;
			// At a stand the taxi's nosewheel takes a minute and a half to turn it right round.
			for (let i = 0; i < 6000 && run.wheels && away < 10 && !through; i++) {
				const before = run.craft.position;
				step({ throttle, yaw });
				const p = run.craft.position;
				if (crosses(near(before, p, 1), before, p)) through = `through a plate on step ${i}`;
				away = Math.hypot(p.x - at.x, p.z - at.z);
			}
			expect(through).toBeNull();
			expect(!run.wheels || away >= 10, `only ${away} m away`).toBe(true);
		});
});

describe('the wheels read only the hull near them (#2931)', () => {
	const rules = buildSpaceRules(spaceRulesData('?intro=0'), code);
	const all = groundOf(rules);

	it('a few of its thousands of plates, and roll as over all of them', () => {
		const rnd = seeded(2931);
		const run = createRun(rules, 'title');
		let walls = 0;
		for (let i = 0; i < 200; i++) {
			// On top of some plate, at a take-off's pace on any heading.
			const { center: c, half: h } = all[Math.floor(rnd() * all.length)]!;
			const street = floorBelow(all, c.x, c.y + h.y + 1, c.z);
			const psi = rnd() * 2 * Math.PI;
			const craft = {
				position: { x: c.x, y: street + TAKEOFF.rideHeight, z: c.z },
				orientation: levelAt(psi),
				speed: rnd() * TAKEOFF.rotate
			};
			const near = wheelsGround(run.mission, rules, rules.guardian!, craft);
			expect(near.length).toBeLessThan(all.length / 10);
			const roll = (craft.speed * STEP_MS) / 1000;
			const x = c.x + Math.sin(psi) * roll,
				z = c.z + Math.cos(psi) * roll;
			const nose = { x: x + Math.sin(psi) * 7, z: z + Math.cos(psi) * 7 };
			const wall = (boxes: readonly Box[]) =>
				noseBlocked(craft, blockedOver(boxes, street))(nose.x, nose.z);
			expect(wall(near)).toBe(wall(all));
			if (wall(all)) walls++;
			// Within a step down, where the taxi rides the ground (gear/landing `onGround`).
			const floor = (boxes: readonly Box[]) => {
				const y = floorBelow(boxes, x, street + TAKEOFF.kerb, z);
				return y >= street - LANDING.stepDown ? y : null;
			};
			expect(floor(near)).toBe(floor(all));
		}
		expect(walls).toBeGreaterThan(20);
	});
});

describe('touchdown on the city ground the gear measures (#1513, #2266)', () => {
	const SEED = 5;
	const search = `?cityseed=${SEED}&intro=0`;
	const data = cityRulesData(search, { seed: SEED, lowPower: false, arrival: false });
	const sim = citySim(search, SEED, { lowPower: false, graze: data.graze });
	const rules = buildCityRules(data, code, { sim });
	const { layout } = sim;

	it('a street, open to the hold overhead', () => {
		// Nothing over the approach: the highway rides above one of the streets.
		const open = (x: number, z: number) => floorBelow(groundOf(rules), x, 400, z) === 0;
		const spots = layout.streets.flatMap((s) => {
			const off = s.median / 2 + s.width / 4;
			const at = (u: number) =>
				s.axis === 'x'
					? { x: u, z: s.at + off, psi: Math.PI / 2 }
					: { x: s.at + off, z: u, psi: 0 };
			const mid = (s.from + s.to) / 2;
			const clear = [-10, 0, 20, 40, 60].every((d) => {
				const p = at(mid + d);
				return open(p.x, p.z);
			});
			return clear ? [at(mid - 10)] : [];
		});
		expect(spots.length, 'no open street in this city').toBeGreaterThan(0);
		// One mid-city, away from the hold's walls.
		expectTouchdown(rules, spots[Math.floor(spots.length / 2)]!);
	});

	it('a flat roof', () => {
		const roofs = layout.buildings
			.map((b) => b.parts[b.parts.length - 1])
			.filter((p) => p && p.shape === 'box' && p.x1 - p.x0 > 30 && p.z1 - p.z0 > 30);
		const top = roofs[0];
		expect(top, 'no flat roof in this city').toBeDefined();
		const x = (top!.x0 + top!.x1) / 2,
			z = (top!.z0 + top!.z1) / 2;
		expect(floorAt(rules, x, z)).toBeGreaterThan(5);
		expectTouchdown(rules, { x, z, psi: 0 });
	});

	it('slanted roofs, and it rolls away up, down and across them (#2960)', () => {
		const roofs = groundOf(rules).filter((b) => {
			const { x, z } = b.center;
			// Room to land on, and nothing standing over its middle.
			const top = b.center.y + (b.slope ? localTop(b, 0, 0) : 0);
			return (
				b.slope && b.half.x > 14 && b.half.z > 14 && Math.abs(floorAt(rules, x, z) - top) < 0.01
			);
		});
		expect(roofs.length).toBeGreaterThan(5);
		const go: RunInput = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: false })
		};
		// The steepest and the shallowest, and one between.
		const grade = (b: Box) => b.slope!.drop / b.half[b.slope!.axis];
		roofs.sort((a, b) => grade(a) - grade(b));
		for (const b of [roofs[0]!, roofs[roofs.length >> 1]!, roofs[roofs.length - 1]!])
			for (const psi of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
				const { x, z } = b.center;
				const craft = {
					position: { x, y: floorAt(rules, x, z) + TAKEOFF.rideHeight, z },
					orientation: levelAt(psi),
					speed: SPEED / 2
				};
				let run: Run = {
					...createRun(rules, 'title'),
					craft,
					craftBefore: craft,
					gear: { down: true, extension: 1 },
					wheels: { rolling: true, throttle: 0, taxi: true }
				};
				for (let i = 0; i < 500 / STEP_MS && run.wheels; i++) run = stepRun(run, go, rules).run;
				const p = run.craft.position;
				const where = `roof ${x.toFixed(1)}, ${z.toFixed(1)}, heading ${psi.toFixed(2)}`;
				expect(Math.hypot(p.x - x, p.z - z), where).toBeGreaterThan(8);
				expect(run.death.hits, where).toBe(0);
			}
	});

	it("the highway's deck", () => {
		const hw = layout.highway;
		expect(hw, 'no highway in this city').not.toBeNull();
		const span = hw!.spans.reduce((a, b) => (b.length > a.length ? b : a));
		expect(floorAt(rules, span.x, span.z)).toBeCloseTo(hw!.y, 0);
		expectTouchdown(rules, { x: span.x, z: span.z, psi: span.yaw });
	});
});

describe('`?at=deck`, the capture pose over the Prometheus deck (#2266)', () => {
	it('starts gear down and, throttle shut, sets down on the deck with no hit', () => {
		const rules = buildSpaceRules(spaceRulesData('?intro=0&at=deck'), code);
		const start = createRun(rules, 'title');
		const f = rotateVector(start.craft.orientation, { x: 0, y: 0, z: 1 });
		expect(f.x).toBeGreaterThan(0.99);
		expect(f.y).toBeLessThan(0);
		const { run, steps } = flyFor(start, rules, 6);
		expect(steps.some((s) => s.landing?.touchdown)).toBe(true);
		expect(run.death.hits).toBe(0);
		expect(run.wheels).toMatchObject({ taxi: true });
	});
});
