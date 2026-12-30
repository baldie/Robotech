// Core weapon events (#3747) across every armed Earth Invid: Soldier, Shock
// Trooper, Enforcer (chin discs + shoulder beam) and both Royal Command
// Battloids (pink & green), plus charge cancellation (#3586, death, MIA).
import { describe, expect, it } from 'vitest';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/hands.checks';
import { createRun, stepRun, type Run, type RunRules, type RunStep } from '../run';
import { ENFORCER, enforcerAt, LIGHTS_MS } from './enforcer';
import { begin, patches, patchOf, rulesFor, world } from './flowers.checks';
import { DISCS } from './invidDiscs';
import { invidWeaponEvents, type InvidWeaponEvent } from './invidWeaponEvents';
import { ROYAL, royalAt, type RoyalHue } from './royal';
import { scoutAt, type Scout } from './scout';
import { apart, at } from './scout.checks';
import { SOLDIER, soldierAt, soldierGround } from './soldier';
import { TROOPER, trooperAt } from './trooper';

// The pilot stands by a plant, which shelters them as standard (#3733): off, so the Invid shoot.
const RULES = rulesFor('&bigger=waves&flowershelter=off');
const SHELTER_ON = rulesFor('&bigger=waves');
const STILL = hands();

const { x: X, z: Z } = patchOf('street');
const ground = soldierGround(world.layout, world.world);
const way = (a: number, by: number, y = 0) => at(X + Math.sin(a) * by, Z + Math.cos(a) * by, y);
const A =
	Array.from({ length: 48 }, (_, k) => (k / 48) * 2 * Math.PI).find((a) => {
		const [from, to] = [way(a, 11), way(a + Math.PI, 3)];
		return [from, to].every((p) => apart(ground.free(p), p) < 0.01);
	}) ?? 0;

function makeInvid(
	kind: 'soldier' | 'trooper' | 'enforcer' | RoyalHue,
	from: ReturnType<typeof at>,
	p: ReturnType<typeof at>,
	id = 50
): Scout {
	const yaw = Math.atan2(p.x - from.x, p.z - from.z);
	let s: Scout;
	if (kind === 'soldier') s = soldierAt(world, from, yaw, id);
	else if (kind === 'enforcer') s = enforcerAt(world, from, yaw, id);
	else if (kind === 'trooper') {
		const t = trooperAt(world, from, yaw, id);
		const { up } = TROOPER.sunk;
		s = { ...t, trooper: { ...t.trooper!, phase: 'up', sunk: up, sunkBefore: up } };
	} else {
		const r = royalAt(world, from, yaw, id, 2.2, kind);
		s = {
			...r,
			royal: {
				...r.royal!,
				roused: { ms: 5000, quietMs: 0 },
				rest: { point: 0, gun: 0, pods: 60_000 }
			}
		};
	}
	return { ...s, alert: { ...s.alert, state: 'spotted', sees: true, at: p, seeMs: 900 } };
}

function setup(r: RunRules, pilotAt: ReturnType<typeof at>, scouts: readonly Scout[]): Run {
	const run = placePilot({ ...begin(r), clock: 400_000 }, r, pilotAt, A);
	return { ...run, scouts, flowers: { torn: patches.map(() => null) } };
}

function play(run: Run, seconds: number, r = RULES): { run: Run; steps: RunStep[] } {
	const steps: RunStep[] = [];
	for (let t = 0; t < seconds * 60 && !run.death.mia; t++) {
		const step = stepRun(run, STILL, r);
		steps.push(step);
		run = step.run;
	}
	return { run, steps };
}

const weaponEvents = (steps: readonly RunStep[]): InvidWeaponEvent[] =>
	steps.flatMap((s) => s.invidWeapons ?? []);

