// The Alpha Fighter flown by a test's hands (#4473): a run with it ready in its hangar,
// a pilot that can steer it somewhere, and the whole trip out and home again that
// net/alphaFlight.test.ts takes in one town and alphaFlight.sweep.test.ts in ten.
import type { InputIntent } from '../input/intent';
import { STEP_MS } from '../loop';
import { clamp, rotateVector, sub, type Vec3 } from '../math';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import {
	besideBike,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { ALPHA_FLIGHT } from './alphaFlight';
import { ALPHA_HANGAR, type AlphaHangar, type AlphaJet } from './alphaHangar';
import { spotFrom } from './garage';
import { dataOf, townOf } from './scout.checks';

export const ON = '&alphahives=on';
export const rulesOf = (seed: number, more = ON): RunRules =>
	buildCityRules(dataOf(seed, more), code, { sim: townOf(seed, more).sim });
const READY = { uncoveredAt: -60_000, stageAt: -60_000, stage: 3, paid: 0 } as const;

/** Nobody about, the jet as `hangar` has it, and the pilot by its side in there, facing it. */
export function besideJet(rules: RunRules, hangar: AlphaHangar = READY): Run {
	const h = rules.alphaHangar!.at;
	const run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
	const { x, z } = spotFrom(h, 3.2, ALPHA_HANGAR.alpha + 1.5);
	return placePilot(
		{ ...run, scouts: [], alphaHangar: hangar },
		rules,
		{ x, y: 0, z },
		h.yaw - Math.PI / 2
	);
}

export const LEVEL: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
type Stick = Partial<InputIntent>;
/** What the pilot does next, by how things are. */
export type Plan = (run: Run, t: number) => Partial<RunInput> & { readonly stick?: Stick };
export const press =
	(at = 0): Plan =>
	(_, t) => ({ exit: () => t === at });

/** `run` flown by `plan` for `ms`, or until `till`. */
export function fly(
	run: Run,
	rules: RunRules,
	ms: number,
	plan: Plan = () => ({}),
	till: (run: Run) => boolean = () => false
): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ms / STEP_MS; t++) {
		const now = steps.at(-1)?.run ?? run;
		if (till(now)) break;
		const { stick, ...over } = plan(now, t);
		steps.push(stepRun(now, hands({ intent: () => ({ ...LEVEL, ...stick }), ...over }), rules));
	}
	return steps;
}
export const end = (run: Run, steps: readonly RunStep[]): Run => steps.at(-1)?.run ?? run;
export const jetOf = (run: Run): AlphaJet | undefined => run.alphaHangar?.jet;
export const phaseOf = (run: Run) => run.alphaFlight?.phase;

