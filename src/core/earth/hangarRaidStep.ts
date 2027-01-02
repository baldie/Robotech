/**
 * The hangar raid's part of `stepRun` (#4369; types and constants in ./hangarRaid):
 * triggering a raid when Protoculture sits unguarded after the cloth is off,
 * stepping the Scout thieves (approaching, hammering the door, stealing from the
 * bench or knocking a parked jet down one stage at most, running to the hive),
 * dropping stolen canisters when a thief is stopped, and banking canisters into
 * the hive when one gets home.
 *
 * Decision 0021: thieves use the same open-ground navigation, sight, bleeding,
 * mines and decoy pulses as every other Scout. A mine on the doorstep blows them
 * up, a decoy down the street draws them off, and a player waiting inside makes
 * them fight.
 *
 * Engine-free, on the fixed 60 Hz tick, nothing random.
 */
import { groundTop } from '../city/ground';
import { isSmoking } from '../combat/damage';
import { clearLine, createAlert } from '../guide/alert';
import { drop } from '../hand/hand';
import { STEP_MS } from '../loop';
import { clamp, type Vec3 } from '../math';
import { bodyAt } from '../playerMode';
import type { Run, RunRules, RunStep } from '../run';
import {
	ALPHA_HANGAR,
	hangarPlan,
	type AlphaHangar,
	type HangarPlace,
	type HangarTold
} from './alphaHangar';
import { pileCans } from './alphaPile';
import { benchAt } from './alphaPileStep';
import { BLEED } from './bleed';
import { CELLS } from './cells';
import { feltFrom, type Pulse } from './feel';
import { spotFrom, within } from './garage';
import {
	benchStand,
	doorBefore,
	HANGAR_RAID,
	hangarDoorAt,
	hiveCanAt,
	jetAtRisk,
	jetStand,
	type HangarRaid,
	type HangarThief
} from './hangarRaid';
import { fromHive, HIVE, inHive, type HiveRun } from './hive';
import { openGroundOf, stepOn, type OpenGround, type Spot } from './openGround';
import {
	bleeding,
	SCOUT,
	scoutAt,
	scoutUp,
	type Scout,
	type ScoutQuarry,
	type ScoutStep,
	type ScoutWorld
} from './scout';

const DT = STEP_MS / 1000;
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const toward = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const eased = (v: number, to: number, most: number) => v + clamp(to - v, -most, most);

/** Where the Alpha Fighter's middle stands in its stall. */
const jetMid = (at: HangarPlace): Vec3 => ({ ...spotFrom(at, 0, ALPHA_HANGAR.alpha), y: 1.5 });

/** Alive players in `run` (solo or co-op). */
function alivePlayers(run: Run): Vec3[] {
	const out: Vec3[] = [];
	if (!run.death.mia) out.push(bodyAt(run));
	for (const a of run.others?.around ?? []) out.push(a.quarry.position);
	return out;
}

/** Whether `s` can see `quarry` directly, without a wall between them. */
function seesQuarry(s: Scout, quarry: ScoutQuarry, w: ScoutWorld): boolean {
	const eye = { x: s.position.x, y: s.position.y + SCOUT.eye, z: s.position.z };
	const target = { x: quarry.position.x, y: quarry.position.y + 1.2, z: quarry.position.z };
	return clearLine(w.sight, eye, target);
}

/** Lateral doorway slot for thief `id` so the party fans out before the door instead of stacking. */
const doorOffset = (id: number): number => ((id % 3) - 1) * 2.4;

