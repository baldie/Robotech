// The Invid bleed (#3236): what a Scout's record says fell where, and how a badly hurt one goes.
import { describe, expect, it } from 'vitest';
import { TIERS } from '../combat/damage';
import { STEP_MS } from '../loop';
import { PILOT } from '../onfoot/pilot';
import { BLEED, type Bled } from './bleed';
import { limps, SCOUT, scoutAt, type Scout, type ScoutStep, type ScoutWorld } from './scout';
import { apart, at, hunt, townOf } from './scout.checks';

const EAST = Math.PI / 2;
const { world: dry } = townOf(5);
const wet: ScoutWorld = { ...dry, bleeds: true };
/** Down the middle of the main street, with `left` of its health. */
const facing = (left: number = TIERS.grunt): Scout => ({
	...scoutAt(dry, { x: -60, z: 0 }, EAST),
	health: { max: TIERS.grunt, left }
});
const hurt = (s: Scout, by: number): Scout => ({
	...s,
	health: { ...s.health, left: Math.max(0, s.health.left - by) }
});
const bledIn = (steps: readonly ScoutStep[], kind: Bled['kind']) =>
	steps.flatMap((s) => (s.bled ?? []).filter((b) => b.kind === kind));

describe('an Invid that is hit (#3236)', () => {
	it('splashes once for a hit, where it stands, by how hard it was', () => {
		const well = hunt(facing(), wet, 1, null);
		const { scout, steps } = hunt(hurt(well.scout, 2), wet, 2, null);
		expect(bledIn(steps, 'splash')).toEqual([
			{ kind: 'splash', at: steps[0]!.scout.position, lost: 2 }
		]);
		expect(scout.bleed?.left).toBe(TIERS.grunt - 2);
		// Nothing before it was hit, and nothing where the Invid do not bleed.
		expect(well.steps.some((s) => s.bled)).toBe(false);
		const none = hunt(hurt(facing(), 5), dry, 6, null);
		expect(none.steps.some((s) => s.bled || s.scout.bleed)).toBe(false);
	});

	it('makes one splash of hits close together, and none of what they took is lost', () => {
		let s = hunt(facing(), wet, 0.1, null).scout;
		const steps: ScoutStep[] = [];
		for (let k = 0; k < 20; k++) {
			const went = hunt(k < 10 ? hurt(s, 0.1) : s, wet, 0.1, null);
			s = went.scout;
			steps.push(...went.steps);
		}
		const splashes = bledIn(steps, 'splash');
		expect(splashes.length).toBeGreaterThan(1);
		expect(splashes.length).toBeLessThanOrEqual(Math.ceil(1100 / BLEED.splashMs));
		expect(splashes.reduce((sum, b) => sum + b.lost!, 0)).toBeCloseTo(1);
	});

	it('lies in one pool where it went down, and bleeds no more', () => {
		const { scout, steps } = hunt(hurt(facing(), 9), wet, 3, null);
		expect(bledIn(steps, 'pool')).toEqual([{ kind: 'pool', at: scout.position }]);
		expect(bledIn(steps, 'splash').map((b) => b.lost)).toEqual([TIERS.grunt]);
		expect(steps[0]!.bled).toHaveLength(2);
		expect(steps[0]!.down).toEqual(scout.position);
	});
});

describe('an Invid badly hurt (#3236)', () => {
	it('drips all along its way, close enough to follow; one hurt a little does not', () => {
		const { scout, steps } = hunt(facing(TIERS.grunt / 2), wet, 20, null);
		const drips = bledIn(steps, 'drip');
		expect(drips.length).toBeGreaterThan(8);
		expect(drips.length).toBe(Math.floor(scout.walked / BLEED.drip));
		drips.slice(1).forEach((d, k) => {
			expect(apart(d.at, drips[k]!.at)).toBeLessThan(BLEED.drip + 0.3);
		});
		const little = hunt(facing(TIERS.grunt / 2 + 0.5), wet, 20, null);
		expect(bledIn(little.steps, 'drip')).toEqual([]);
		expect(limps(scout)).toBe(true);
		expect(limps(little.scout)).toBe(false);
	});

	it('goes slower, on its rounds and after you, and only where the Invid bleed', () => {
		const fastest = (s: Scout, w: ScoutWorld, where: ReturnType<typeof at> | null) =>
			Math.max(...hunt(s, w, 5, where).steps.map((o) => o.scout.speed));
		const far = at(60, 0);
		const { rounds, chase } = SCOUT.speed;
		const half = facing(TIERS.grunt / 2);
		expect(fastest(half, wet, null)).toBeCloseTo(rounds * BLEED.limp, 1);
		expect(fastest(half, dry, null)).toBeCloseTo(rounds, 1);
		const near = { ...far, x: -12 };
		expect(fastest(half, wet, near)).toBeLessThanOrEqual(chase * BLEED.limp + 0.01);
		expect(fastest(half, dry, near)).toBeGreaterThan(chase * 0.8);
		// Hurt a little, it is as quick as ever.
		expect(fastest(facing(5), wet, near)).toBe(fastest(facing(5), dry, near));
	});

	it('is left behind by a pilot who only jogs away (#3417)', () => {
		const { jog } = PILOT;
		const { steps } = hunt(
			facing(TIERS.grunt / 2),
			wet,
			25,
			(t) => at(-35 + jog * t, 0),
			(s) => !!s.struck
		);
		expect(steps.some((s) => s.struck)).toBe(false);
		const pace = Math.max(...steps.map((s) => apart(s.scout.position, s.scout.before.position)));
		expect((pace * 1000) / STEP_MS).toBeLessThan(SCOUT.speed.chase * BLEED.limp + 0.01);
	});
});
