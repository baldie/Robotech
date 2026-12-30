// Flowers of Life pink hallucination spell (#3713): grace period, 172 s sim-clock
// escalation to lethal peak, progressive escape difficulty, depth-scaled recovery,
// combat disabling and restoration, shelter-zone coverage, overlapping patches,
// reduced-motion visual uniforms, and multiplayer per-player isolation.
import { describe, expect, it } from 'vitest';
import { createArmour } from '../drive/armour';
import { BOOT_DROP } from '../drive/bootDrop';
import { STEP_MS } from '../loop';
import { STAND_STILL, type FootIntent } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { go, hands, kinds, two } from '../players/stepWorld.checks';
import { armoured } from './armourJump.checks';
import { mineNow, stepRun, type Run, type RunInput, type RunRules } from '../run';
import {
	FLOWERS,
	flowerShelterDistance,
	inFlowerShelter,
	PATCH,
	shelterOf,
	type Patch
} from './flowers';
import { begin, bikeBeside, last, patches, play, rules, STAND, tapped } from './flowers.checks';
import {
	HALLUCINATION,
	hallucinationDisarms,
	hallucinationMove,
	pickHallucinationShow,
	recoveryDurationMs,
	stepHallucination,
	type HallucinationState
} from './hallucination';
import { hallucinationUniforms } from './hallucinationLook';
import { scoutAt, scoutUp } from './scout';
import { at, townOf } from './scout.checks';

const walk = (over: Partial<FootIntent> = {}): RunInput =>
	hands({ foot: () => ({ ...STAND_STILL, forward: 1, ...over }) });
const WALK = walk();
/** Jump held, for a Cyclone's back thrusters. */
const JUMP = walk({ forward: 0, jump: true, up: true });
const SHOOT = hands({ shoot: () => true });

const [street] = patches as [Patch, ...Patch[]];
const center = at(street.x, street.z);

/** Pilot standing at `pos`, facing `yaw`, with no Scouts around. */
const pilotAt = (pos: { x: number; y?: number; z: number }, yaw = 0, r = rules): Run => ({
	...placePilot(begin(r), r, at(pos.x, pos.z, pos.y ?? 0), yaw),
	scouts: []
});

/** Pilot placed in the middle of the street patch, already `elapsedMs` into the trapped spell. */
const trappedAt = (elapsedMs: number, pos = center, r = rules): Run => {
	const depth = Math.min(1, Math.max(0, elapsedMs / HALLUCINATION.durationMs));
	const hallucination: HallucinationState = {
		phase: 'trapped',
		elapsedMs,
		depth,
		recoveryMs: 0,
		visual: depth,
		impairment: 0
	};
	return { ...pilotAt(pos, 0, r), hallucination };
};

const speedOf = (run: Run) => {
	const { vx, vz } = run.drive ?? run.foot!;
	return Math.hypot(vx, vz);
};