/** The stick that brings its nose round to `to`. */
export function toward({ craft }: Run, to: Vec3): Stick {
	const q = craft.orientation;
	const off = sub(to, craft.position);
	const d = rotateVector({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, off);
	const far = Math.hypot(d.x, d.y, d.z) || 1;
	const round = Math.atan2(d.x, d.z);
	// Its wings kept level.
	const wing = rotateVector(q, { x: 1, y: 0, z: 0 }).y;
	return {
		yaw: clamp(round * 2, -1, 1),
		pitch: clamp((d.y / far) * 3, -1, 1),
		roll: clamp(wing * 3, -1, 1)
	};
}

/** In it, out of its hangar and standing before the doorway. */
export function rolledOut(rules: RunRules, from = besideJet(rules)): Run {
	const on = end(from, fly(from, rules, 200, press()));
	return end(
		on,
		fly(on, rules, 15_000, undefined, (r) => phaseOf(r) === 'wheels')
	);
}
/** ...and flying, its thruster's work done. */
export function flying(rules: RunRules, from = rolledOut(rules)): Run {
	return end(
		from,
		fly(
			from,
			rules,
			40_000,
			() => ({ stick: { throttle: 0.6 } }),
			(r) => phaseOf(r) === 'fly'
		)
	);
}
/** `run` in the air at `at`, going `yaw` at `speed`. */
export function inAir(run: Run, at: Vec3, yaw = 0, speed = 90): Run {
	const orientation = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
	const craft = { position: at, orientation, speed };
	return { ...run, craft, craftBefore: craft, alphaFlight: { phase: 'fly' } };
}

/** Round the town, well over its roofs. */
const round: Plan = (run) => {
	const { x, z } = run.craft.position;
	const a = Math.atan2(x, z) + 0.6;
	return {
		stick: { ...toward(run, { x: Math.sin(a) * 330, y: 170, z: Math.cos(a) * 330 }), throttle: 0.5 }
	};
};

/** The place before the doorway, and the way home from wherever `run` is: round to it, slow, and the Use held once it is offered. */
export function homeward(rules: RunRules): Plan {
	const h = rules.alphaHangar!.at;
	const spot = spotFrom(h, 0, ALPHA_HANGAR.deep / 2 + ALPHA_FLIGHT.stands);
	return (run) => {
		const offered = useOffer(run, rules) === 'landAlpha';
		const held = offered || phaseOf(run) === 'land';
		return {
			stick: held ? {} : toward(run, { x: spot.x, y: 75, z: spot.z }),
			exitHeld: () => held
		};
	};
}

/** In one run (#4473): in, out, up, round, home, a full tank, out of it and back on the Cyclone. What went wrong, if anything. */
export function checkTrip(seed: number): string[] {
	const rules = rulesOf(seed);
	const bad = (what: string) => [`seed ${seed}: ${what}`];
	const start = besideJet(rules);
	if (useOffer(start, rules) !== 'in') return bad(`offers ${useOffer(start, rules)} beside it`);
	const before = rolledOut(rules, start);
	if (phaseOf(before) !== 'wheels') return bad(`never rolled out: ${phaseOf(before)}`);
	const up = fly(
		before,
		rules,
		40_000,
		() => ({ stick: { throttle: 0.6 } }),
		(r) => phaseOf(r) === 'fly'
	);
	const air = end(before, up);
	if (phaseOf(air) !== 'fly') return bad(`never flew: ${phaseOf(air)}`);
	if (jetOf(air)!.harm > 0) return bad('hit something on its way up');
	const away = end(air, fly(air, rules, 12_000, round));
	if (phaseOf(away) !== 'fly') return bad(`fell out of the sky: ${phaseOf(away)}`);
	const back = fly(
		away,
		rules,
		120_000,
		homeward(rules),
		(r) => !!jetOf(r)?.home || !r.alphaFlight
	);
	const home = end(away, back);
	if (!jetOf(home)?.home)
		return bad(`never got home: ${phaseOf(home)}, ${JSON.stringify(home.craft.position)}`);
	if (jetOf(home)!.harm > 0) return bad('hit something on its way home');
	const full = end(home, fly(home, rules, ALPHA_FLIGHT.fills * 1000 + 500));
	if (jetOf(full)!.fuel < ALPHA_FLIGHT.tank - 1e-6) return bad(`its tank has ${jetOf(full)!.fuel}`);
	if (useOffer(full, rules) !== 'out') return bad(`offers ${useOffer(full, rules)} in its stall`);
	const out = end(full, fly(full, rules, 300, press()));
	if (!out.foot || out.alphaFlight || !out.noMachine) return bad('the pilot is still in it');
	// The Cyclone is where it was left; the walk to it is another ticket's.
	const bike = out.cars?.find(
		(c) => rules.drive!.tuning.classes[rules.drive!.cars[c.id]!.cls].bike
	);
	const was = start.cars?.find((c) => c.id === bike?.id);
	if (!bike || !was || bike.x !== was.x || bike.z !== was.z) return bad('the Cyclone moved');
	const spots = [0, 1, 2, 3].map((k) => (k * Math.PI) / 2);
	const on = spots.some((a) => {
		const by = placePilot(
			out,
			rules,
			{ x: bike.x + Math.sin(a) * 1.2, y: bike.y, z: bike.z + Math.cos(a) * 1.2 },
			a + Math.PI
		);
		return besideBike(by, rules) && !!end(by, fly(by, rules, 500, press())).drive;
	});
	return on ? [] : bad('the pilot could not get back on the Cyclone');
}