/** Ground target for thief `s`, and whether it should bash/swipe once there. */
function thiefGoal(
	s: Scout,
	run: Run,
	rules: RunRules
): { readonly to: Spot; readonly look: Spot; readonly pace: number; readonly bash?: true } | null {
	const kit = rules.alphaHangar;
	const hive = rules.hive?.at;
	const h = run.alphaHangar;
	const thief = s.thief;
	if (!kit || !hive || !h || !thief) return null;
	if (thief.phase === 'approach') {
		const door = doorBefore(kit.at, 3.5, doorOffset(s.id));
		return {
			to: door,
			look: hangarDoorAt(kit.at),
			pace: HANGAR_RAID.approachSpeed,
			bash: true
		};
	}
	if (thief.phase === 'breach') {
		if (pileCans(h) >= 1) {
			return {
				to: benchStand(kit.at, ((s.id % 3) - 1) * 1.4),
				look: benchAt(kit.at),
				pace: SCOUT.speed.chase
			};
		}
		if (jetAtRisk(h)) {
			return {
				to: jetStand(kit.at),
				look: jetMid(kit.at),
				pace: SCOUT.speed.chase,
				bash: true
			};
		}
		return { to: hive, look: hive, pace: SCOUT.speed.rounds };
	}
	if (thief.phase === 'flee') return { to: hive, look: hive, pace: HANGAR_RAID.fleeSpeed };
	return { to: hive, look: hive, pace: SCOUT.speed.rounds };
}

/** Cycles a claw swipe while a thief is hammering at the shut door or swiping the parked jet. */
function bashClaw(was: Scout['claw']): Scout['claw'] {
	if (!was) return { phase: 'raise', ms: 0 };
	const ms = was.ms + STEP_MS;
	if (was.phase === 'raise' && ms >= SCOUT.claw.raiseMs) return { phase: 'swipe', ms: 0 };
	if (was.phase === 'swipe' && ms >= SCOUT.claw.swipeMs) return { phase: 'rest', ms: 0 };
	// Pause a beat between bashes so it reads as rhythmic pounding rather than frantic twitching.
	if (was.phase === 'rest' && ms >= 1100) return null;
	return { ...was, ms };
}

/**
 * One fixed step of a hangar thief (`s.thief`), called from `scouted` in `core/run.ts`.
 * Returns null for any non-thief Scout.
 *
 * Unladen thieves still respond to cracked decoys (Decision 0021) and fight players
 * guarding the hangar by delegating to `usual` (`stepScout`). A fleeing thief carrying
 * a canister keeps running for the hive.
 */
export function stepThief(
	was: Scout,
	run: Run,
	rules: RunRules,
	senses: {
		readonly quarry: ScoutQuarry | null;
		readonly pulses: readonly Pulse[];
		readonly fallen: ((building: number) => boolean) | undefined;
	},
	w: ScoutWorld,
	usual: (s: Scout) => ScoutStep
): ScoutStep | null {
	const thief = was.thief;
	if (!thief) return null;
	if (!scoutUp(was) || was.knocked) return usual(was);

	const { quarry, pulses, fallen } = senses;
	const eye = { x: was.position.x, y: was.position.y + SCOUT.eye, z: was.position.z };

	// Unladen thieves are drawn off by cracked decoys down the street, and fight players guarding the hangar.
	if (!thief.carries && (thief.phase === 'approach' || thief.phase === 'breach')) {
		const decoy = feltFrom(
			eye,
			pulses.filter((p) => p.loose)
		);
		if (decoy) return usual(was);
		if (
			quarry &&
			!quarry.flying &&
			apart(was.position, quarry.position) <= HANGAR_RAID.fightDist &&
			(was.alert.state === 'spotted' || seesQuarry(was, quarry, w))
		)
			return usual(was);
	}

	const goal = thiefGoal(was, run, rules);
	if (!goal) return usual(was);

	const ground = openGroundOf(w.layout, w.world, fallen);
	const here = was.position;
	const before = { position: here, heading: was.heading };
	// Whoever it was after is out of it: it forgets them, and finds its way anew.
	const calm = was.alert.state === 'unaware';
	const alert = calm ? was.alert : createAlert();
	let mind = {
		...was.mind,
		ms: was.mind.ms + STEP_MS,
		thinkMs: calm ? was.mind.thinkMs - STEP_MS : 0
	};
	if (mind.thinkMs <= 0 || !mind.way.length) {
		mind = { ...mind, way: ground.way(here, goal.to), thinkMs: SCOUT.thinkMs };
	}
	let { way } = mind;
	while (way.length > 1 && apart(way[0]!, here) < 0.8) way = way.slice(1);
	if (way !== mind.way) mind = { ...mind, way };

	const to = way[0] ?? here;
	const left = way.reduce((d, p, k) => d + apart(p, k ? way[k - 1]! : here), 0);
	const arrived = apart(here, goal.to) < 0.7 || left < 0.4;
	const goes = w.bleeds && isSmoking(was.health) ? goal.pace * BLEED.limp : goal.pace;
	const facing = !arrived && apart(to, here) > 0.2 ? toward(here, to) : toward(here, goal.look);
	const off = wrap(facing - was.heading);
	const heading = wrap(was.heading + clamp(off, -SCOUT.turn * DT, SCOUT.turn * DT));
	const wish = arrived
		? 0
		: Math.min(goes, Math.sqrt(2 * SCOUT.brake * left)) *
			Math.max(SCOUT.about, Math.cos(wrap(toward(here, to) - heading)));
	const speed = eased(was.speed, wish, (wish > was.speed ? SCOUT.accel : SCOUT.brake) * DT);
	const gone = Math.min(speed * DT, arrived ? 0 : left);
	const ahead = { x: here.x + Math.sin(heading) * gone, z: here.z + Math.cos(heading) * gone };
	const spot = stepOn(ground, here, ahead, Math.max(speed, goes) * DT);
	const y = eased(here.y, ground.height(spot.x, spot.z), SCOUT.climb * DT);
	const position = { x: spot.x, y, z: spot.z };
	const walked = was.walked + apart(position, here);
	const stepped = Math.floor(walked / SCOUT.stride) > Math.floor(was.walked / SCOUT.stride);
	const claw = arrived && goal.bash ? bashClaw(was.claw) : null;

	const moved: Scout = {
		...was,
		position,
		heading,
		before,
		speed,
		walked,
		claw,
		alert,
		mind
	};
	return {
		...bleeding(was, moved, w, STEP_MS),
		...(stepped ? { step: position } : {})
	};
}

