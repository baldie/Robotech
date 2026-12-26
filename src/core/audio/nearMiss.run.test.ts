/** Near misses (#3130) from a real pod's own fire, through `stepRun` in a real street. */
import { expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { macrossCity } from '../city/levels';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { createHealth } from '../combat/damage';
import { DEATH } from '../death/death';
import { defaultTuning } from '../flight/model';
import { PODS } from '../foes/pods';
import { ALERT, createAlert } from '../guide/alert';
import { roamRules, roamWorld, startRoam } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import { STEP_MS } from '../loop';
import { length } from '../math';
import { defaultMissionTuning, lookRotation } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { WAVES } from '../waves/waves';
import { cityWorld } from '../world/city';
import { NEAR_MISS, NEAR_MISS_IDLE, stepNearMiss, type NearMiss } from './nearMiss';

const layout = macrossCity(7);
const world = roamWorld(layout, cityWorld(layout));
const breach = ceilingBreach(layout);
const roam = { ...roamRules(world, undefined, 1, ALERT), pods: PODS };
const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};
/** The Veritech hung over one long street, the pod on its legs 60 m down it. */
const PLAYER = { x: world.xs[8]!, y: 8, z: world.zs[4]! + 60 };
const rules: RunRules = {
	fly: (state) => ({ ...state, position: PLAYER, velocity: { x: 0, y: 0, z: 0 } }),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	arrival: breach,
	lead: leadRoute(breach, boulevardZ(layout, breach)),
	roam,
	waves: WAVES,
	pods: PODS,
	occluders: world.occluders
};

function start(): Run {
	const position = { x: PLAYER.x, y: 13, z: PLAYER.z - 60 };
	const made = startRoam(
		{
			id: 1,
			travelled: 0,
			position,
			before: position,
			orientation: lookRotation({ x: 0, y: 0, z: 1 }),
			moving: false,
			health: createHealth('grunt'),
			role: 'tactical',
			walker: { stand: 13, grounded: true, stride: 0, hopMs: 0 }
		},
		roam,
		1
	);
	const alert = { ...createAlert(), state: 'spotted' as const, at: PLAYER, sees: true };
	const lead = {
		...made,
		roam: {
			...made.roam!,
			joined: true,
			alert,
			brain: { ...made.roam!.brain, action: 'hunt' as const }
		}
	};
	const base = createRun(rules, 'chase', 150);
	return { ...base, craft: { ...base.craft, position: PLAYER }, lead };
}

it("a pod's own misses crack, each clear of the machine and in earshot", () => {
	let run = start();
	let state = NEAR_MISS_IDLE;
	let fired = 0;
	const heard: NearMiss[] = [];
	for (let tick = 0; tick < 60 * 20; tick++) {
		const step = stepRun(run, still, rules);
		run = step.run;
		const shots = step.intruderFire?.shots ?? [];
		fired += shots.length;
		const who = { body: 'machine', at: run.craft.position } as const;
		const next = stepNearMiss(state, shots, who, DEATH, STEP_MS);
		state = next.state;
		if (next.miss) heard.push(next.miss);
	}
	expect(fired).toBeGreaterThan(0);
	expect(heard.length).toBeGreaterThan(0);
	expect(heard.length).toBeLessThan(fired);
	for (const { offset } of heard) {
		expect(length(offset)).toBeGreaterThan(DEATH.craftRadius);
		expect(length(offset)).toBeLessThan(NEAR_MISS.craftReach);
	}
});
