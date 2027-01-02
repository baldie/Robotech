import { describe, expect, it } from 'vitest';
import { arrivalOver, createArrival } from '../arrival/arrival';
import { ceilingBreach } from '../arrival/ceiling';
import { foeVictim, stampFoes } from '../body/foes';
import { cityLayout } from '../city/layout';
import { createGraze, defaultGrazeTuning } from '../collision/graze';
import { box } from '../collision/proxy';
import { defaultShieldTuning } from '../collision/shield';
import { canRetry, DEATH } from '../death/death';
import { PODS } from '../foes/pods';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning, type FlightState } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { rotateVector } from '../math';
import { METERS } from '../meters/meters';
import { defaultMissionTuning } from '../mission/sequencer';
import { applyHit, createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { createWaves, stepWaves, WAVES } from '../waves/waves';
import { cityWorld } from '../world/city';
import { createLead, leadAlive, type Lead } from './lead';
import { roamRules, roamWorld } from './roam';
import { boulevardZ, leadRoute } from './route';
import {
	TRAIL,
	clearTrail,
	createTrail,
	crumbAt,
	crumbFade,
	crumbTime,
	dropCrumb,
	liveCrumbs,
	layWake,
	leadFlying,
	beginsWake,
	wakeLine,
	WAKE_GAPS
} from './trail';

/** Flies a straight line along x at `speed` m/s for `ms`, a crumb attempt every 1/60 s. */
function fly(trail = createTrail(), speed = 150, ms = 3000, from = 0) {
	for (let t = 0; t <= ms; t += 1000 / 60) dropCrumb(trail, (speed * t) / 1000, 40, 0, from + t);
	return trail;
}

describe('the intruder trail (#226)', () => {
	it('drops a crumb every `spacing` metres, not every frame', () => {
		const trail = fly(createTrail(), 150, 1000);
		// 150 m in a second: about one crumb per 12 m.
		expect(trail.count).toBeGreaterThanOrEqual(Math.floor(150 / TRAIL.spacing) - 1);
		expect(trail.count).toBeLessThanOrEqual(Math.ceil(150 / TRAIL.spacing) + 1);
		const a = { x: 0, y: 0, z: 0 };
		const b = { x: 0, y: 0, z: 0 };
		crumbAt(trail, 0, a);
		crumbAt(trail, 1, b);
		expect(a.x - b.x).toBeGreaterThanOrEqual(TRAIL.spacing);
	});

	it('lingers after the intruder has gone, then fades out', () => {
		const trail = fly(createTrail(), 150, 2000);
		const dropped = trail.count;
		// The intruder holds still: no new crumbs. Half the life on, all are still there.
		expect(liveCrumbs(trail, 2000 + TRAIL.lifeMs / 2 - 2000)).toBe(dropped);
		// The oldest go first; past the life of the newest, none is left.
		const later = liveCrumbs(trail, 1000 + TRAIL.lifeMs);
		expect(later).toBeGreaterThan(0);
		expect(later).toBeLessThan(dropped);
		expect(liveCrumbs(trail, 2000 + TRAIL.lifeMs)).toBe(0);
	});

	it('keeps the newest crumbs when the ring is full', () => {
		const trail = fly(createTrail(16), 150, 4000);
		expect(trail.count).toBe(16);
		expect(crumbTime(trail, 0)).toBeGreaterThan(crumbTime(trail, 15));
		const newest = { x: 0, y: 0, z: 0 };
		crumbAt(trail, 0, newest);
		expect(newest.x).toBeGreaterThan(150 * 3.9 - TRAIL.spacing);
	});

	it('fades each crumb from full to nothing over its life', () => {
		expect(crumbFade(0)).toBe(1);
		expect(crumbFade(TRAIL.lifeMs / 2)).toBeGreaterThan(0);
		expect(crumbFade(TRAIL.lifeMs / 2)).toBeLessThan(0.5);
		expect(crumbFade(TRAIL.lifeMs)).toBe(0);
	});

	it('forgets everything on a clear', () => {
		const trail = fly();
		clearTrail(trail);
		expect(trail.count).toBe(0);
		expect(liveCrumbs(trail, 0)).toBe(0);
		dropCrumb(trail, 1, 2, 3, 10);
		expect(trail.count).toBe(1);
	});
});

describe('the wake only in flight (#1475)', () => {
	const foot = (feet: 'air' | 'landing' | 'afoot' | 'lifting') =>
		({ boss: { feet } }) as unknown as Lead;
	const NOW = 0;

	it('lays no crumb on a step where the foe is grounded or walking, and lays them again after lift-off', () => {
		const trail = createTrail();
		// Seeded flight: air, descend, walk, stand, lift, air; one step is 1/60 s at 150 m/s.
		const phases = ['air', 'landing', 'afoot', 'afoot', 'lifting', 'air'] as const;
		const grounded = (feet: string) => feet === 'afoot';
		let t = NOW;
		let x = 0;
		for (const feet of phases) {
			const before = trail.count;
			const foe = foot(feet);
			for (let k = 0; k < 120; k++, t += 1000 / 60, x += 2.5) {
				const was = trail.head;
				const n = trail.count;
				layWake(trail, foe, x, 40, 0, t);
				const laid = trail.head !== was || trail.count !== n;
				expect(laid && grounded(feet)).toBe(false);
			}
			if (grounded(feet)) expect(trail.count).toBe(before);
			else expect(trail.count).toBeGreaterThan(before);
		}
	});

	it('the old crumbs fade as ever, and a take-off starts a fresh wake beside them', () => {
		const trail = createTrail();
		for (let k = 0; k < 60; k++) layWake(trail, foot('air'), k * 2.5, 40, 0, k * 16);
		const flown = trail.count;
		const lastOld = crumbTime(trail, 0);
		layWake(trail, foot('afoot'), 500, 0, 0, 1000);
		expect(trail.laying).toBe(false);
		expect(trail.count).toBe(flown);
		expect(liveCrumbs(trail, 2000)).toBe(flown);
		layWake(trail, foot('air'), 900, 40, 0, 3000);
		layWake(trail, foot('air'), 920, 40, 0, 3016);
		// The first flight's crumbs, laid 0-944 ms, keep fading by time after the take-off.
		expect(liveCrumbs(trail, 3100)).toBe(flown + 2);
		expect(liveCrumbs(trail, lastOld + TRAIL.lifeMs - 1)).toBe(3);
		expect(liveCrumbs(trail, lastOld + TRAIL.lifeMs)).toBe(2);
		// The view reads: asking how many are alive lets nothing go.
		expect(trail.count).toBe(flown + 2);
		// The new wake is its own: its oldest crumb begins it, so the ribbon breaks there.
		expect(beginsWake(trail, 0)).toBe(false);
		expect(beginsWake(trail, 1)).toBe(true);
		expect(beginsWake(trail, 2)).toBe(false);
	});

	it('the ribbon breaks between two flights: no strip joins them', () => {
		const trail = createTrail();
		for (let k = 0; k < 3; k++) layWake(trail, foot('air'), k * 20, 40, 0, k * 100);
		layWake(trail, foot('afoot'), 60, 0, 0, 300);
		for (let k = 0; k < 2; k++) layWake(trail, foot('air'), 200 + k * 20, 40, 0, 400 + k * 100);
		const line = new Float64Array((trail.capacity + 1 + 2 * WAKE_GAPS) * 4);
		const n = wakeLine(trail, { x: 230, y: 40, z: 0 }, 600, line);
		// Head, two new crumbs, a hidden bridge of two points, three old crumbs.
		expect(n).toBe(1 + 2 + 2 + 3);
		const fade = (i: number) => line[i * 4 + 3]!;
		const x = (i: number) => line[i * 4]!;
		expect(fade(2)).toBeGreaterThan(0);
		// The bridge sits on the ends it joins and shows nothing: no ribbon across the gap.
		expect([x(3), fade(3)]).toEqual([x(2), 0]);
		expect([x(4), fade(4)]).toEqual([x(5), 0]);
		expect(x(5)).toBe(40);
		expect(fade(5)).toBeGreaterThan(0);
	});

	it('the wake runs on through the descent and stops at touchdown', () => {
		expect(leadFlying(foot('landing'))).toBe(true);
		expect(leadFlying(foot('lifting'))).toBe(true);
		expect(leadFlying(foot('afoot'))).toBe(false);
		expect(leadFlying({ drop: { stage: 'down' } } as unknown as Lead)).toBe(true);
	});

	it('a walker on its legs does not fly; a hovering one does; a raid’s landed hold does not', () => {
		expect(leadFlying({} as Lead)).toBe(true);
		expect(leadFlying({ walker: { hovering: false } } as unknown as Lead)).toBe(false);
		expect(leadFlying({ walker: { hovering: true } } as unknown as Lead)).toBe(true);
		expect(leadFlying({ drop: { stage: 'landed' } } as unknown as Lead)).toBe(false);
		expect(leadFlying({ drop: { stage: 'lift' } } as unknown as Lead)).toBe(true);
		// A hop is its legs, not flight; off its legs, flying to join the grid, it flies.
		const hop = { grounded: false, hovering: false };
		expect(leadFlying({ walker: hop } as unknown as Lead)).toBe(false);
		expect(leadFlying({ walker: { ...hop, aloft: true } } as unknown as Lead)).toBe(true);
		expect(leadFlying({ walker: { grounded: true, aloft: true } } as unknown as Lead)).toBe(false);
	});
});

describe('wake across MIA and retry (#2095)', () => {
	function steerToward(craft: FlightState, to: { x: number; y: number; z: number }): InputIntent {
		const fwd = rotateVector(craft.orientation, { x: 0, y: 0, z: 1 });
		const right = rotateVector(craft.orientation, { x: 1, y: 0, z: 0 });
		const up = rotateVector(craft.orientation, { x: 0, y: 1, z: 0 });
		const dx = to.x - craft.position.x;
		const dy = to.y - craft.position.y;
		const dz = to.z - craft.position.z;
		const len = Math.hypot(dx, dy, dz) || 1;
		const ux = dx / len;
		const uy = dy / len;
		const uz = dz / len;
		const side = ux * right.x + uy * right.y + uz * right.z;
		const lift = ux * up.x + uy * up.y + uz * up.z;
		const ahead = ux * fwd.x + uy * fwd.y + uz * fwd.z;
		const clamp = (v: number) => Math.max(-1, Math.min(1, v));
		return {
			pitch: clamp(lift * 3),
			yaw: clamp((ahead < 0 && Math.abs(side) < 0.2 ? 1 : side) * 3),
			roll: 0,
			throttle: 0.5,
			boost: false
		};
	}

	let cachedRules: RunRules | null = null;
	function shippedCityRules(): RunRules {
		if (cachedRules) return cachedRules;
		const layout = cityLayout(7);
		const breach = ceilingBreach(layout);
		const floor = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
		const graze = createGraze([floor], defaultGrazeTuning);
		cachedRules = {
			fly: createArcadeModel(defaultTuning),
			hull: { sealed: graze, open: graze },
			flight: { ...defaultTuning },
			graze: { ...defaultGrazeTuning },
			shield: { ...defaultShieldTuning },
			death: DEATH,
			meters: METERS,
			pods: PODS,
			mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
			intro: null,
			gravity: { ...defaultGravity },
			arrival: breach,
			lead: leadRoute(breach, boulevardZ(layout, breach)),
			roam: roamRules(roamWorld(layout, cityWorld(layout))),
			guardian: {
				tuning: { ...defaultGuardianTuning },
				ground: [floor],
				step: stepGuardian,
				aim: gunAim
			},
			missiles: true,
			waves: WAVES
		};
		return cachedRules;
	}

	function stepWakeAsMain(trail: ReturnType<typeof createTrail>, run: Pick<Run, 'lead' | 'clock'>) {
		const waking = leadAlive(run.lead) ? run.lead : null;
		if (waking)
			layWake(trail, waking, waking.position.x, waking.position.y, waking.position.z, run.clock);
		else clearTrail(trail);
	}

	function playToMiaWithWake() {
		const r = shippedCityRules();
		const trail = createTrail();
		let run = createRun(r, 'arrival', 150);
		let crashing = false;
		const input: RunInput = {
			launch: () => false,
			intent: () => {
				if (crashing) return { pitch: -1, yaw: 0, roll: 0, throttle: 1, boost: true };
				if (!arrivalOver(run.arrival) || !leadAlive(run.lead))
					return { pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false };
				// Keep altitude over the street on the way to the pod.
				const aim = { ...run.lead.position, y: Math.max(run.lead.position.y, 80) };
				return steerToward(run.craft, aim);
			},
			missile: () => false
		};

		// Play through wave 1 into wave 2's flying entry, then crash to MIA once the wake has crumbs.
		for (let i = 0; i < 60 * 90 && !canRetry(run.death, run.clock, DEATH); i++) {
			if (!crashing && (run.waves?.index ?? 0) >= 1 && trail.count >= 12 && leadAlive(run.lead)) {
				crashing = true;
			}
			run = stepRun(run, input, r).run;
			// Wave 1's pod is brought down outright: what this is about is the wake, not who can hit it (#4532).
			if (i === 620 && !run.waves?.index)
				run = applyHit(run, { victim: foeVictim(run, 0), damage: 1000 }, r).run;
			stepWakeAsMain(trail, run);
		}
		expect(run.death.mia).not.toBeNull();
		expect(canRetry(run.death, run.clock, DEATH)).toBe(true);
		expect(leadAlive(run.lead)).toBe(true);
		expect(trail.count).toBeGreaterThanOrEqual(12);
		return { r, run, trail };
	}

	it('leaves no wake from the dead run hanging over the city after MIA and retry with a walking lead', () => {
		const { r, run, trail } = playToMiaWithWake();
		const oldClock = run.clock;

		// Player presses retry: `reset(true)` starts a new arrival run at clock 0 with a live walking wave-1 lead.
		let retry = createRun(r, 'arrival', 150, run.draw ?? 0);
		expect(retry.clock).toBe(0);
		expect(leadAlive(retry.lead)).toBe(true);

		// Even before the first new tick, clock 0 must not count future-stamped crumbs from the dead run as live.
		expect(liveCrumbs(trail, retry.clock)).toBe(0);

		const calm: RunInput = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false })
		};
		retry = stepRun(retry, calm, r).run;
		stepWakeAsMain(trail, retry);
		expect(liveCrumbs(trail, retry.clock)).toBe(0);
		expect(trail.count).toBe(0);
		// Nor can old crumbs pop back in when the new run's clock later reaches the dead run's time.
		expect(liveCrumbs(trail, oldClock)).toBe(0);
	});

	it('does not join a flying lead on retry onto the dead run’s wake', () => {
		const { r, run, trail } = playToMiaWithWake();
		let retry = createRun(r, 'arrival', 150, run.draw ?? 0);
		const calm: RunInput = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false })
		};
		retry = stepRun(retry, calm, r).run;
		// When the new run's lead is airborne (e.g. awalker aloft to join the grid), its first crumb starts clean.
		const aloftLead: Lead = {
			...retry.lead!,
			walker: { ...retry.lead!.walker!, aloft: true, grounded: false }
		};
		stepWakeAsMain(trail, { lead: aloftLead, clock: retry.clock });
		expect(liveCrumbs(trail, retry.clock)).toBe(1);
		const line = new Float64Array((trail.capacity + 1 + 2 * WAKE_GAPS) * 4);
		const n = wakeLine(trail, aloftLead.position, retry.clock, line);
		expect(n).toBe(2);
	});

	it('breaks the wake when a fallen flying lead hands on to a flying escort in the same wave', () => {
		const r = shippedCityRules();
		const base = createLead(r.lead!, createArrival(r.arrival!, 150).arrival);
		const flyer = (x: number, z: number, role: 'boss' | 'armour'): Lead => ({
			...base,
			role,
			position: { x, y: 120, z },
			before: { x, y: 120, z }
		});
		let holder = stampFoes({
			lead: flyer(0, 0, 'boss'),
			waves: { ...createWaves(WAVES), index: 2, escorts: [flyer(600, 400, 'armour')] }
		});
		const trail = createTrail();
		for (let k = 0; k < 5; k++) {
			const moved: Lead = { ...holder.lead!, position: { x: k * 20, y: 120, z: 0 } };
			holder = { ...holder, lead: moved };
			stepWakeAsMain(trail, { lead: holder.lead, clock: 10_000 + k * 100 });
		}
		expect(trail.count).toBe(5);
		// Lead goes down while the flying Rau escort is engaged: stepWaves promotes the escort on the same step.
		const downed: Lead = { ...holder.lead!, health: { ...holder.lead!.health, left: 0 } };
		const promoted = stepWaves(holder.waves, downed, r.arrival!, 16.67, WAVES);
		expect(leadAlive(promoted.lead)).toBe(true);
		expect(promoted.lead!.id).not.toBe(downed.id);
		stepWakeAsMain(trail, { lead: promoted.lead, clock: 10_600 });

		expect(beginsWake(trail, 0)).toBe(true);
		const line = new Float64Array((trail.capacity + 1 + 2 * WAKE_GAPS) * 4);
		const n = wakeLine(trail, promoted.lead!.position, 10_600, line);
		// Head + 1 escort crumb + 2 hidden bridge points (fade 0) + 5 fading boss crumbs: no visible strip joins them.
		expect(n).toBe(1 + 1 + 2 + 5);
		expect(line[2 * 4 + 3]).toBe(0);
		expect(line[3 * 4 + 3]).toBe(0);
	});
});