describe('Flowers of Life hallucination (#3713)', () => {
	it('runs on a single 172-second sim-clock duration', () => {
		expect(HALLUCINATION.durationMs).toBe(172_000);
	});

	it('allows a quick crossing without starting the spell or disabling combat', () => {
		const start = pilotAt(at(street.x, street.z - 3), 0);
		const steps = play(start, 4000, WALK);
		expect(steps.some((s) => s.hallucination?.started)).toBe(false);
		expect(steps.some((s) => s.run.hallucination?.phase === 'trapped')).toBe(false);
		expect(steps.some((s) => hallucinationDisarms(s.run.hallucination))).toBe(false);
		const end = last(steps);
		expect(end.death.mia).toBeNull();
		expect(end.hallucination).toBeUndefined();
	});

	it('starts the spell once after the short grace period when lingering in a patch', () => {
		const start = pilotAt(center);
		const beforeGrace = play(start, HALLUCINATION.graceMs - 200, STAND);
		expect(beforeGrace.some((s) => s.hallucination?.started)).toBe(false);
		expect(last(beforeGrace).hallucination?.phase).toBe('grace');
		expect(last(beforeGrace).hallucination?.visual).toBe(0);

		const pastGrace = play(start, HALLUCINATION.graceMs + 500, STAND);
		const started = pastGrace.filter((s) => s.hallucination?.started);
		expect(started).toHaveLength(1);
		const end = last(pastGrace);
		expect(end.hallucination?.phase).toBe('trapped');
		expect(end.hallucination?.elapsedMs).toBeGreaterThan(400);
		expect(end.hallucination?.visual).toBeGreaterThan(0);
	});

	it('takes hold outside the drawn vines too, as far out as the plant shelters anybody (#3733)', () => {
		const linger = (off: number) =>
			play(pilotAt(at(street.x, street.z + off)), HALLUCINATION.graceMs + 500, STAND);
		const ring = (PATCH.spread + FLOWERS.shelterRadius) / 2;
		expect(ring).toBeGreaterThan(PATCH.spread + 0.5);
		expect(linger(ring).filter((s) => s.hallucination?.started)).toHaveLength(1);
		expect(last(linger(FLOWERS.shelterRadius + 0.2)).hallucination).toBeUndefined();
	});

	it('handles overlapping patches with a single timer and no duplicate start events', () => {
		const overlapping: RunRules = {
			...rules,
			flowers: {
				...rules.flowers!,
				at: [street, { ...street, x: street.x + 1.2 }, { ...street, x: street.x + 2.4 }]
			}
		};
		// Stand in patch 0 past grace so the spell starts, then walk straight through overlapping patches 1 & 2.
		const entered = last(
			play(
				pilotAt(center, Math.PI / 2, overlapping),
				HALLUCINATION.graceMs + 400,
				STAND,
				overlapping
			)
		);
		expect(entered.hallucination?.phase).toBe('trapped');
		const beforeElapsed = entered.hallucination!.elapsedMs;
		const across = play(entered, 1500, WALK, overlapping);
		expect(across.filter((s) => s.hallucination?.started)).toHaveLength(0);
		expect(last(across).hallucination?.phase).toBe('trapped');
		expect(last(across).hallucination!.elapsedMs).toBeGreaterThan(beforeElapsed + 1400);
	});

	it('makes pushing free progressively harder as the song advances while keeping escape possible to the end', () => {
		const pushOut = (progress: number) => {
			const run = trappedAt(HALLUCINATION.durationMs * progress);
			const steps = play(run, 4000, WALK);
			const speeds = steps
				.filter((s) => s.run.hallucination?.phase === 'trapped')
				.map((s) => speedOf(s.run));
			const escaped = steps.find((s) => s.hallucination?.escaped);
			return {
				escaped: !!escaped,
				escapeStep: steps.findIndex((s) => s.hallucination?.escaped),
				peakTrappedSpeed: Math.max(0, ...speeds),
				end: last(steps)
			};
		};

		const early = pushOut(0.05);
		const mid = pushOut(0.5);
		const late = pushOut(0.95);

		expect(early.escaped).toBe(true);
		expect(mid.escaped).toBe(true);
		expect(late.escaped).toBe(true);
		expect(late.end.death.mia).toBeNull();
		// Progressively harder: slower trapped speed and longer to escape as progress climbs.
		expect(early.peakTrappedSpeed).toBeGreaterThan(mid.peakTrappedSpeed);
		expect(mid.peakTrappedSpeed).toBeGreaterThan(late.peakTrappedSpeed);
		expect(late.escapeStep).toBeGreaterThan(mid.escapeStep);
		expect(mid.escapeStep).toBeGreaterThan(early.escapeStep);
	});

	it('kills the player when still trapped at 172 s (on foot, on Cyclone, and in Cyclone armour)', () => {
		// On foot, 200 ms before the end of the 172 s track.
		const footRun = trappedAt(HALLUCINATION.durationMs - 200);
		const footSteps = play(footRun, 500, STAND);
		expect(footSteps.some((s) => s.hallucination?.peaked)).toBe(true);
		expect(footSteps.some((s) => s.death?.mia)).toBe(true);
		expect(last(footSteps).death.mia).not.toBeNull();
		expect(last(footSteps).hallucination?.visual).toBe(1);
		// Nothing blew up, so the player hears the pilot-down sound alone (#3461, #3945).
		expect(footSteps.at(-1)!.pilotDown).toEqual({ blast: false });

		// Riding Cyclone on wheels.
		const riding = tapped(bikeBeside(pilotAt(at(street.x, street.z - 20)))).run;
		const onBike: Run = {
			...riding,
			drive: { ...riding.drive!, x: street.x, y: 0, z: street.z, vx: 0, vz: 0 },
			hallucination: footRun.hallucination!
		};
		const bikeSteps = play(onBike, 500, STAND);
		expect(last(bikeSteps).death.mia).not.toBeNull();
		expect(bikeSteps.at(-1)!.pilotDown).toBeUndefined();

		// Standing in Cyclone armour (hallucination bypasses armour plating).
		const inSuit: Run = {
			...onBike,
			drive: { ...onBike.drive!, armour: { ...createArmour(), k: 1, up: true } }
		};
		const suitSteps = play(inSuit, 500, STAND);
		expect(last(suitSteps).death.mia).not.toBeNull();
		expect(suitSteps.at(-1)!.pilotDown).toBeUndefined();
	});

	it('cancels the lethal outcome when escaping even one tick before the final beat', () => {
		// Place right at the outer edge of the patch, 1 tick before 172 s, stepping out.
		const nearEdge = at(street.x, street.z + FLOWERS.shelterRadius - 0.02);
		const run = trappedAt(HALLUCINATION.durationMs - STEP_MS, nearEdge);
		const out = stepRun(
			{
				...run,
				foot: { ...run.foot!, position: at(street.x, street.z + FLOWERS.shelterRadius + 0.5) }
			},
			STAND,
			rules
		);
		expect(out.hallucination?.escaped).toBe(true);
		expect(out.run.death.mia).toBeNull();
		expect(out.run.hallucination?.phase).toBe('recovering');

		// Even several seconds later (while any music fade would finish), the player stays alive.
		const later = play(out.run, 5000, WALK);
		expect(last(later).death.mia).toBeNull();
	});

	it('scales recovery duration and slowdown by depth at escape and clears faster when moving away', () => {
		const outside = at(street.x, street.z + FLOWERS.shelterRadius + 0.5);
		const escapeFrom = (depth: number) => {
			const trapped: HallucinationState = {
				phase: 'trapped',
				elapsedMs: HALLUCINATION.durationMs * depth,
				depth,
				recoveryMs: 0,
				visual: depth,
				impairment: 0
			};
			return stepHallucination(trapped, patches, begin().flowers, 1000, outside, FLOWERS).state!;
		};

		const early = escapeFrom(0.15);
		const late = escapeFrom(0.9);
		expect(early.phase).toBe('recovering');
		expect(late.phase).toBe('recovering');
		expect(late.recoveryMs).toBeGreaterThan(early.recoveryMs);
		expect(late.visual).toBeGreaterThan(early.visual);
		expect(hallucinationMove(late)!.strideShare).toBeLessThan(
			hallucinationMove(early)!.strideShare
		);
		expect(recoveryDurationMs(0.9)).toBeGreaterThan(recoveryDurationMs(0.15));

		// Moving farther from the flowers clears visuals & restores speed faster than lingering nearby.
		let near = late;
		let far = late;
		const farSpot = at(street.x, street.z + FLOWERS.shelterRadius + 20);
		for (let i = 0; i < 120; i++) {
			near = stepHallucination(
				near,
				patches,
				begin().flowers,
				1000 + i * STEP_MS,
				outside,
				FLOWERS
			).state!;
			far = stepHallucination(
				far,
				patches,
				begin().flowers,
				1000 + i * STEP_MS,
				farSpot,
				FLOWERS
			).state!;
		}
		expect(far.visual).toBeLessThan(near.visual);
		expect(hallucinationMove(far)!.strideShare).toBeGreaterThan(
			hallucinationMove(near)!.strideShare
		);
	});

	it('disables combat during the spell and recovery, and re-enables it once recovery completes', () => {
		// On foot: hand blaster & mine planting blocked while recovering.
		const escapedRun = stepRun(
			{
				...trappedAt(HALLUCINATION.durationMs * 0.2),
				foot: {
					...pilotAt(at(street.x, street.z + FLOWERS.shelterRadius + 2)).foot!
				},
				mines: { held: true, set: [], next: 0 }
			},
			STAND,
			rules
		).run;
		expect(escapedRun.hallucination?.phase).toBe('recovering');
		expect(hallucinationDisarms(escapedRun.hallucination)).toBe(true);
		expect(mineNow(escapedRun, rules)).toBe(false);

		const shotWhileRecovering = stepRun(escapedRun, SHOOT, rules);
		expect(shotWhileRecovering.blaster?.shot).toBeUndefined();

		// Walk away until recovery completes; combat re-enables.
		const recoveredSteps = play(escapedRun, 8000, WALK);
		expect(recoveredSteps.some((s) => s.hallucination?.recovered)).toBe(true);
		const recovered = last(recoveredSteps);
		expect(recovered.hallucination).toBeUndefined();
		expect(hallucinationDisarms(recovered.hallucination)).toBe(false);
		expect(mineNow(recovered, rules)).toBe(true);
		const shotAfterRecovery = stepRun(recovered, SHOOT, rules);
		expect(shotAfterRecovery.blaster?.shot).toBeDefined();

		// Cyclone armour guns & missiles blocked while recovering.
		const riding = tapped(bikeBeside(pilotAt(at(street.x, street.z - 20)))).run;
		const armouredRecovering: Run = {
			...riding,
			drive: {
				...riding.drive!,
				x: street.x,
				z: street.z + FLOWERS.shelterRadius + 4,
				armour: { ...createArmour(), k: 1, up: true }
			},
			hallucination: escapedRun.hallucination!
		};
		const armourAttempt = stepRun(
			armouredRecovering,
			hands({ fire: () => true, missile: () => true }),
			rules
		);
		expect(armourAttempt.armour?.shot).toBeUndefined();
		expect(armourAttempt.armour?.launched).toBeUndefined();
	});

	it('holds a pilot who jumps straight up in Cyclone armour, at any depth', () => {
		for (const progress of [0.5, 0.95]) {
			const { hallucination } = trappedAt(HALLUCINATION.durationMs * progress);
			const run: Run = { ...armoured(rules, street.x, street.z, 0), hallucination: hallucination! };
			const steps = play(run, 2000, JUMP);
			// Up over the plant's top, where it hides nobody from the Invid...
			const top = Math.max(...steps.map((s) => s.run.drive!.y));
			expect(top).toBeGreaterThan(PATCH.tall[1] + 1);
			expect(inFlowerShelter(patches, run.flowers, 0, at(street.x, street.z, top), FLOWERS)).toBe(
				false
			);
			// ...and under its spell all the same, the clock running on.
			expect(steps.some((s) => s.hallucination?.escaped)).toBe(false);
			expect(last(steps).hallucination!.elapsedMs).toBeGreaterThan(hallucination!.elapsedMs + 1900);
		}
	});

	it('takes hold of a pilot who keeps jumping on the spot, and not of one who only passes over', () => {
		const stood = armoured(rules, street.x, street.z, 0);
		const hopped = play(stood, HALLUCINATION.graceMs + 500, JUMP);
		expect(hopped.filter((s) => s.hallucination?.started)).toHaveLength(1);

		const over = at(street.x, street.z, PATCH.tall[1] + 1);
		expect(stepHallucination(undefined, patches, stood.flowers, 0, over, FLOWERS).state).toBe(
			undefined
		);
	});

	it('lets a boot drop hurt nobody until the pilot has recovered', () => {
		expect(rules.drive!.tuning.bootDrop).toEqual(BOOT_DROP);
		const spot = { x: 270, z: 0 };
		const down = (hallucination?: HallucinationState) => {
			const stood = armoured(rules, spot.x, spot.z, Math.PI / 2, 10);
			const { world } = townOf(5);
			const run: Run = {
				...stood,
				drive: { ...stood.drive!, air: true },
				foot: { ...stood.foot!, grounded: false },
				scouts: [
					scoutAt(world, spot, -Math.PI / 2, 1),
					scoutAt(world, { x: spot.x + 3.8, z: spot.z }, -Math.PI / 2, 2)
				],
				...(hallucination ? { hallucination } : {})
			};
			const steps = play(run, 3000);
			const landed = steps.find((s) => s.armour?.landed);
			expect(landed!.armour!.landed).toBeGreaterThan(BOOT_DROP.hard);
			return landed!.run;
		};
		const free = down();
		expect(scoutUp(free.scouts![0]!)).toBe(false);
		expect(free.scouts![1]!.knocked).toBeDefined();

		const dazed = down({
			phase: 'recovering',
			elapsedMs: 0,
			depth: 0.9,
			recoveryMs: recoveryDurationMs(0.9),
			visual: 0.9,
			impairment: 1
		});
		expect(dazed.hallucination?.phase).toBe('recovering');
		for (const s of dazed.scouts!) {
			expect(s.health.left).toBe(s.health.max);
			expect(s.knocked).toBeUndefined();
		}
	});

	it('covers the exact shelter zone of untorn flowers and spares torn bare flowers', () => {
		const ripe = begin().flowers;
		const shelter = shelterOf(patches, ripe, 0, FLOWERS)!;
		for (const r of [
			0,
			0.8,
			FLOWERS.shelterRadius - 0.05,
			FLOWERS.shelterRadius + 0.05,
			FLOWERS.shelterRadius + 1
		]) {
			const p = at(street.x + r, street.z);
			expect(inFlowerShelter(patches, ripe, 0, p, FLOWERS)).toBe(shelter(p, p));
		}
		expect(flowerShelterDistance(patches, ripe, 0, center, FLOWERS)).toBe(0);
		expect(
			flowerShelterDistance(
				patches,
				ripe,
				0,
				at(street.x + FLOWERS.shelterRadius + 5, street.z),
				FLOWERS
			)
		).toBeCloseTo(5, 5);

		// A freshly torn flower is bare: neither shelters nor starts a hallucination.
		const torn = { torn: patches.map((_, k) => (k === 0 ? 1000 : null)) };
		expect(inFlowerShelter(patches, torn, 2000, center, FLOWERS)).toBe(false);
		const tornRun: Run = { ...pilotAt(center), clock: 2000, flowers: torn };
		const stood = play(tornRun, HALLUCINATION.graceMs + 2000, STAND);
		expect(last(stood).hallucination).toBeUndefined();
	});

	it('tracks each player independently in multiplayer without bleeding state across seats', () => {
		const ada = pilotAt(center);
		const ben = pilotAt(at(street.x, street.z + 30));
		const ticks = Math.ceil((HALLUCINATION.graceMs + 500) / STEP_MS);
		const { world, events } = go(two(ada, ben), ticks, { ada: STAND, ben: STAND }, rules);
		expect(world.players['ada']!.hallucination?.phase).toBe('trapped');
		expect(world.players['ben']!.hallucination).toBeUndefined();
		expect(kinds(events, 'hallucination').map((e) => e.who)).toEqual([{ player: 'ada' }]);
	});

	it('layers visual uniforms progressively and respects reduced-motion with no rapid flashes', () => {
		expect(hallucinationUniforms(0, 5000, false).active).toBe(false);
		const early = hallucinationUniforms(0.12, 10_000, false);
		const mid = hallucinationUniforms(0.55, 10_000, false);
		const late = hallucinationUniforms(0.92, 10_000, false);
		expect(early.active).toBe(true);
		expect(early.ripples).toBeGreaterThan(0);
		expect(early.afterimage).toBe(0);
		expect(early.petals).toBe(0);
		expect(early.breathe).toBe(0);

		expect(mid.afterimage).toBeGreaterThan(0);
		expect(mid.petals).toBeGreaterThan(0);
		expect(late.breathe).toBeGreaterThan(mid.breathe);
		expect(late.petals).toBeGreaterThan(mid.petals);

		// Reduced motion disables breathing warp and swimming time while preserving static pink cues.
		const reduced = hallucinationUniforms(0.92, 10_000, true);
		expect(reduced.active).toBe(true);
		expect(reduced.breathe).toBe(0);
		expect(reduced.motion).toBe(0);
		expect(reduced.timeSec).toBe(0);
		expect(reduced.ripples).toBeGreaterThan(0);
		expect(reduced.petals).toBeGreaterThan(0);
	});

	it('parses the capture-only view preview query word cleanly', () => {
		expect(pickHallucinationShow('')).toBeNull();
		expect(pickHallucinationShow('?hallucinationshow=0')).toBeNull();
		expect(pickHallucinationShow('?hallucinationshow=0.55')).toBeCloseTo(0.55);
		expect(pickHallucinationShow('?hallucinationshow=2')).toBe(1);
	});
});
