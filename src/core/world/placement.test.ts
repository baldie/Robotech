import { describe, expect, it } from 'vitest';
import { boxBounds } from './bounds';
import {
	checkSite,
	overlapDepth,
	PLACE_RULES,
	standingBox,
	yawBox,
	type Placed,
	type PlaceRule,
	type PlaceSite
} from './placement';
import { placementChecks } from './placement.checks';
import { HELD_POSES, heldPose, heldThings, itemBox } from './placers';

// The one placement validator (#971 S6): its rules on made-up cases, then
// every registered placer over a seeded sample of one city (#472). The sweep
// (placement.sweep.test.ts) runs six cities and every building.

const floor = standingBox(0, -1, 0, 40, 1, 40);
const wall = standingBox(5, 0, 0, 1, 4, 10);
const site = (items: Placed[], extra: Partial<PlaceSite> = {}): PlaceSite => ({
	name: 'test',
	items,
	ground: [floor],
	solid: [wall],
	bounds: boxBounds({ x: -20, y: 0, z: -20 }, { x: 20, y: 4, z: 20 }),
	...extra
});
const rules = (s: PlaceSite) => checkSite(s).map((v) => `${v.rule}:${v.note ?? ''}`);

/** Each rule kept, and broken: a test per rule, so a new rule cannot go untested. */
const CASES: Record<PlaceRule, { keeps: PlaceSite; breaks: PlaceSite; note: string }> = {
	grounded: {
		keeps: site([{ what: 'crate', box: standingBox(0, 0, 0, 1, 1, 1), rules: ['grounded'] }]),
		breaks: site([{ what: 'crate', box: standingBox(0, 0.3, 0, 1, 1, 1), rules: ['grounded'] }]),
		note: 'floats'
	},
	hung: {
		keeps: site([{ what: 'lamp', box: standingBox(0, 3.9, 0, 1, 0.1, 1), rules: ['hung'] }]),
		breaks: site([{ what: 'lamp', box: standingBox(0, 3.5, 0, 1, 0.1, 1), rules: ['hung'] }]),
		note: 'hangs short of the ceiling'
	},
	attached: {
		keeps: site([
			{
				what: 'sign',
				box: standingBox(4.3, 2, 0, 0.4, 1, 2),
				rules: ['attached'],
				host: [wall],
				attach: [{ x: 4.5, y: 3, z: 1 }]
			}
		]),
		breaks: site([
			{
				what: 'sign',
				box: standingBox(4.3, 3.5, 0, 0.4, 1, 2),
				rules: ['attached'],
				host: [wall],
				attach: [{ x: 4.5, y: 4.5, z: 1 }]
			}
		]),
		note: 'off its host'
	},
	noOverlap: {
		keeps: site([{ what: 'car', box: standingBox(3, 0, 0, 1.5, 1, 4), rules: ['noOverlap'] }]),
		breaks: site([{ what: 'car', box: standingBox(4, 0, 0, 1.5, 1, 4), rules: ['noOverlap'] }]),
		note: 'into a solid'
	},
	insideOpening: {
		keeps: site([
			{
				what: 'leaf',
				box: standingBox(0, 0, 0, 1, 2, 0.01),
				rules: ['insideOpening'],
				opening: standingBox(0, 0, 0, 2, 2.2, 0.1)
			}
		]),
		breaks: site([
			{
				what: 'leaf',
				box: standingBox(0.8, 0, 0, 1, 2, 0.01),
				rules: ['insideOpening'],
				opening: standingBox(0, 0, 0, 2, 2.2, 0.1)
			}
		]),
		note: 'past its opening'
	},
	insideVolume: {
		keeps: site([{ what: 'pipe', box: standingBox(0, 1, 0, 1, 1, 1), rules: ['insideVolume'] }]),
		breaks: site([
			{ what: 'pipe', box: standingBox(19.8, 1, 0, 1, 1, 1), rules: ['insideVolume'] }
		]),
		note: 'corners outside the volume'
	},
	gripped: {
		keeps: site([
			{
				what: 'kit',
				box: standingBox(0, 0.5, 0, 0.5, 0.3, 0.3),
				rules: ['gripped'],
				grip: { x: 0, y: 0.75, z: 0 }
			}
		]),
		breaks: site([
			{
				what: 'kit',
				box: standingBox(0, 0.2, 0, 0.5, 0.3, 0.3),
				rules: ['gripped'],
				grip: { x: 0, y: 0.75, z: 0 }
			}
		]),
		note: 'out of the hand'
	}
};

