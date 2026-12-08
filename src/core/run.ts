/**
 * One pass, from the title to the replay prompt: the rules above the intro
 * (core/intro/launch, beats 1-3) and the mission (core/mission/sequencer,
 * beats 4-7) that decide, step by step, which of them runs and whether the
 * craft flies and collides.
 *
 *   intro: title -> deck -> launch -> (flight)   on rails, no flight model
 *   mission: free-flight -> contact -> chase -> entry -> ended
 *
 * With `?guardian=on` in the city (#218) a press transforms the craft into
 * Guardian and back (guardian/guardian): from the press until it is a fighter
 * at rest again, that steps the craft instead of the flight model.
 *
 * With `?autopilot=on` (#200) the entry phase can take control back: in the
 * cone in front of the open breach the craft flies itself in
 * (mission/autopilot), and once it is through the doors close behind it
 * (mission/doors) before the cut to black.
 *
 * Engine-free and stepped on fixed simulation steps. main.ts steps it and
 * draws it; a rule that depends on the phase lives here, not in the render loop.
 */
import type { Contact, Graze, GrazeTuning } from './collision/graze';
import type { Box } from './collision/proxy';
import { createGear, heightAbove, stepGear, type GearState, type GearTuning } from './gear/gear';
import { BOOST_THRUST, thrustTarget } from './exhaust/plume';
import type { stepGuardian } from './guardian/guardian';
import {
	createMode,
	grounded,
	toggleForm,
	type GuardianTuning,
	type ModeState
} from './guardian/mode';
import type { FlightModel, FlightState, FlightTuning } from './flight/model';
import type { InputIntent } from './input/intent';
import { createIntro, stepIntro, type IntroState, type IntroTuning } from './intro/launch';
import { STEP_MS } from './loop';
import {
	coast,
	engageAutopilot,
	inBreachCone,
	stepAutopilot,
	type Autopilot,
	type AutopilotTuning
} from './mission/autopilot';
import { SDF1_BREACH } from './mission/breach';
import { doorsSealed } from './mission/doors';
import {
	createMission,
	endingVisual,
	stepMission,
	type MissionStart,
	type MissionState,
	type MissionTuning
} from './mission/sequencer';
import { SPAWN_POSITION, type SpawnPose } from './sdf1';

export interface RunRules {
	readonly fly: FlightModel;
	/**
	 * Hull collision with the breach sealed, and with it open. The notch is solid
	 * until the intruder has gone in (#57 review).
	 */
	readonly hull: { readonly sealed: Graze; readonly open: Graze };
	/** The tunings are read live: the dev panel edits them in place. */
	readonly flight: FlightTuning;
	readonly graze: GrazeTuning;
	readonly mission: MissionTuning;
	/** Beats 1-3 (#65); null when `?intro=0` skips them. */
	readonly intro: IntroTuning | null;
	/** Where a run without the intro starts (`?at=`, core/sdf1 pickSpawn); the spawn point if absent. */
	readonly spawn?: SpawnPose;
	/**
	 * The landing gear (#229): its tuning, and the surfaces it measures height
	 * over: the same hull the run collides with, sealed and then open (#239
	 * review). Absent or null with `?gear=off`, which leaves the model as authored.
	 */
	readonly gear?: {
		readonly tuning: GearTuning;
		readonly ground: { readonly sealed: readonly Box[]; readonly open: readonly Box[] };
	} | null;
	/** The handoff into the hull and the doors (#200, `?autopilot=on`); absent or null for today's ending. */
	readonly autopilot?: AutopilotTuning | null;
	/** `?mission=entry` starts with the breach open (sequencer pickMissionStart); free flight if absent. */
	readonly missionStart?: MissionStart;
	/**
	 * Guardian mode (#218, `?guardian=on` in the city): its tuning and what it
	 * stands on, and its step (guardian/guardian, loaded only when it is on).
	 * Absent or null: the craft is a fighter only, and the press does nothing.
	 */
	readonly guardian?: {
		readonly tuning: GuardianTuning;
		readonly ground: readonly Box[];
		readonly step: typeof stepGuardian;
	} | null;
}