describe('Invid weapon core events (#3747)', () => {
	const pilotAt = way(A + Math.PI, 3);

	it('emits charge then fire (no cancel) for Soldier forearm laser', () => {
		const soldier = makeInvid('soldier', way(A, 8), pilotAt, 51);
		const { steps } = play(setup(RULES, pilotAt, [soldier]), 4);
		const evs = weaponEvents(steps);
		const charge = evs.find((e) => e.kind === 'charge' && e.weapon === 'soldierLaser');
		const fire = evs.find((e) => e.kind === 'fire' && e.weapon === 'soldierLaser');
		expect(charge).toMatchObject({
			who: 'soldier',
			weapon: 'soldierLaser',
			chargeMs: SOLDIER.laser.aimMs
		});
		expect(fire).toMatchObject({ who: 'soldier', weapon: 'soldierLaser', burst: false });
		expect(evs.filter((e) => e.kind === 'cancel')).toHaveLength(0);
	});

	it('emits charge then burst fire events for Shock Trooper plasma discs', () => {
		const trooper = makeInvid('trooper', way(A, 11), pilotAt, 52);
		const { steps } = play(setup(RULES, pilotAt, [trooper]), 4);
		const evs = weaponEvents(steps);
		const charge = evs.find((e) => e.kind === 'charge' && e.weapon === 'trooperDiscs');
		const fires = evs.filter((e) => e.kind === 'fire' && e.weapon === 'trooperDiscs');
		expect(charge).toMatchObject({
			who: 'shockTrooper',
			weapon: 'trooperDiscs',
			chargeMs: DISCS.warnMs
		});
		expect(fires.length).toBeGreaterThanOrEqual(1);
		expect(fires.every((f) => f.kind === 'fire' && f.burst)).toBe(true);
		expect(evs.filter((e) => e.kind === 'cancel')).toHaveLength(0);
	});

	it.each(['pink', 'green'] as const)(
		'emits charge then fire for %s Royal Command big arm gun, suppressing actuator warns for gun',
		(hue) => {
			const royal = makeInvid(hue, way(A, 16), pilotAt, 53);
			const { steps } = play(setup(RULES, pilotAt, [royal]), 4);
			const evs = weaponEvents(steps);
			const charge = evs.find((e) => e.kind === 'charge' && e.weapon === 'royalGun');
			const fire = evs.find((e) => e.kind === 'fire' && e.weapon === 'royalGun');
			expect(charge).toMatchObject({
				who: 'royalCommand',
				weapon: 'royalGun',
				chargeMs: ROYAL.gun.warnMs
			});
			expect(fire).toMatchObject({ who: 'royalCommand', weapon: 'royalGun', burst: false });
			// Big arm gun charge must not also emit mechanical pod-open warns.
			expect(steps.flatMap((s) => s.scouts?.warns ?? [])).toHaveLength(0);
		}
	);

	it('keeps step.scouts.warns for Royal Command back missile pods without emitting laser charge/fire', () => {
		const royal = makeInvid('green', way(A, 28), pilotAt, 54);
		const podsOnly: Scout = {
			...royal,
			royal: { ...royal.royal!, rest: { point: 0, gun: 60_000, pods: 0 } }
		};
		const { steps } = play(setup(RULES, pilotAt, [podsOnly]), 5);
		expect(steps.some((s) => (s.scouts?.warns?.length ?? 0) > 0)).toBe(true);
		expect(steps.some((s) => (s.scouts?.launches?.length ?? 0) > 0)).toBe(true);
		expect(weaponEvents(steps)).toHaveLength(0);
	});

	it('emits charge then burst fire for Enforcer chin discs, and charge then fire for Enforcer shoulder beam', () => {
		// Chin discs at close range (< ENFORCER.chin.reach = 13 m).
		const closeEnforcer = makeInvid('enforcer', way(A, 8), pilotAt, 55);
		const chin = play(setup(RULES, pilotAt, [closeEnforcer]), 4);
		const chinEvs = weaponEvents(chin.steps);
		expect(chinEvs.find((e) => e.kind === 'charge' && e.weapon === 'enforcerChin')).toMatchObject({
			who: 'enforcer',
			weapon: 'enforcerChin',
			chargeMs: DISCS.warnMs
		});
		const chinFires = chinEvs.filter((e) => e.kind === 'fire' && e.weapon === 'enforcerChin');
		expect(chinFires.length).toBeGreaterThanOrEqual(1);
		expect(chinFires.every((f) => f.kind === 'fire' && f.burst)).toBe(true);

		// Shoulder beam via state transition: walk -> lights (2100 ms) -> beam.
		const farEnforcer = makeInvid('enforcer', way(A, 24), pilotAt, 56);
		const chargingBeam: Scout = {
			...farEnforcer,
			enforcer: { ...farEnforcer.enforcer!, phase: 'lights', ms: LIGHTS_MS - 30, aim: pilotAt }
		};
		const { steps: beamSteps } = play(setup(RULES, pilotAt, [chargingBeam]), 0.5);
		const startEvs = invidWeaponEvents([farEnforcer], [chargingBeam], []);
		expect(startEvs).toEqual([
			expect.objectContaining({
				kind: 'charge',
				who: 'enforcer',
				weapon: 'enforcerBeam',
				chargeMs: LIGHTS_MS
			})
		]);
		const beamFire = weaponEvents(beamSteps).find(
			(e) => e.kind === 'fire' && e.weapon === 'enforcerBeam'
		);
		expect(beamFire).toMatchObject({ who: 'enforcer', weapon: 'enforcerBeam', burst: false });
	});

	it('emits cancel when a charging shot is called off by Flower of Life (#3586) or death', () => {
		// Soldier charging, then blocked by a Flower of Life on the next step.
		const soldier = makeInvid('soldier', way(A, 8), way(A + Math.PI, 0.9), 57);
		const aiming: Scout = {
			...soldier,
			soldier: { ...soldier.soldier!, laser: { phase: 'aim', ms: 300, at: way(A + Math.PI, 0.9) } }
		};
		const run = setup(SHELTER_ON, way(A + Math.PI, 0.9), [aiming]);
		// Ensure patch K is ripe (not torn).
		const step = stepRun(run, STILL, SHELTER_ON);
		expect(step.invidWeapons).toEqual([
			expect.objectContaining({ kind: 'cancel', weapon: 'soldierLaser', id: 57 })
		]);

		// Enforcer killed mid-charge -> emits cancel.
		const enforcer = makeInvid('enforcer', way(A, 24), pilotAt, 58);
		const charging: Scout = {
			...enforcer,
			enforcer: { ...enforcer.enforcer!, phase: 'lights', ms: 1200, aim: pilotAt }
		};
		const dead: Scout = { ...charging, health: { ...charging.health, left: 0 }, fell: true };
		expect(invidWeaponEvents([charging], [dead], [])).toEqual([
			expect.objectContaining({ kind: 'cancel', weapon: 'enforcerBeam', id: 58 })
		]);

		// Enforcer killed while its continuous beam is active -> emits cancel.
		const beaming: Scout = {
			...enforcer,
			enforcer: { ...enforcer.enforcer!, phase: 'beam', ms: 500, aim: pilotAt }
		};
		const deadBeaming: Scout = { ...beaming, health: { ...beaming.health, left: 0 }, fell: true };
		expect(invidWeaponEvents([beaming], [deadBeaming], [])).toEqual([
			expect.objectContaining({ kind: 'cancel', weapon: 'enforcerBeam', id: 58 })
		]);
		expect(ENFORCER.beam.beamMs).toBeGreaterThan(0);
	});

	it('emits nothing for plain Invid Scouts (melee only) or outside Earth', () => {
		const scout = scoutAt(world, way(A, 8), 0, 59);
		expect(invidWeaponEvents([scout], [scout], [])).toHaveLength(0);
		const { scouts: _scouts, ...noScouts } = RULES;
		void _scouts;
		const spaceRun = createRun(noScouts, 'chase');
		const spaceStep = stepRun(spaceRun, STILL, noScouts);
		expect(spaceStep.invidWeapons).toBeUndefined();
	});
});
