/**
 * The opening (#2913; who stands where and when is ./opening's) in `stepRun`:
 * how a run starts in it, a step of each part, and how it ends. `stepRun` calls
 * these; the order is its own.
 *
 * It ends where the town's play begins: riding, the ruins ahead, with the one
 * that landed behind (#2734, beat 8; ./invidWaves `begun`). The ride there,
 * through the mesa (#2914), is ./ride's: the step that ends it leaves the
 * Cyclone, its rider and the Invid just as they are, so nothing shows where the
 * player's part begins (#4337: a second after the eye has settled behind them).
 * A skip is a straight cut to nearer the ruins, where the chase starts.
 */
import type { Drive } from '../drive';
import { drop, type Hand } from '../hand/hand';
import { createAlert } from '../guide/alert';
import { INVID_SCOUT } from '../guide/skill';
import { STEP_MS } from '../loop';
import { createYardNudge, stepYard } from '../nudge/yard';
import { heldInCut, pressesOf, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import { approach, type Vec3 } from '../math';
import { landTop } from './land';
import {
	criesOut,
	OPENING,
	openingCans,
	openingStart,
	ordersSearch,
	posesAt,
	touchesDown,
	type Opening,
	type OpeningPhase
} from './opening';
import { atYard, fromMesa, MESA_AT, tunnelAt, TUNNEL, type Spot } from './passage';
import { invidSide, rideAt, rideOver, rideSide, type RideTick } from './ride';
import { SCOUT, scoutAt, type Scout } from './scout';
import { weaponKey } from './invidWeaponEvents';
import { QUIET, type RegisSaid } from './regis';
import { ALARM, SEARCH_ORDER } from './regisLines';
import type { Flight } from './scoutFly';
import { cycloneSpot, townSpawn } from './town';

/** The opening's rules, for a run that starts with it. */
export interface OpeningRules {
	/** Its own code, as the mesa's is: only a run on Earth loads it. */
	readonly code: typeof OPENING_CODE;
}

/** What it did this step (`RunStep.opening`). */
export interface OpeningStep {
	/** The one that lands touched down, here. */
	readonly landed?: Vec3;
	/** A foot of the one that follows came down here on the ride (#4337): every one of them is to be heard. */
	readonly footfall?: Vec3;
	/** Its last disc struck the top of the tunnel's mouth here, and brings the rocks down. */
	readonly mouth?: Vec3;
}

/** How long each part that holds the player lasts, ms: but the ride, till it is there. */
const LASTS: Readonly<Record<Exclude<OpeningPhase, 'yard' | 'ride'>, number>> = {
	land: OPENING.landMs,
	start: OPENING.startMs,
	turn: OPENING.turnMs
};

/** The Invid where the opening has them now; at a `cut` they were there a step ago too. */
function placed(was: readonly Scout[], o: Opening, cut = false): Scout[] {
	return posesAt(o).map((p, k): Scout => {
		const s = was[k]!;
		const position = { x: p.x, y: p.y, z: p.z };
		const now: Scout & { flight?: Flight } = {
			...s,
			position,
			heading: p.heading,
			before: cut ? { position, heading: p.heading } : { position: s.position, heading: s.heading },
			speed: p.speed,
			walked: p.walked,
			alert: { ...s.alert, sees: p.sees },
			mind: { ...s.mind, ms: s.mind.ms + STEP_MS }
		};
		if (p.flight) now.flight = p.flight;
		else delete now.flight;
		return now;
	});
}

const strides = (s: Scout) => Math.floor(s.walked / SCOUT.stride);
/** Whether a foot of `s` came down since `was`. Not in the air, over the fence (#2914): no dune is as high. */
const treads = (was: Scout, s: Scout) => strides(s) > strides(was) && s.position.y < 1.5;

/** Where a foot came down between two steps of theirs, and the lander's touchdown. */
function heard(was: readonly Scout[], now: readonly Scout[], landed: Vec3 | null) {
	const steps = now.flatMap((s, k) => (treads(was[k]!, s) ? [s.position] : []));
	return {
		...(steps.length ? { scouts: { steps } } : {}),
		...(landed ? { opening: { landed } } : {})
	};
}

/** What the Regis says between two moments of a part: her order to go on looking (#4330), and her cry as the engine has them all turn (#4505). Nothing else of hers is in the opening. */
function regisWords({ phase, ms: from }: Opening, to: number) {
	if (phase === 'land' && ordersSearch(from, to)) return SEARCH_ORDER;
	return phase === 'turn' && criesOut(from, to) ? ALARM : null;
}
/** ...said through `s`, the one that landed. */
const saidBy = (
	s: Scout,
	{ moment, line, ms: lastsMs }: NonNullable<ReturnType<typeof regisWords>>
): RegisSaid => ({
	...({ kind: 'starts', who: s.id, what: 'scout', at: s.position } as const),
	...{ moment, line, lastsMs }
});

/** `run` as it starts, in the opening: hidden, the Cyclone dry, and the canisters for it on the ground by it (#4505). */
function begun(run: Run, rules: RunRules, seed: number): Run {
	const world = rules.scouts?.world;
	const { foot, tank, hand } = run;
	if (!world || !foot || !tank || !hand) return run;
	const opening: Opening = { phase: 'land', ms: 0, walkMs: 0, seed };
	const { x, z, heading } = openingStart();
	const pilot = {
		...foot,
		position: { x, y: foot.position.y, z },
		yaw: heading,
		facing: heading,
		crouch: 1
	};
	const scouts = posesAt(opening).map((p, k) => scoutAt(world, p, p.heading, k + 1));
	return {
		...run,
		opening,
		foot: pilot,
		footBefore: pilot,
		tank: { ...tank, level: 0 },
		...(rules.nudge ? { nudge: createYardNudge() } : {}),
		hand: openingCans().reduce<Hand>(
			(had, at, k) => drop(had, { kind: 'cell' }, at, 0.7 + 1.9 * k, run.clock),
			hand
		),
		scouts: placed(scouts, opening, true)
	};
}

/** The part after this one's end: the yard after the landing, the turn after the engine, the ride after that. */
function next(step: RunStep, o: Opening): RunStep {
	const { run } = step;
	if (o.phase === 'turn') return ridingOut(step, o);
	const opening: Opening =
		o.phase === 'land'
			? // Skipped or watched, the patrol is as far on.
				{ ...o, phase: 'yard', ms: 0, walkMs: OPENING.landMs }
			: { ...o, phase: 'turn', ms: 0 };
	return { ...step, run: { ...run, opening, scouts: placed(run.scouts ?? [], opening, true) } };
}

/**
 * A step while it holds the player, or null while it does not. Any press skips
 * the landing. None skips the engine and the turn: a thumb already on its way
 * to the throttle would lose the one moment the rest is for. Nor the ride, for the
 * same reason. The menu's Skip opening (core/net/acts) ends any of them.
 */
function cutStep(run: Run, input: RunInput, rules: RunRules): RunStep | null {
	const o = run.opening;
	if (!o || o.phase === 'yard') return null;
	if (o.phase === 'ride') return rideStep(run, input, rules);
	const seen = pressesOf(input);
	const still = heldInCut(run, seen.input, rules);
	const ms = o.ms + STEP_MS;
	const walkMs = o.walkMs + STEP_MS;
	const was = run.scouts ?? [];
	const words = regisWords(o, ms);
	const now: Opening = { ...o, ms, walkMs, ...(words ? { lastClip: words.clip } : {}) };
	const scouts = placed(was, now);
	const landed = o.phase === 'land' && touchesDown(o.ms, ms) ? scouts[0]!.position : null;
	const step: RunStep = {
		run: { ...still, opening: now, scouts },
		contact: null,
		hit: null,
		...heard(was, scouts, landed),
		...(words ? { regis: [saidBy(scouts[0]!, words)] } : {})
	};
	const skipped = o.phase === 'land' && o.ms >= OPENING.deafMs && seen.any();
	return skipped || ms >= LASTS[o.phase] ? next(step, now) : step;
}

/** The yard's own part of a step the player has: the patrol walks on, till an engine runs. */
function yardStep(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const o = run.opening;
	if (!o) return step;
	const was = run.scouts ?? [];
	const d = run.drive;
	const runs = !!d && !!rules.drive?.code.engineOn(d);
	const now: Opening = {
		...o,
		walkMs: o.walkMs + STEP_MS,
		...(runs ? { phase: 'start', ms: 0 } : { ms: o.ms + STEP_MS })
	};
	const scouts = placed(was, now);
	return { ...step, run: { ...run, opening: now, scouts }, ...heard(was, scouts, null) };
}

// ---- Mission text (#3830) ----

/** Whether they have something to pour. */
const carries = ({ cells }: Run): boolean => !!cells && (cells.belt > 0 || !!cells.pod);
const fuelled = ({ tank }: Run): boolean => !!tank && tank.level > 0;

/** `step` with the yard's line that is due now (core/nudge/yard). */
function nudged(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	if (!rules.nudge || !run.nudge || !('bike' in run.nudge)) return step;
	const id = rules.drive?.standing?.[0]?.id;
	const bike = run.drive?.id === id ? run.drive : run.cars?.find((c) => c.id === id);
	const nudge = stepYard(
		run.nudge,
		{
			free: run.opening?.phase === 'yard' && !run.death.mia,
			carrying: carries(run),
			fuelled: fuelled(run),
			pouring: run.cells?.pourMs !== undefined,
			// On it dry (#4095), there is still the same to do.
			riding: !!run.drive && !run.drive.dry,
			triedDry: !!step.drive?.in?.dry,
			bike: bike ? { x: bike.x, y: bike.y, z: bike.z } : null
		},
		STEP_MS
	);
	return nudge === run.nudge ? step : { ...step, run: { ...run, nudge } };
}

// ---- The ride (#2914) ----

/** The turn over: off on the ride, everyone where they are. */
function ridingOut(step: RunStep, o: Opening): RunStep {
	const { run } = step;
	const at = run.drive ?? run.foot?.position;
	const opening: Opening = { ...o, phase: 'ride', ms: 0, floor: at?.y ?? 0 };
	// They have it now, every one, and go for it.
	const scouts = (run.scouts ?? []).map((s): Scout => ({
		...s,
		alert: {
			...createAlert(),
			state: 'spotted' as const,
			...(at ? { at: { x: at.x, y: at.y, z: at.z } } : {}),
			sees: true,
			seeMs: INVID_SCOUT.spotMs
		}
	}));
	// The look goes back on the way ahead, whatever they last looked at in the yard.
	const foot = run.foot && { ...run.foot, yaw: run.foot.facing, pitch: 0 };
	return { ...step, run: { ...run, opening, scouts, ...(foot ? { foot, footBefore: foot } : {}) } };
}

/** The ground at (x, z): the tunnel's floor, or the sand. */
function rideGround(rules: RunRules, x: number, z: number): number {
	if (tunnelAt(x, z)) return TUNNEL.floor;
	const layout = rules.scouts?.world.layout;
	return layout ? landTop(layout, x, z) : 0;
}

/** The Cyclone where the ride has it at `t`, leant and tipped as when it is ridden. */
function ridden(d: Drive, t: RideTick, rules: RunRules): Drive {
	const { x, z, heading, speed, turn } = {
		...t.bike,
		...fromMesa(rideSide(t), t.bike.x, t.bike.z)
	};
	const kit = rules.drive!;
	const k = kit.tuning.classes[d.cls];
	const dt = STEP_MS / 1000;
	const ground = (gx: number, gz: number) => rideGround(rules, gx, gz);
	const y = ground(x, z);
	const under = kit.code.groundTilt(
		(gx, _, gz) => ground(gx, gz),
		{ x, y, z, heading },
		{ hw: 0, hd: kit.cars[d.id]?.hd ?? 0 },
		kit.tuning.kerb
	);
	const was = Math.hypot(d.vx, d.vz);
	return {
		...d,
		x,
		y,
		z,
		heading,
		vx: Math.sin(heading) * speed,
		vz: Math.cos(heading) * speed,
		vy: 0,
		steer: approach(d.steer, Math.max(-1, Math.min(1, turn / 1.4)), STEP_MS, 0.12),
		...kit.code.leanStep(d, speed * turn, (speed - was) / dt, k, dt),
		tilt: kit.code.tiltStep(d.tilt, under, y - d.y, dt, speed * dt),
		gas: speed > was ? 1 : 0
	};
}

/** The Invid where the ride has them at `t`; `cut`: a step on through the bend, so a step ago as well. */
function riders(
	was: readonly Scout[],
	t: RideTick,
	quarry: Vec3,
	rules: RunRules,
	by: Spot
): Scout[] {
	return was.map((s, k): Scout => {
		const i = t.invid[k]!;
		const at = fromMesa(invidSide(t, k), i.x, i.z);
		const { x, y, z } = s.position;
		const from = k ? s.position : { x: x + by.x, y, z: z + by.z };
		const { discs, ...rest } = s;
		void discs;
		return {
			...rest,
			// The balls at its notches (#4337).
			...(!k && t.gun.heldMs !== null ? { discs: { gun: t.gun, restMs: 0 } } : {}),
			position: { ...at, y: rideGround(rules, at.x, at.z) + i.up },
			heading: i.heading,
			before: { position: from, heading: s.heading },
			speed: i.speed,
			walked: s.walked + i.speed * (STEP_MS / 1000),
			claw: i.claw,
			alert: { ...s.alert, at: quarry },
			mind: { ...s.mind, ms: s.mind.ms + STEP_MS }
		};
	});
}

/** What the discs of the one that follows did at `t` (#4337), in the world: let go, came down, and the last of them on the mouth. */
function rideShots(t: RideTick, follows: Scout) {
	const side = rideSide(t);
	const there = (p: Vec3): Vec3 => ({ ...fromMesa(side, p.x, p.z), y: p.y });
	const last = t.struck.find((d) => d.last);
	const { id } = follows;
	const weapon = 'scoutDiscs';
	const shot = t.fires && {
		...({ kind: 'fire', key: weaponKey(id, weapon), id, who: 'scout', weapon } as const),
		...{ at: there(t.fires.at), burst: true }
	};
	return {
		discs: t.discs.map((d) => ({ ...d, from: there(d.from) })),
		landed: t.struck.map((d) => ({ at: there(d.at) })),
		mouth: last ? there(last.at) : null,
		shots: shot ? [shot] : []
	};
}

/** A step of the ride: every press dropped, the Cyclone and the Invid on their way, and at the end of it the player's. */
function rideStep(run: Run, input: RunInput, rules: RunRules): RunStep {
	const o = run.opening!;
	const kit = rules.drive;
	const still = heldInCut(run, pressesOf(input).input, rules);
	const { drive: d, foot, footBefore } = still;
	if (!kit || !d || !foot || !footBefore || !rules.foot)
		return inTown({ run: still, contact: null, hit: null }, rules);
	const ms = o.ms + STEP_MS;
	const [from, t] = [rideAt(o.ms), rideAt(ms)];
	// Through the bend's dark, from the yard's mesa to the town's (#2905): where they were goes too.
	const through = rideSide(from) !== rideSide(t);
	const by = through
		? { x: MESA_AT.town.x - MESA_AT.yard.x, z: MESA_AT.town.z - MESA_AT.yard.z }
		: { x: 0, z: 0 };
	const drive = ridden({ ...d, x: d.x + by.x, z: d.z + by.z }, t, rules);
	const pilot = kit.code.seatedPilot(foot, drive, kit.code.STILL, rules.foot.tuning);
	const { position: p } = footBefore;
	const quarry = { x: drive.x, y: drive.y, z: drive.z };
	const was = run.scouts ?? [];
	const scouts = riders(was, t, quarry, rules, by);
	const falls = t.rocks === 0;
	const { discs, landed, mouth, shots } = rideShots(t, scouts[0]!);
	const footfall = treads(was[0]!, scouts[0]!) ? scouts[0]!.position : null;
	// Its own feet are told apart from the rest's: none of them is lost among those (#4337).
	const feet = heard(was.slice(1), scouts.slice(1), null).scouts;
	const now: Opening = {
		...o,
		ms,
		walkMs: o.walkMs + STEP_MS,
		floor: approach(o.floor ?? drive.y, drive.y, STEP_MS, 0.15)
	};
	const step: RunStep = {
		run: {
			...still,
			opening: now,
			drive,
			foot: pilot,
			footBefore: { ...footBefore, position: { x: p.x + by.x, y: p.y, z: p.z + by.z } },
			// The rest are on the far side of the rocks for good.
			scouts: t.rocks === null ? scouts : scouts.slice(0, 1),
			discs,
			...(falls ? { mesa: { outMs: 0, shutAt: run.clock } } : {})
		},
		contact: null,
		hit: null,
		...(feet || landed.length
			? { scouts: { ...feet, ...(landed.length ? { discs: landed } : {}) } }
			: {}),
		...(shots.length ? { invidWeapons: shots } : {}),
		...(footfall || mouth
			? { opening: { ...(footfall ? { footfall } : {}), ...(mouth ? { mouth } : {}) } }
			: {}),
		...(through ? { storm: { ...fromMesa('town', t.bike.x, t.bike.z), yaw: 0 } } : {}),
		...(falls ? { rocks: { ...MESA_AT.town, y: 3 } } : {})
	};
	return rideOver(ms) ? inTown(step, rules, true) : step;
}

/** What `chaser` knows, with its quarry `at`. */
const after = ({ alert, mind }: Scout, at: Vec3): Pick<Scout, 'alert' | 'mind'> => ({
	alert: { ...alert, at },
	mind: { ...mind, ...(mind.felt ? { felt: { ...mind.felt, at } } : {}) }
});

/** `step` with the opening over: in town, whatever they were at in the yard, as a run that starts with the chase. `rode`: they rode there, and are as they are. */
function inTown(step: RunStep, rules: RunRules, rode = false): RunStep {
	// The mission text is the yard's: it stays there. So do the ride's discs (#4337): staged, and harmless, none goes on in play.
	const { opening, nudge, discs, ...rest } = step.run;
	void [nudge, discs];
	const kit = rules.drive;
	const bike = kit?.cars.find((c) => c.id === kit.standing?.[0]?.id);
	if (!opening || !kit || !bike || !rules.invid) return step;
	const { drive: ridden, foot, footBefore, scouts } = step.run;
	const at = rode && ridden ? ridden : cycloneSpot(townSpawn('?at=chase'));
	const start = rules.cells?.tuning.start ?? 0;
	const run: Run = {
		...rest,
		drive: null,
		cars: [
			...(rest.cars ?? []).filter((c) => c.id !== bike.id),
			kit.code.standing({ ...bike, x: at.x, y: at.y, z: at.z, heading: at.heading })
		],
		// No less in it than a run in town starts with.
		...(rest.tank ? { tank: { ...rest.tank, level: Math.max(rest.tank.level, start) } } : {}),
		// The canisters were the yard's Cyclone's: a cut to town has what a run there starts with.
		...(rest.cells && !rode ? { cells: { ...rest.cells, belt: 0, whole: 0 } } : {}),
		// ...and any left lying there is out of reach for good (#4505).
		...(rest.hand
			? {
					hand: {
						...rest.hand,
						dropped: rest.hand.dropped.filter(({ at }) => !atYard(at.x, at.z))
					}
				}
			: {}),
		...(rules.mesa && !rode ? { mesa: rules.mesa.code.mesaShut() } : {}),
		scouts: rules.scouts?.start ?? []
	};
	const begun = rules.invid.code.begun(run, rules, opening.seed, true);
	const [chaser] = begun.scouts ?? [];
	const [i] = scouts ?? [];
	// Ridden there, what the chase starts with is what is in the picture already, to the inch.
	const town: Run =
		rode && ridden && foot && footBefore
			? {
					...begun,
					drive: ridden,
					foot,
					footBefore,
					...(chaser && i && !begun.waves?.index
						? {
								scouts: [
									// After them where they are, which is short of where a cut to the chase has them (#4337).
									{ ...i, ...after(chaser, { x: at.x, y: at.y, z: at.z }) },
									...begun.scouts!.slice(1)
								]
							}
						: {})
				}
			: begun;
	const { kills, worth, ms } = opening.carried ?? { kills: 0, worth: 0, ms: 0 };
	const regis =
		opening.lastClip && rules.scouts?.regis
			? { ...(town.regis ?? QUIET), lastClip: opening.lastClip }
			: town.regis;
	const into: Run = { ...town, ...(regis ? { regis } : {}) };
	return {
		...step,
		// The page draws it as the storm's turn is drawn: they were there a step ago too.
		...(rode ? {} : { storm: { x: at.x, z: at.z, yaw: at.heading - (foot?.yaw ?? 0) } }),
		run: into.waves
			? // The time in the yard is not the score's: it took as long as they liked.
				{ ...into, waves: { ...into.waves, kills, worth, beforeMs: ms - run.clock } }
			: into
	};
}

/** `run` with its opening over at once; the same run where there is none. */
const skipped = (run: Run, rules: RunRules): Run =>
	run.opening ? inTown({ run, contact: null, hit: null }, rules).run : run;

/** What `RunRules.opening` brings with it. */
export const OPENING_CODE = { begun, cutStep, yardStep, skipped, nudged } as const;
