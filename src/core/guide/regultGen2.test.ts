import { describe, expect, it } from 'vitest';
import { createAlert, type Alert } from './alert';
import type { BuildingEvidence } from './buildingSearch';
import { decide, type Decision } from './regultLab';
import policy from './regultPolicy.json';
import shipped from './regultGen2.candidate.json';
import fixtures from './regultGen2.fixtures.json';
import {
	ageBucket,
	constantGen2,
	gen2GivesUp,
	gen2Row,
	GEN2_SCHEMA,
	giveUpLegal,
	patientGen2,
	validGen2,
	type Gen2Policy,
	type LostKind
} from './regultGen2';

const candidate = shipped as Gen2Policy;

const eye = { x: 0, y: 13, z: 0 };
const at = { x: 40, y: 1, z: 60 };
const lab = (gen2: unknown = candidate) => ({
	policy,
	alarms: () => [],
	gen2: validGen2(gen2) ? gen2 : null
});
const lostSight: Alert = { ...createAlert(), state: 'spotted', at, sees: false };
const witnessed: BuildingEvidence = {
	witnessedBuilding: 3,
	entrance: at,
	searchMs: 0,
	viewpoint: at
};

/** Steps `decide` for `ms` from contact lost, returning every decision. */
function search(
	l: ReturnType<typeof lab>,
	ms: number,
	alert = lostSight,
	evidence?: BuildingEvidence
) {
	const out: Decision[] = [];
	let last: Decision | undefined;
	for (let t = 0; t < ms; t += 100) {
		last = decide(l, eye, alert, false, last, 100, evidence);
		out.push(last);
		if (last.gaveUp) break;
	}
	return out;
}

describe('Regult Gen 2 observation schema (#2133)', () => {
	it('buckets search age and rows lost-contact observations only', () => {
		expect([0, 2999, 3000, 7999, 8000, 14999, 15000, 60000].map(ageBucket)).toEqual([
			0, 0, 1, 1, 2, 2, 3, 3
		]);
		expect(gen2Row({ lost: 0, age: 2 })).toBe(-1);
		expect(gen2Row({ lost: 1, age: 0 })).toBe(0);
		expect(gen2Row({ lost: 2, age: 3 })).toBe(7);
	});

	it('ships a valid candidate and rejects a missing or malformed one', () => {
		expect(validGen2(candidate)).toBe(true);
		expect(validGen2(undefined)).toBe(false);
		expect(validGen2({ ...candidate, schema: 'regult-gen2/obs-v0' })).toBe(false);
		expect(validGen2({ ...candidate, rows: candidate.rows.slice(1) })).toBe(false);
		expect(validGen2({ ...candidate, rows: [[5000, 4000], ...candidate.rows.slice(1)] })).toBe(
			false
		);
		expect(validGen2({ ...candidate, rows: [[NaN, 10000], ...candidate.rows.slice(1)] })).toBe(
			false
		);
		// A malformed table never reaches the pod: the lab runs as Gen 1.
		expect(lab({ ...candidate, rows: [] }).gen2).toBeNull();
	});

	it('matches the shared fixtures and the trained network (export parity)', () => {
		expect(fixtures.schema).toBe(GEN2_SCHEMA);
		expect(fixtures.candidate).toBe(candidate.id);
		for (const c of fixtures.cases) {
			const obs = { ...c.obs, lost: c.obs.lost as LostKind };
			expect(giveUpLegal(obs)).toBe(c.legal);
			expect(gen2GivesUp(candidate, obs)).toBe(c.givesUp);
		}
		for (const [row, net] of Object.entries(fixtures.netGivesUp)) {
			const [search, patrol] = candidate.rows[Number(row)]!;
			expect(patrol! > search!).toBe(net);
		}
	});
});

describe('Regult Gen 2 decisions (#2133)', () => {
	it('leaves Gen 1 untouched without a Gen 2 table', () => {
		const gen1 = { policy, alarms: () => [] };
		const d = decide(gen1, eye, lostSight, false, undefined, 100, witnessed);
		expect(d.choice).toBe('search');
		expect(d).not.toHaveProperty('lost');
		expect(d).not.toHaveProperty('gaveUp');
	});

	it('searches a witnessed building a little, then gives up; keeps an ordinary lead', () => {
		const inBuilding = search(lab(), 30000, lostSight, witnessed);
		const quit = inBuilding.at(-1)!;
		expect(quit).toMatchObject({ choice: 'patrol', gaveUp: true, lost: 2, age: 1, target: null });
		expect(quit.lostMs).toBeGreaterThanOrEqual(3000);
		expect(inBuilding.slice(0, -1).every((d) => d.choice === 'search' && !d.gaveUp)).toBe(true);
		// Ordinary lost sight: the candidate keeps the lead (row 0 searches; rows 1-3 have no evidence).
		const street = search(lab(), 30000);
		expect(street.every((d) => d.choice === 'search' && d.lost === 1 && !d.gaveUp)).toBe(true);
	});

	it('the patient one searches a witnessed building to 8 s; nothing else changes (#2887)', () => {
		const patient = patientGen2(candidate);
		expect(validGen2(patient)).toBe(true);
		const inBuilding = search(lab(patient), 30000, lostSight, witnessed);
		expect(inBuilding.at(-1)).toMatchObject({ choice: 'patrol', gaveUp: true, target: null });
		expect(inBuilding.at(-1)!.lostMs).toBe(8000);
		expect(inBuilding.slice(0, -1).every((d) => d.choice === 'search' && !d.gaveUp)).toBe(true);
		expect(search(lab(), 30000, lostSight, witnessed).at(-1)!.lostMs).toBe(3000);
		// Lost in the street, it is Gen 2 to the step.
		expect(search(lab(patient), 30000)).toEqual(search(lab(), 30000));
	});

	it('never gives up on a target it sees, while shot at or while retreating', () => {
		const leave = lab(constantGen2('patrol'));
		const seen: Alert = { ...lostSight, sees: true };
		expect(decide(leave, eye, seen, false, undefined, 100, witnessed).gaveUp).toBeUndefined();
		const shot: Alert = { ...lostSight, state: 'heard', shot: true };
		expect(decide(leave, eye, shot, false, undefined, 100).gaveUp).toBeUndefined();
		const gates = { shot: false, retreating: true };
		expect(
			decide(leave, eye, lostSight, false, undefined, 100, witnessed, gates).gaveUp
		).toBeUndefined();
		expect(decide(leave, eye, lostSight, false, undefined, 100, witnessed).gaveUp).toBe(true);
	});

	it('a world sound is not a lost lead', () => {
		const leave = lab(constantGen2('patrol'));
		const siren: Alert = { ...createAlert(), state: 'heard', at, world: true };
		expect(decide(leave, eye, siren, false, undefined, 100)).toMatchObject({ lost: 0 });
	});

	it('makes the same choice from the same observations, wherever the quarry went', () => {
		// The decision reads only the pod's alert, evidence and memory: two hidden
		// exits that leave those identical cannot change it.
		const a = search(lab(), 6000, lostSight, witnessed);
		const b = search(lab(), 6000, { ...lostSight }, { ...witnessed });
		expect(b).toEqual(a);
	});
});