/** Picks `n` clear open-ground spawn spots outside the hangar doorway, never inside the hangar. */
function spawnSpots(
	at: HangarPlace,
	hive: Spot,
	ground: OpenGround,
	n: number
): { readonly x: number; readonly z: number }[] {
	const plan = hangarPlan(at);
	const door = doorBefore(at, 5);
	const out: Spot[] = [];
	const toHive = Math.atan2(hive.x - at.x, hive.z - at.z);
	const candidates: Spot[] = [];
	// Prefer spots out in front of the doorway, then along the direction toward the hive.
	for (const dist of [HANGAR_RAID.spawnDist, 45, 30]) {
		for (let k = 0; k < n; k++) {
			const side = (k - (n - 1) / 2) * HANGAR_RAID.spawnSpread;
			candidates.push(doorBefore(at, dist, side));
		}
	}
	for (const dist of [HANGAR_RAID.spawnDist, 48]) {
		for (let k = 0; k < n; k++) {
			const a = toHive + (k - (n - 1) / 2) * 0.14;
			candidates.push({ x: at.x + Math.sin(a) * dist, z: at.z + Math.cos(a) * dist });
		}
	}
	for (const c of candidates) {
		if (out.length >= n) break;
		const p = ground.free(c);
		if (within(plan, p.x, p.z, 2)) continue;
		if (out.some((o) => apart(o, p) < 4)) continue;
		const end = ground.way(p, door).at(-1) ?? p;
		if (apart(end, door) > 6) continue;
		out.push(p);
	}
	// Fallback: apron edge if the surrounding streets are tight.
	for (let k = out.length; k < n; k++) {
		const side = (k - (n - 1) / 2) * 3.5;
		out.push(ground.free(doorBefore(at, 14, side)));
	}
	return out;
}