export interface Run {
	/** Null with `?intro=0`. Rests at 'flight' once the craft clears the bow. */
	readonly intro: IntroState | null;
	readonly mission: MissionState;
	/** The mission a step back, to draw the intruder between steps. */
	readonly missionBefore: MissionState;
	readonly craft: FlightState;
	/** The craft a step back, to draw it between steps. */
	readonly craftBefore: FlightState;
	/** The roll held on the last step, which the model leans into. Zero once the run ends. */
	readonly roll: number;
	/** The yaw held on the last step: with the roll, how hard the craft turns (#228). Zero once the run ends. */
	readonly yaw: number;
	/** Boost held on the last step. False once the run ends. */
	readonly boost: boolean;
	/** The landing gear (#229); null with `?gear=off`. */
	readonly gear: GearState | null;
	/** Flying the craft in, once it has taken over (#200); null while the player flies. */
	readonly autopilot: Autopilot | null;
	/** Whether the ending is the doors closing (#200) rather than the flash. */
	readonly doors: boolean;
	/** Fighter or Guardian, and the transform between (#218); null without `?guardian=on`. */
	readonly mode: ModeState | null;
}

/**
 * What a step reads from the player. Pulled rather than passed, because
 * reading consumes: the rails read only the launch press, flight only the stick.
 */
export interface RunInput {
	launch(): boolean;
	intent(): InputIntent;
	/** The transform press (#218), consumed; absent reads as never pressed. */
	transform?(): boolean;
}

export interface RunStep {
	readonly run: Run;
	/** The hull contact this step made, if any. */
	readonly contact: Contact | null;
	/** What Guardian's feet did this step (#218), while it steps the craft. */
	readonly guardian?: { readonly footfall: boolean; readonly landed: number | null };
}

/** `'deck'` is the instant replay: it skips the title. */
export function createRun(rules: RunRules, from: 'title' | 'deck'): Run {
	const intro = rules.intro ? createIntro(from, rules.intro) : null;
	const { minSpeed, maxSpeed } = rules.flight;
	const craft = intro?.craft ?? {
		position: { ...(rules.spawn?.position ?? SPAWN_POSITION) },
		orientation: { ...(rules.spawn?.orientation ?? { x: 0, y: 0, z: 0, w: 1 }) },
		speed: (minSpeed + maxSpeed) / 2
	};
	const mission = createMission(rules.missionStart);
	const gear = rules.gear
		? createGear(
				craft.speed,
				heightAbove(gearGround(mission, rules.gear.ground), craft.position),
				rules.gear.tuning
			)
		: null;
	return {
		intro,
		mission,
		missionBefore: mission,
		craft,
		craftBefore: craft,
		roll: 0,
		yaw: 0,
		boost: false,
		autopilot: null,
		doors: !!rules.autopilot,
		gear,
		mode: rules.guardian ? createMode() : null
	};
}

/** The hull the run collides with in this phase: the gear measures height over it. */
function gearGround(
	mission: MissionState,
	ground: { readonly sealed: readonly Box[]; readonly open: readonly Box[] }
): readonly Box[] {
	return breachOpen(mission) ? ground.open : ground.sealed;
}

/**
 * The gear after one step, from where the craft is now. Rails or not: it follows
 * the craft, over the hull the run collides with. It holds once the run has
 * ended, so the doors cannot open through the ending (#239 review).
 */
function nextGear(
	gear: GearState | null,
	craft: FlightState,
	mission: MissionState,
	rules: RunRules,
	mode: ModeState | null = null
): GearState | null {
	if (!gear || !rules.gear || !flying(mission)) return gear;
	// Away while Guardian's legs are down (#218): it stands on its feet. Over
	// the gear's own cycle, as if far above anything (#252 review).
	if (grounded(mode)) return stepGear(gear, craft.speed, Infinity, STEP_MS, rules.gear.tuning);
	const height = heightAbove(gearGround(mission, rules.gear.ground), craft.position);
	return stepGear(gear, craft.speed, height, STEP_MS, rules.gear.tuning);
}

const onRails = (run: Run) => run.intro !== null && run.intro.phase !== 'flight';
/** Flight and collision freeze with the run, so a craft on the hull cannot shake through the ending. */
const flying = (mission: MissionState) => mission.phase !== 'ended';
const breachOpen = (mission: MissionState) => mission.phase === 'entry';

