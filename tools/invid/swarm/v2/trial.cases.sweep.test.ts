// One of every kind of the colony's cases, played whole and scored (#4063).
import { expect, it } from 'vitest';
import { casesOf, KIND_NAMES, planOf } from './scorecard.plan';
import { reportOf } from './trial.report';
import { groundOf, seedFor, stage } from './trial.sites';
import { rowFor } from './trial';

const TOWN = 'development-01';
const ground = groundOf(seedFor({ town: TOWN, split: 'development' }));

it.each(KIND_NAMES)('%s is a fair record of its case, whole and without fault', (kind) => {
	const [size] = planOf(kind)
		.sizes.filter((s) => s.total <= 5)
		.slice(-1);
	const cases = casesOf('development', [TOWN], [size!], [kind]);
	const staged = new Map(
		cases.map((c) => {
			const { fixture, faults } = stage(c, ground);
			return [c.id, { staging: fixture!.staging, faults }] as const;
		})
	);
	const rows = cases.flatMap((c) => rowFor(c, 'reference') ?? []);
	const { arms, eligible } = reportOf(cases, staged, rows);
	const [arm] = arms;
	expect(eligible).toBe(cases.length);
	expect([arm!.missing, arm!.broken, arm!.hard, arm!.strays]).toEqual([[], [], [], []]);
	expect([arm!.scored, arm!.dropped]).toEqual([1, 0]);
	// A scored kind gave somebody a chance, and none of it went by nobody's doing.
	if (planOf(kind).axis) expect(arm!.chances[kind]).toBeGreaterThan(0);
	expect(arm!.causes.unfounded ?? 0).toBe(0);
});
