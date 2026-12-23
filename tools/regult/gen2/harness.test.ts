import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../../../src/core/loop';
import gen1 from '../../../src/core/guide/regultPolicy.json';
import { constantGen2 } from '../../../src/core/guide/regultGen2';
import { stepRoam, type Quarry } from '../../../src/core/guide/roam';
import type { Lead } from '../../../src/core/guide/lead';
import type { Policy } from '../../../src/core/guide/regultLab';
import { ambushReport, encounters, type EvalRow } from './harness';

/** One Macross City witnessed entry (#2133): the pod sees the pilot go in. */
function witness() {
	// City seed 7's third encounter building: the pod watches the door from the street.
	const e = encounters(7)[2]!;
	const run = (lead: Lead, rules: typeof e.rules, q: Quarry, ms: number) => {
		for (let t = 0; t < ms; t += STEP_MS) lead = stepRoam(lead, rules, q, STEP_MS).lead;
		return lead;
	};
	const out: Quarry = { position: e.pts.outside!, afoot: true, forward: null };
	const lab = (choice: 'search' | 'patrol') => ({
		...e.rules,
		lab: { policy: gen1 as Policy, alarms: () => [], gen2: constantGen2(choice) }
	});
	const seen = run(e.lead, lab('search'), out, 1500);
	// The pilot jogs in at the door in view.
	const walkIn = (rules: ReturnType<typeof lab>) => {
		let lead = seen;
		const from = e.pts.outside!;
		const to = e.pts.inside!;
		const d = Math.hypot(to.x - from.x, to.z - from.z);
		for (let t = 0; t < 4000; t += STEP_MS) {
			const k = Math.min(1, (5.2 * t) / 1000 / d);
			const q = { x: from.x + (to.x - from.x) * k, y: 1, z: from.z + (to.z - from.z) * k };
			lead = stepRoam(lead, rules, { position: q, afoot: true, forward: null }, STEP_MS).lead;
		}
		return lead;
	};
	return { e, run, lab, seen, walkIn };
}

describe('Regult Gen 2 encounter harness (#2133)', () => {
	it('giving up changes what the pod does; searching keeps the witnessed building', () => {
		const { e, run, lab, seen, walkIn } = witness();
		expect(seen.roam?.alert?.sees).toBe(true);
		const inside: Quarry = { position: e.pts.inside!, afoot: true, forward: null };
		const kept = walkIn(lab('search'));
		const quit = walkIn(lab('patrol'));
		expect(kept.roam?.buildingSearch?.active).toBe(true);
		expect(kept.roam?.trial?.lost).toBe(2);
		expect(quit.roam?.buildingSearch).toBeUndefined();
		expect(quit.roam?.alert?.at ?? null).toBeNull();
		expect(quit.roam?.trial?.lost).toBe(0);
		// ...and it walks somewhere else.
		const later = (l: Lead, rules: ReturnType<typeof lab>) => run(l, rules, inside, 4000).position;
		const a = later(kept, lab('search'));
		const b = later(quit, lab('patrol'));
		expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(5);
	});

	it('an unseen exit leaves the pod exactly as staying hidden does', () => {
		const { e, run, lab, walkIn } = witness();
		const inside: Quarry = { position: e.pts.inside!, afoot: true, forward: null };
		const entered = walkIn(lab('search'));
		expect(entered.roam?.buildingSearch?.active).toBe(true);
		// Out of the back, round the corner, behind the building.
		const away: Quarry = { position: e.pts.br!, afoot: true, forward: null };
		const stay = run(entered, lab('search'), inside, 2000);
		const gone = run(entered, lab('search'), away, 2000);
		expect(gone.roam).toEqual(stay.roam);
		expect(gone.position).toEqual(stay.position);
	});
});

describe('the ambush table (#2763)', () => {
	it('counts landed, seen first and never near, after a witnessed entry only', () => {
		const row = (family: 'W' | 'O', variant: string, out: Partial<EvalRow['out']>) =>
			({ controller: 'gen2', family, variant, out: { closestM: -1, ...out } }) as EvalRow;
		const text = ambushReport([
			row('W', 'ambush2', { ambushed: true, closestM: 20 }),
			row('W', 'ambush8', { reacq: true, closestM: 30 }),
			row('W', 'ambush8', { closestM: 60 }),
			row('W', 'slip2', { reacq: true }),
			row('O', 'ambush2', { ambushed: true, closestM: 5 })
		]);
		expect(text.split('\n').at(-1)).toBe('| gen2 | 3 | 1 | 1 | 1 | 30 |');
	});
});