describe('the placement rules (#971 S6)', () => {
	it.each(PLACE_RULES)('%s: kept passes, broken fails', (rule) => {
		const c = CASES[rule];
		expect(rules(c.keeps)).toEqual([]);
		expect(rules(c.breaks)).toContain(`${rule}:${c.note}`);
	});

	it('grounded: a base sunk into its floor fails too', () => {
		const s = site([{ what: 'crate', box: standingBox(0, -0.3, 0, 1, 1, 1), rules: ['grounded'] }]);
		expect(rules(s)).toContain('grounded:sunk');
	});

	it('grounded: a crate on a crate stands when the site stacks', () => {
		const items: Placed[] = [
			{ what: 'low', box: standingBox(0, 0, 0, 1, 1, 1), rules: ['grounded'] },
			{ what: 'top', box: standingBox(0, 1, 0, 0.6, 0.5, 0.6), rules: ['grounded'] }
		];
		expect(rules(site(items))).toEqual(['grounded:floats']);
		expect(rules(site(items, { stack: true }))).toEqual([]);
	});

	it('noOverlap: a host may be touched, and apart things may not meet each other', () => {
		const into = standingBox(4, 0, 0, 1.5, 1, 4);
		expect(rules(site([{ what: 'sign', box: into, rules: ['noOverlap'], host: [wall] }]))).toEqual(
			[]
		);
		const two: Placed[] = [
			{ what: 'a', box: standingBox(0, 0, 0, 2, 1, 4), rules: ['noOverlap'] },
			{ what: 'b', box: standingBox(1, 0, 1, 2, 1, 4), rules: ['noOverlap'] }
		];
		expect(rules(site(two))).toEqual([]);
		expect(rules(site(two, { apart: true }))).toEqual(['noOverlap:into b']);
	});

	it('overlapDepth: turned boxes, apart along a diagonal, do not meet', () => {
		const a = yawBox({ x: 0, y: 0, z: 0 }, { x: 2, y: 1, z: 0.5 }, Math.PI / 4);
		const b = yawBox({ x: 0.8, y: 0, z: 0.8 }, { x: 2, y: 1, z: 0.5 }, Math.PI / 4);
		// Their world-axis boxes overlap; the boxes themselves are side by side.
		expect(overlapDepth(a, b)).toBeLessThan(0);
		expect(
			overlapDepth(a, yawBox({ x: 0.5, y: 0, z: 0.5 }, { x: 2, y: 1, z: 0.5 }, Math.PI / 4))
		).toBeGreaterThan(0);
	});
});

describe('the held things (#862, #918, #927, #955): the check sees a bad grip', () => {
	it('a kit put at the hip, not in the fist, fails both its grip and the body', () => {
		const { grip, body } = heldPose(HELD_POSES[0]!);
		const bad: Placed = {
			what: 'kit at the hip',
			box: itemBox('repairkit/repairkit', { x: 0.1, y: 0.8, z: 0 }, -Math.PI / 2),
			rules: ['gripped', 'noOverlap'],
			grip
		};
		expect(rules({ name: 'hip', items: [bad], solid: body })).toEqual([
			'gripped:out of the hand',
			'noOverlap:into a solid'
		]);
		// And the real ones keep clear in that pose.
		expect(
			rules({ name: 'fist', items: heldThings({ x: 0, y: 0, z: 0, facing: 0, grip }), solid: body })
		).toEqual([]);
	});
});

describe('every placer over a sample of city 3 (#971 S6)', () => {
	placementChecks({ seeds: [3], every: 60 });
});
