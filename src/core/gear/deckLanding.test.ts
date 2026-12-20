/**
 * The Fighter sets down on the Prometheus's flight deck (#2266): gear down,
 * throttle shut, about 40 m/s, a shallow descent onto the deck in the space
 * run. As on a city street (#1513), its wheels meet the deck, no hit, and it
 * rolls to a stop.
 */
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { PROMETHEUS_DECK } from '../intro/launch';
import { STEP_MS } from '../loop';
import { multiply, type Quat } from '../math';
import type { GuardianCode } from '../net';
import { buildSpaceRules, spaceRulesData } from '../net/rules';
import { createRun, stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { levelAt, TAKEOFF } from '../spare/takeoff';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim } };

/** Throttle shut, hands off the stick. */
const idle: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};

/** Nose `pitchDeg` up (negative down) on heading `psi` (radians from +z toward +x). */
function pitched(psi: number, pitchDeg: number): Quat {
	const h = -(pitchDeg * Math.PI) / 180 / 2;
	return multiply(levelAt(psi), { x: Math.sin(h), y: 0, z: 0, w: Math.cos(h) });
}

/** The Fighter over the deck, `height` m up, heading for the bow, gear down. */
function approach(rules: RunRules, x: number, height: number, speed: number, pitchDeg: number) {
	const run = createRun(rules, 'title');
	const craft = {
		position: { x, y: PROMETHEUS_DECK.top + height, z: PROMETHEUS_DECK.z },
		orientation: pitched(Math.PI / 2, pitchDeg),
		speed
	};
	return { ...run, craft, craftBefore: craft, gear: { down: true, extension: 1 } } as Run;
}

function flyFor(run: Run, rules: RunRules, seconds: number) {
	const steps: RunStep[] = [];
	for (let i = 0; i < (seconds * 1000) / STEP_MS; i++) {
		const s = stepRun(run, idle, rules);
		steps.push(s);
		run = s.run;
	}
	return { run, steps };
}

describe('touchdown on the Prometheus deck (#2266)', () => {
	const rules = buildSpaceRules(spaceRulesData('?intro=0'), code);
	// Well aft on the deck, clear of the bow: room to come down and roll out.
	const start = PROMETHEUS_DECK.islandX + 140;

	it('gear down, throttle shut, about 40 m/s: the wheels take the deck, no hit', () => {
		const { run, steps } = flyFor(approach(rules, start, 12, 40, -6), rules, 6);
		const down = steps.find((s) => s.landing?.touchdown);
		expect(down, 'the wheels never touched the deck').toBeDefined();
		expect(steps.every((s) => s.hit === null)).toBe(true);
		expect(run.death.hits).toBe(0);
		expect(run.wheels).toMatchObject({ taxi: true });
		expect(run.craft.position.y).toBeCloseTo(PROMETHEUS_DECK.top + TAKEOFF.rideHeight, 3);
	});

	it('then rolls to a stop on the deck, throttle shut', () => {
		const { run } = flyFor(approach(rules, start, 12, 40, -6), rules, 12);
		expect(run.wheels).toMatchObject({ taxi: true });
		expect(run.craft.speed).toBe(0);
		expect(run.craft.position.x).toBeLessThan(PROMETHEUS_DECK.bowX);
		expect(run.craft.position.y).toBeCloseTo(PROMETHEUS_DECK.top + TAKEOFF.rideHeight, 3);
	});
});