/** Spawns a raiding party of Scout thieves outside the hangar. */
function spawnThieves(run: Run, rules: RunRules): Scout[] {
	const kit = rules.alphaHangar!;
	const hive = rules.hive!.at;
	const world = rules.scouts!.world;
	const fallen = rules.ruins?.fallen;
	const ground = openGroundOf(world.layout, world.world, fallen);
	const spots = spawnSpots(kit.at, hive, ground, HANGAR_RAID.thieves);
	const nextId = Math.max(0, ...(run.scouts ?? []).map((s) => s.id)) + 1;
	const door = hangarDoorAt(kit.at);
	return spots.map((p, k): Scout => {
		const heading = toward(p, door);
		const base = scoutAt(world, p, heading, nextId + k, fallen);
		return {
			...base,
			guest: true,
			thief: { phase: 'approach' }
		};
	});
}

/** Drops one canister into the hive chamber when a fleeing thief makes it home. */
function depositIntoHive(run: Run, rules: RunRules): Run {
	const { hive, hand } = run;
	const kit = rules.hive;
	if (!hive || !hand || !kit) return run;
	const taken = hive.taken ?? [];
	let slot: number;
	let nextHive: HiveRun;
	if (taken.length > 0) {
		slot = taken[0]!;
		nextHive = { ...hive, taken: taken.slice(1) };
	} else {
		const extraNext = hive.extraNext ?? 0;
		slot = HIVE.cans.many + extraNext;
		nextHive = {
			...hive,
			extra: [...(hive.extra ?? []), slot],
			extraNext: extraNext + 1
		};
	}
	const { x, z } = hiveCanAt(kit.at, slot);
	const y = groundTop(rules.scouts!.world.layout, x, z);
	return {
		...run,
		hive: nextHive,
		hand: drop(hand, { kind: 'cell', hive: slot }, { x, y, z }, slot, run.clock)
	};
}

/** Removes the `carries` flag from a thief record without leaving an `undefined` key. */
function withoutCarries(t: HangarThief): HangarThief {
	const out: { -readonly [K in keyof HangarThief]: HangarThief[K] } = { ...t };
	delete out.carries;
	return out;
}

/** `h` with the given optional fields omitted cleanly (keeps JSON minimal). */
function clearHangarFields(
	h: AlphaHangar,
	...keys: readonly ('raid' | 'unguardedMs' | 'doorSmashedAt' | 'jet')[]
): AlphaHangar {
	const out: { -readonly [K in keyof AlphaHangar]: AlphaHangar[K] } = { ...h };
	for (const k of keys) delete out[k];
	return out;
}

/** Merges a raid event into `step.alphaHangar`. */
function withTold(step: RunStep, at: Vec3, more: Partial<HangarTold>): RunStep {
	return { ...step, alphaHangar: { at, ...step.alphaHangar, ...more } };
}

/**
 * Steps the hangar raid state after Scouts, mines and combat have resolved this tick.
 * Called from `hangarStep` (`./alphaHangarStep`).
 */
