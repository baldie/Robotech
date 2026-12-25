/**
 * An Intruder stomps a pilot on foot at its feet (#3017), through `stepRun` on
 * the shipped city's own rules: its guns are far over their head.
 */
import { describe, expect, it } from 'vitest';
import { STAND_STILL } from '../onfoot/pilot';
import { city, hands, rules } from '../players/stepWorld.checks';
import { boxOccluders } from '../world/occlusion';
import { ankleOf, legOf, POD_WALK } from './podGait';
import { FOE_LOOKS, foeLook, foeModel } from './pods';
import {
	bossAfoot,
	CORNER,
	intruder,
	pilotAt,
	play,
	shotsIn,
	spot,
	WALKERS
} from './footStomp.checks';

describe('an Intruder stomps the pilot at its feet (#3017)', () => {
	for (const kind of WALKERS)
		it(`${kind.look ?? kind.role}: nowhere at its feet is safe, and it holds its fire to stomp`, () => {
			for (const [metres, round] of [
				[4.5, 0],
				[5.5, Math.PI / 2],
				[6, Math.PI]
			] as const) {
				const seen = play(pilotAt(intruder(kind), spot(metres, round)), 5);
				expect(seen.lostAt, `${metres} m off, ${round.toFixed(1)} rad round`).not.toBeNull();
				expect(seen.shots).toBe(0);
				// The one foot that came down is what killed them, on the step it did.
				expect(seen.stomps).toBe(1);
				expect(seen.steps.at(-1)!.events?.some((e) => e.kind === 'land')).toBe(true);
				expect(seen.run.death.mia).toMatchObject({ afoot: true });
			}
		});

	it('the boss, down on her feet, does the same', () => {
		const seen = play(pilotAt(bossAfoot(), spot(5, 2)), 5);
		expect(seen.lostAt).not.toBeNull();
		expect(seen.stomps).toBe(1);
	});

	it('misses a pilot who runs from the raised foot, and goes back to its guns', () => {
		const foe = intruder({ role: 'officer' });
		const run = { ...STAND_STILL, forward: 1, sprint: true };
		// They stand there until the foot is halfway up, then run straight out.
		const seen = play(pilotAt(foe, spot(5.5, 0)), 12, (t) =>
			hands({ foot: () => (t < 15 ? STAND_STILL : run) })
		);
		const still = play(pilotAt(foe, spot(5.5, 0)), 12);
		expect(still.lostAt).not.toBeNull();
		expect(seen.lostAt === null || seen.lostAt > still.lostAt! + 1).toBe(true);
		expect(seen.shots).toBeGreaterThan(0);
	});

	it('leaves a pilot out of its reach alone, and shoots at them as ever', () => {
		const foe = intruder({ role: 'officer' });
		const far = play(pilotAt(foe, spot(14, 0)), 5);
		expect(far.stomps).toBe(0);
		expect(far.lostAt).toBeNull();
		expect(far.shots).toBeGreaterThan(0);
		expect(play(pilotAt(foe, spot(5, 0)), 5).lostAt).not.toBeNull();
	});

	it('does not reach a pilot up out of its way, on a height beside it', () => {
		const foe = intruder({ role: 'officer' });
		const up = pilotAt(foe, { ...spot(5, 0), y: 6 });
		// Held up there, as on a ledge.
		let run = up;
		let stomps = 0;
		for (let t = 0; t < 120; t++) {
			const seen = play({ ...run, foot: up.foot }, 1 / 60);
			run = seen.run;
			stomps += seen.stomps;
		}
		expect(stomps).toBe(0);
		expect(run.death.mia).toBeNull();
		expect(play(pilotAt(foe, spot(5, 0)), 5).lostAt).not.toBeNull();
	});

	it('stands its ground while it stomps', () => {
		const seen = play(pilotAt(intruder({ role: 'officer' }), spot(5.5, Math.PI)), 5);
		expect(seen.lostAt).not.toBeNull();
		const at = seen.run.lead!.position;
		expect(Math.hypot(at.x - CORNER.x, at.z - CORNER.z)).toBeLessThan(1.5);
		expect(shotsIn(seen.steps)).toBe(0);
	});

	it('catches one who runs round and round its feet', () => {
		const seen = play(pilotAt(intruder({ role: 'officer' }), spot(5.5, 0)), 8, (_, now) => {
			// Sprinting always square across the line to its middle.
			const { x, z } = now.foot!.position;
			const facing = Math.atan2(x - CORNER.x, z - CORNER.z) + Math.PI / 2 + 0.15;
			const turn = facing - now.foot!.yaw;
			return hands({
				foot: () => ({
					...STAND_STILL,
					forward: 1,
					sprint: true,
					turn: Math.atan2(Math.sin(turn), Math.cos(turn))
				})
			});
		});
		expect(seen.lostAt).not.toBeNull();
		expect(seen.stomps).toBeGreaterThan(0);
	});

	it('is drawn: the one foot goes up over the pilot, and comes down to the street', () => {
		for (const [foe, rig] of [
			...WALKERS.map((k) => [intruder(k), FOE_LOOKS[foeModel(k, rules.pods)].rig!] as const),
			[bossAfoot(), FOE_LOOKS.miriya.rig!] as const
		]) {
			const seen = play(pilotAt(foe, spot(5, 0)), 5);
			// How high each ankle is over the street, off its turns, as the render draws them.
			const ankles = seen.steps.map(({ run }) => {
				const { legs, lift } = foeLook(run.lead!, rules.pods, POD_WALK);
				return ([0, 1] as const).map((side) => {
					const leg = legOf(rig, side);
					const [thigh, shank] = legs!.turns.slice(side * 3);
					return ankleOf(leg, thigh!, shank!).y + lift + (leg.soleY ?? 0) - leg.ankle.y;
				});
			});
			const [a, b] = [0, 1].map((side) => Math.max(...ankles.map((y) => y[side]!)));
			expect(Math.max(a!, b!), 'the foot it stomps with').toBeGreaterThan(2);
			expect(Math.min(a!, b!), 'the foot it stands on').toBeLessThan(0.5);
			// Its body low over the blow, both feet on the street (#3019).
			for (const y of ankles.at(-1)!) expect(Math.abs(y), 'both down').toBeLessThan(0.02);
			expect(seen.lostAt).not.toBeNull();
		}
	});

	it('does not stomp one it cannot see for a wall', () => {
		const foe = intruder({ role: 'officer' });
		const pilot = spot(5, 0);
		const wall = boxOccluders([
			{
				center: { x: pilot.x, y: 4, z: pilot.z - 0.8 },
				half: { x: 8, y: 8, z: 0.2 },
				orientation: { x: 0, y: 0, z: 0, w: 1 }
			}
		]);
		const walled = {
			...rules,
			roam: { ...rules.roam!, world: { ...rules.roam!.world, occluders: wall } }
		};
		const seen = play(pilotAt(foe, pilot, walled), 3, undefined, walled);
		expect(seen.stomps).toBe(0);
		expect(seen.lostAt).toBeNull();
		expect(play(pilotAt(foe, pilot), 3).lostAt).not.toBeNull();
	});

	it('`?footstomp=off` is the kill switch', () => {
		const off = city(true, '&footstomp=off');
		const foe = intruder({ role: 'officer' });
		expect(play(pilotAt(foe, spot(5, 0)), 4).lostAt).not.toBeNull();
		const seen = play(pilotAt(foe, spot(5, 0), off), 4, undefined, off);
		expect(seen.lostAt).toBeNull();
		expect(seen.stomps).toBe(0);
	});
});
