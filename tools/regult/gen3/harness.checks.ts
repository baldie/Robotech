// What harness.test.ts and harness.sweep.test.ts share (#2713).
import gen1 from '../../../src/core/guide/regultPolicy.json';
import { constantGen3, type Move } from '../../../src/core/guide/regultGen3';
import type { Experiment } from '../../../src/core/guide/regultLab';
import { encounters, sites } from './encounters';

export const all = encounters(sites(3, { edge: 2, open: 1, blocked: 1 }), ['still', 'leave']);
export const lab = (move: Move | null): Experiment => ({
	policy: gen1,
	alarms: () => [],
	...(move ? { gen3: constantGen3(move) } : {})
});
export const open = { ...all.find((e) => e.site.kind === 'open')!, armed: false, weak: false };
export const edge = { ...all.find((e) => e.site.kind === 'edge')!, armed: false, weak: false };