export function raidStep(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.alphaHangar;
	const hiveKit = rules.hive;
	if (!kit || !hiveKit || !rules.scouts) return step;
	let run = step.run;
	if (!run.alphaHangar || !run.hive) return step;

	// 1. Any stopped thief carrying a canister drops it on the ground, once (even on a teammate's step).
	if (run.hand && run.scouts?.some((s) => s.thief?.carries && !scoutUp(s))) {
		let hand = run.hand;
		const layout = rules.scouts.world.layout;
		const scouts = run.scouts.map((s) => {
			if (!s.thief?.carries || scoutUp(s)) return s;
			const at = {
				x: s.position.x,
				y: groundTop(layout, s.position.x, s.position.z),
				z: s.position.z
			};
			hand = drop(hand, { kind: 'cell' }, at, s.heading, run.clock);
			return { ...s, thief: withoutCarries(s.thief) };
		});
		run = { ...run, hand, scouts };
	}

	// Everything below is world-owned and advances once per world tick.
	if (run.others?.worldMoved) return run === step.run ? step : { ...step, run };

	const doorAt = hangarDoorAt(kit.at);
	let out: RunStep = run === step.run ? step : { ...step, run };
	let h = run.alphaHangar!;
	let scouts = run.scouts ?? [];
	let scoutsChanged = false;

	// 2. Thieves reaching the hive: deposit stolen canisters and retire back into the hive.
	const remaining: Scout[] = [];
	let bankedNow = 0;
	for (const s of scouts) {
		if (!s.thief || !scoutUp(s)) {
			remaining.push(s);
			continue;
		}
		if (
			s.thief.phase === 'flee' &&
			s.thief.carries &&
			(inHive(hiveKit.at, s.position) || fromHive(hiveKit.at, s.position) <= HANGAR_RAID.bankDist)
		) {
			run = depositIntoHive(run, rules);
			bankedNow++;
			scoutsChanged = true;
			continue;
		}
		if (s.thief.phase === 'leave' && fromHive(hiveKit.at, s.position) < HIVE.reach) {
			scoutsChanged = true;
			continue;
		}
		remaining.push(s);
	}
	if (scoutsChanged) {
		scouts = remaining;
		run = { ...run, scouts };
	}
	if (bankedNow > 0 && h.raid) {
		h = { ...h, raid: { ...h.raid, banked: h.raid.banked + bankedNow } };
		out = withTold(out, { x: hiveKit.at.x, y: 1, z: hiveKit.at.z }, { banked: bankedNow });
	}

	// 3. Active raid progression.
	if (h.raid) {
		let raid: HangarRaid = h.raid;
		const bench = benchAt(kit.at);
		const nose = jetStand(kit.at);
		const live = scouts.filter((s) => s.thief && scoutUp(s));

		if (raid.phase === 'warn') {
			const atDoor = live.some(
				(s) => s.thief?.phase === 'approach' && apart(s.position, doorAt) <= HANGAR_RAID.doorReach
			);
			if (run.clock >= raid.breachAt && atDoor) {
				raid = { ...raid, phase: 'breach' };
				h = { ...h, raid, doorSmashedAt: run.clock };
				scouts = scouts.map((s) =>
					s.thief?.phase === 'approach' && scoutUp(s)
						? { ...s, thief: { phase: 'breach' }, mind: { ...s.mind, way: [], thinkMs: 0 } }
						: s
				);
				run = { ...run, scouts };
				out = withTold(out, doorAt, { breached: true });
			}
		} else {
			// Breach phase: steal one canister each, or damage parked jet by at most one stage if nothing left.
			let pile = h.pile ?? 0;
			let damagedJet = !!raid.damagedJet;
			let stolenNow = 0;
			let jetHitNow = false;
			const nextScouts = scouts.map((s): Scout => {
				if (!s.thief || s.thief.phase !== 'breach' || !scoutUp(s)) return s;
				// If it is fighting a player, it does not steal on the same tick.
				if (s.alert.state === 'spotted') return s;
				if (Math.floor(pile / CELLS.cell + 1e-6) >= 1) {
					if (apart(s.position, bench) <= HANGAR_RAID.grabReach) {
						const workMs = (s.thief.workMs ?? 0) + STEP_MS;
						if (workMs >= HANGAR_RAID.grabMs) {
							pile = Math.max(0, pile - CELLS.cell);
							stolenNow++;
							return {
								...s,
								thief: { phase: 'flee', carries: true },
								mind: { ...s.mind, way: [], thinkMs: 0 }
							};
						}
						return { ...s, thief: { ...s.thief, workMs } };
					}
					return s;
				}
				// Nothing left to steal: damage an empty parked jet once per visit at most, never below stage 0.
				if (!damagedJet && jetAtRisk(h)) {
					if (apart(s.position, nose) <= HANGAR_RAID.jetReach) {
						const workMs = (s.thief.workMs ?? 0) + STEP_MS;
						if (workMs >= HANGAR_RAID.jetMs) {
							damagedJet = true;
							jetHitNow = true;
							return {
								...s,
								thief: { phase: 'leave' },
								mind: { ...s.mind, way: [], thinkMs: 0 }
							};
						}
						return { ...s, thief: { ...s.thief, workMs } };
					}
					return s;
				}
				// Nothing left to steal and jet already hit (or absent / stage 0): head back to the hive.
				return { ...s, thief: { phase: 'leave' }, mind: { ...s.mind, way: [], thinkMs: 0 } };
			});
			if (nextScouts.some((s, k) => s !== scouts[k])) {
				scouts = nextScouts;
				run = { ...run, scouts };
			}
			if (stolenNow > 0) {
				raid = { ...raid, stolen: raid.stolen + stolenNow };
				h = { ...h, pile, raid };
				out = withTold(out, bench, { stolen: true });
			}
			if (jetHitNow) {
				const stage = Math.max(0, h.stage - 1);
				raid = { ...raid, damagedJet: true };
				const lowered: AlphaHangar = {
					...(stage < ALPHA_HANGAR.stages.length ? clearHangarFields(h, 'jet') : h),
					stage,
					paid: 0,
					stageAt: run.clock,
					raid
				};
				h = lowered;
				out = withTold(out, jetMid(kit.at), { jetDamaged: true });
			}
		}

		// End the raid once no live thieves remain (or safety ceiling expires).
		const stillUp = scouts.filter((s) => s.thief && scoutUp(s));
		const expired = run.clock - raid.startedAt >= HANGAR_RAID.maxRaidMs;
		if (stillUp.length === 0 || expired) {
			if (expired && stillUp.length > 0) {
				scouts = scouts.filter((s) => !s.thief || !scoutUp(s));
				run = { ...run, scouts };
			}
			h = clearHangarFields(h, 'raid');
			if (stillUp.length === 0 && raid.stolen === 0 && !raid.damagedJet) {
				out = withTold(out, doorAt, { defended: true });
			}
		}
		if (h !== run.alphaHangar) run = { ...run, alphaHangar: h };
		return run === out.run ? out : { ...out, run };
	}

	// 4. Calm between raids: reset smashed doors on a new wave, and clean up sunk dead thieves.
	const waves = run.waves;
	if (
		waves &&
		h.doorSmashedAt !== undefined &&
		h.raidedWave !== undefined &&
		waves.index > h.raidedWave
	) {
		h = clearHangarFields(h, 'doorSmashedAt');
	}
	if (scouts.some((s) => s.thief && !scoutUp(s) && s.fell && !s.thief.carries)) {
		scouts = scouts.filter((s) => !(s.thief && !scoutUp(s) && s.fell && !s.thief.carries));
		run = { ...run, scouts };
	}

	// 5. Check whether a new raid should start: cloth off, once per wave, worth taking, unguarded.
	const players = alivePlayers(run);
	const uncovered = h.uncoveredAt !== undefined && run.clock >= h.uncoveredAt + kit.tuning.clothMs;
	const waveOpen = !!waves && !waves.over && !waves.quit && waves.phase !== 'won';
	const eligible =
		uncovered &&
		waveOpen &&
		h.raidedWave !== waves.index &&
		pileCans(h) >= HANGAR_RAID.minCans &&
		players.length > 0 &&
		players.every((p) => apart(p, kit.at) >= HANGAR_RAID.away);

	if (eligible) {
		const unguardedMs = (h.unguardedMs ?? 0) + STEP_MS;
		if (unguardedMs >= HANGAR_RAID.unguardedMs) {
			const party = spawnThieves(run, rules);
			const raid: HangarRaid = {
				wave: waves.index,
				phase: 'warn',
				startedAt: run.clock,
				breachAt: run.clock + HANGAR_RAID.warnMs,
				stolen: 0,
				banked: 0
			};
			h = {
				...clearHangarFields(h, 'unguardedMs', 'doorSmashedAt'),
				raidedWave: waves.index,
				raid
			};
			run = { ...run, alphaHangar: h, scouts: [...scouts, ...party] };
			return withTold({ ...out, run }, doorAt, { raidWarn: true });
		}
		h = { ...h, unguardedMs };
	} else if (h.unguardedMs !== undefined) {
		h = clearHangarFields(h, 'unguardedMs');
	}

	if (h !== run.alphaHangar) run = { ...run, alphaHangar: h };
	return run === out.run ? out : { ...out, run };
}
