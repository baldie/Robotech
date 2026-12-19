// Issue #2114: grounded Regult must be able to walk onto the paved esplanade
// beside the space window from multiple approaches and walk back off, with
// Learned Regult AI both off and on, while respecting the window glass and
// hold boundaries.
import { describe, expect, it } from 'vitest';
import { CITY, WINDOW_DEPTH, cityLayout } from '../city/layout';
import { cityProxies } from '../city/biome';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { ALERT } from './alert';
import { cityRoam } from './cityRoam';
import { DEFAULT_CITY } from '../ai/behaviour';
import policy from './regultPolicy.json';
import {
	roamWorld,
	startRoam,
	stepRoam,
	type Lead,
	type Quarry,
	type RoamRules
} from './roam';

const SEED = 7;
const REGULT_STAND = 13;
const ESPLANADE_EDGE = CITY.x1 - CITY.esplanade;
const GLASS_FACE = CITY.x1 - WINDOW_DEPTH;

function makeRegult(rules: RoamRules, x: number, z: number): Lead {
	const position = { x, y: REGULT_STAND, z };
	return startRoam(
		{
			travelled: 0,
			position,
			before: position,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: true,
			role: 'tactical',
			health: createHealth('tactical'),
			walker: { stand: REGULT_STAND, grounded: true, stride: 0, hopMs: 5000, earthbound: true }
		},
		rules
	);
}

function runSteps(
	start: Lead,
	rules: RoamRules,
	quarry: Quarry,
	steps: number
): { lead: Lead; maxX: number; maxStepDist: number } {
	let lead = start;
	let maxX = lead.position.x;
	let maxStepDist = 0;
	for (let k = 0; k < steps; k++) {
		const prev = lead.position;
		const res = stepRoam(lead, rules, quarry, STEP_MS);
		lead = res.lead;
		const dist = Math.hypot(lead.position.x - prev.x, lead.position.z - prev.z);
		if (dist > maxStepDist) maxStepDist = dist;
		if (lead.position.x > maxX) maxX = lead.position.x;
		// Preserve glass and map z-boundaries on every step.
		expect(lead.position.x).toBeLessThan(GLASS_FACE - 4);
		expect(lead.position.z).toBeGreaterThan(CITY.z0);
		expect(lead.position.z).toBeLessThan(CITY.z1);
	}
	return { lead, maxX, maxStepDist };
}

describe('Macross City esplanade navigation (#2114)', () => {
	const layout = cityLayout(SEED);
	const world = roamWorld(layout, cityProxies(layout), false);
	const boulevard = layout.streets.find((s) => s.axis === 'x' && s.median > 0)!.at;
	const eastCityStreet = layout.streets
		.filter((s) => s.axis === 'z')
		.map((s) => s.at)
		.sort((a, b) => a - b)
		.at(-1)!;
	const zLines = layout.streets
		.filter((s) => s.axis === 'x')
		.map((s) => s.at)
		.sort((a, b) => a - b);

	const baseRules = cityRoam(world, DEFAULT_CITY, '?roam=hunt')!;
	const labRules: RoamRules = {
		...baseRules,
		alert: ALERT,
		lab: { policy, alarms: () => [] }
	};

	for (const [label, rules] of [
		['Learned Regult AI off', baseRules],
		['Learned Regult AI on', labRules]
	] as const) {
		it(`follows a player onto the paved esplanade and walks back off (${label})`, () => {
			// Start on the easternmost city street along the boulevard.
			const start = makeRegult(rules, eastCityStreet, boulevard);
			// Player stands on the paved esplanade beside the space window, in plain view.
			const onEsplanade: Quarry = {
				position: { x: CITY.x1 - 24, y: 0, z: boulevard },
				afoot: true,
				forward: null
			};

			// Step 15 seconds (900 ticks): Regult should walk onto the esplanade paving.
			const forward = runSteps(start, rules, onEsplanade, 900);
			expect(forward.maxX).toBeGreaterThan(ESPLANADE_EDGE + 20);
			expect(forward.lead.position.x).toBeGreaterThan(ESPLANADE_EDGE);
			// No teleporting: per-tick horizontal displacement stays within walking speed.
			expect(forward.maxStepDist).toBeLessThan(1.5);

			// Now draw the Regult back off the esplanade into the city.
			const backInCity: Quarry = {
				position: { x: eastCityStreet - 180, y: 0, z: boulevard },
				afoot: true,
				forward: null
			};
			const retreat = runSteps(forward.lead, rules, backInCity, 1200);
			expect(retreat.lead.position.x).toBeLessThan(ESPLANADE_EDGE);
		});
	}

	it('reaches the esplanade from multiple street approaches (north, boulevard, south)', () => {
		const approaches = [zLines[1]!, boulevard, zLines.at(-2)!];
		for (const z of approaches) {
			const start = makeRegult(baseRules, eastCityStreet, z);
			const quarry: Quarry = {
				position: { x: CITY.x1 - 24, y: 0, z },
				afoot: true,
				forward: null
			};
			const res = runSteps(start, baseRules, quarry, 900);
			expect(res.maxX).toBeGreaterThan(ESPLANADE_EDGE + 20);
			expect(res.maxStepDist).toBeLessThan(1.5);
		}
	});
});