export function stepRun(run: Run, input: RunInput, rules: RunRules): RunStep {
	if (onRails(run)) {
		// The mission (free flight onward) starts the step after the craft clears the bow.
		const intro = stepIntro(run.intro!, STEP_MS, input.launch(), rules.intro!, rules.graze.radius);
		return {
			run: {
				...run,
				intro,
				craftBefore: run.craft,
				craft: intro.craft,
				gear: nextGear(run.gear, intro.craft, run.mission, rules)
			},
			contact: null
		};
	}
	// Read even when the autopilot flies, so nothing banks up behind the handoff.
	const intent = input.intent();
	const live = flying(run.mission);
	let craft = run.craft;
	let contact: Contact | null = null;
	// The transform press is read every step too, and only counts with the switch.
	const press = input.transform?.() ?? false;
	let mode = run.mode && press && live ? toggleForm(run.mode) : run.mode;
	const guardian = rules.guardian;
	if (guardian && mode && live && grounded(mode)) {
		const step = guardian.step(mode, craft, intent, STEP_MS, guardian.tuning, {
			graze: rules.hull.sealed,
			grazeRadius: rules.graze.radius,
			ground: guardian.ground,
			minSpeed: rules.flight.minSpeed
		});
		mode = step.mode;
		return {
			run: {
				...run,
				craftBefore: run.craft,
				craft: step.craft,
				missionBefore: run.mission,
				mission: stepMission(run.mission, step.craft, STEP_MS, rules.mission),
				// Nothing rolls under gravity, and the turn is the heading's own.
				roll: 0,
				yaw: 0,
				boost: intent.boost,
				mode,
				gear: nextGear(run.gear, step.craft, run.mission, rules, mode)
			},
			contact: null,
			guardian: { footfall: step.footfall, landed: step.landed }
		};
	}
	let autopilot = run.autopilot;
	const pilot = rules.autopilot;
	if (pilot && !autopilot && breachOpen(run.mission) && inBreachCone(craft, SDF1_BREACH, pilot)) {
		autopilot = engageAutopilot(craft, SDF1_BREACH, pilot);
	}
	if (pilot && autopilot) {
		// Scripted, through the middle of the opening: no hull to collide with.
		({ autopilot, craft } = stepAutopilot(autopilot, craft, STEP_MS, pilot));
	} else if (live) {
		const collide = breachOpen(run.mission) ? rules.hull.open : rules.hull.sealed;
		({ state: craft, contact } = collide(craft, rules.fly(craft, intent, STEP_MS), STEP_MS));
	} else if (pilot) {
		// Crossed under its own control: it carries on in while the doors close.
		craft = coast(craft, STEP_MS);
	}
	const flown = live && !autopilot;
	return {
		run: {
			...run,
			craftBefore: run.craft,
			craft,
			missionBefore: run.mission,
			mission: stepMission(run.mission, craft, STEP_MS, rules.mission),
			roll: flown ? intent.roll : 0,
			yaw: flown ? intent.yaw : 0,
			boost: flown && intent.boost,
			autopilot,
			mode,
			gear: nextGear(run.gear, craft, run.mission, rules, mode)
		},
		contact
	};
}

/** Time since the player crossed the portal; null while the run is going. */
export function msSinceEnd(run: Run): number | null {
	return run.mission.phase === 'ended' ? run.mission.phaseMs : null;
}

/** Instant replay waits for its prompt, so a press cannot skip the door flash. */
export function canReplay(run: Run): boolean {
	const ms = msSinceEnd(run);
	return ms !== null && endingVisual(ms, run.doors).prompt;
}

/** Whether the doors met between two consecutive steps (#200): main.ts plays their sound. */
export function doorsShut(before: Run, after: Run): boolean {
	return after.doors && doorsSealed(msSinceEnd(before), msSinceEnd(after));
}

/**
 * Whether the catapult fired between two consecutive steps: the stroke starts.
 * main.ts plays the catapult sound on it (#168), once per launch, and a replay
 * from the deck fires it again.
 */
export function catapultFired(before: Run, after: Run): boolean {
	return after.intro?.phase === 'launch' && before.intro?.phase !== 'launch';
}

/**
 * Whether the player took the controls between two consecutive steps: the
 * craft left the rails. main.ts centres tilt on the phone's pose here (#182).
 */
export function controlHandedOver(before: Run, after: Run): boolean {
	return onRails(before) && !onRails(after);
}

/** The engine demand the plumes and the engine sound follow. */
export function runThrust(run: Run, throttle: number): number {
	// The catapult stroke runs at full burner; the deck idles at the throttle.
	if (run.intro?.phase === 'launch') return BOOST_THRUST;
	// Guardian (#218): the takeoff is full burner as the legs fold; on its feet
	// the engines idle under the walk, and boost is the thrusters' skate or hover.
	if (grounded(run.mode)) {
		if (run.mode!.form === 'fighter') return BOOST_THRUST;
		return run.boost ? thrustTarget(1, false) : thrustTarget(0, false);
	}
	return thrustTarget(throttle, run.boost);
}

/** A pause (blur, hidden tab, the menu): let go of the stick and draw the craft where it stands. */
export function suspendRun(run: Run): Run {
	return { ...run, craftBefore: run.craft, roll: 0, yaw: 0 };
}
