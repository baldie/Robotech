// Issue #2114: grounded Regult must be able to walk onto the paved esplanade
// beside the space window from multiple approaches and walk back off, with
// Learned Regult AI both off and on, while respecting the window glass and
// hold boundaries.
import { describe, expect, it } from 'vitest';
import { CITY, WINDOW_DEPTH, cityLayout } from '../city/layout';
import { cityProxies } from '../city/biome';
import { createHealth } from '../combat/damage';
import { STEP_MS } from '../loop';
import { ALERT, createAlert } from './alert';
import type { Lead } from './lead';
import policy from './regultPolicy.json';
import { roamRules, roamWorld, startRoam, stepRoam, type Quarry, type RoamRules } from './roam';

const SEED = 7;
const REGULT_STAND = 13;
const ESPLANADE_EDGE = CITY.x1 - CITY.esplanade;
const GLASS_FACE = CITY.x1 - WINDOW_DEPTH;

function makeRegult(
	rules: RoamRules,
	x: number,
	z: number,
	spottedAt?: { x: number; y: number; z: number }
): Lead {
	const position = { x, y: REGULT_STAND, z };
	const lead = startRoam(
		{
			travelled: 0,
			position,
			before: position,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: true,
			role: 'tactical',
			health: createHealth('grunt'),
			walker: { stand: REGULT_STAND, grounded: true, stride: 0, hopMs: 5000, earthbound: true }
		},
		rules
	);
	if (!spottedAt || !lead.roam) return lead;
	return {
		...lead,
		roam: {
			...lead.roam,
			alert: { ...createAlert(), state: 'spotted', sees: true, at: spottedAt, lookMs: 500 }
		}
	};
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

	const baseRules = roamRules(world, undefined, 1, ALERT);
	const labRules: RoamRules = {
		...baseRules,
		lab: { policy, alarms: () => [] }
	};

	for (const [label, rules] of [
		['Learned Regult AI off', baseRules],
		['Learned Regult AI on', labRules]
	] as const) {
		it(`follows a player onto the paved esplanade and walks back off (${label})`, () => {
			// Player stands on the paved esplanade beside the space window, in plain view
			// and beyond standoff distance so the pod must close in across the paving.
			const onEsplanade: Quarry = {
				position: { x: CITY.x1 - 24, y: 0, z: boulevard + 240 },
				afoot: true,
				forward: null
			};
			// Start on the easternmost city street along the boulevard, having spotted the player.
			const start = makeRegult(rules, eastCityStreet, boulevard, onEsplanade.position);

			// Step 15 seconds (900 ticks): Regult should walk onto the esplanade paving.
			const forward = runSteps(start, rules, onEsplanade, 900);
			expect(forward.maxX).toBeGreaterThan(ESPLANADE_EDGE);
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
		const approaches = [
			{ startZ: zLines[1]!, targetZ: zLines[1]! + 240 },
			{ startZ: boulevard, targetZ: boulevard + 240 },
			{ startZ: zLines.at(-2)!, targetZ: zLines.at(-2)! - 240 }
		];
		for (const { startZ, targetZ } of approaches) {
			const quarry: Quarry = {
				position: { x: CITY.x1 - 24, y: 0, z: targetZ },
				afoot: true,
				forward: null
			};
			const start = makeRegult(baseRules, eastCityStreet, startZ, quarry.position);
			const res = runSteps(start, baseRules, quarry, 900);
			expect(res.maxX).toBeGreaterThan(ESPLANADE_EDGE + 20);
			expect(res.maxStepDist).toBeLessThan(1.5);
		}
	});
});
