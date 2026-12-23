import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { RAM } from '../collision/ram';
import { defaultShieldTuning } from '../collision/shield';
import { foeBody } from '../foes/bodies';
import { FOE_LOOKS, foeModel, PODS } from '../foes/pods';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import type { InputIntent } from '../input/intent';
import type { Vec3 } from '../math';
import { defaultMissionTuning, lookRotation } from '../mission/sequencer';
import { createPilot } from '../onfoot/pilot';
import { machineSolids } from '../onfoot/shape';
import { bodiesOf, createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { WAVES } from '../waves/waves';
import { cityWorld } from './city';
import { deepest, LEGACY_CONTACT } from './contact';

/**
 * The contact step in a run (#971 S3): every mover the run holds is a body
 * every step, and the fixes of #965 hold in a real city with a real wave.
 */

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const world = roamWorld(layout, cityWorld(layout));

function rules(over: Partial<RunRules> = {}): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		gravity: { ...defaultGravity },
		arrival: breach,
		lead: route,
		roam: roamRules(world),
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim
		},
		pods: PODS,
		missiles: true,
		waves: WAVES,
		ram: RAM,
		...over
	};
}

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false };
const input: RunInput = { launch: () => false, intent: () => level };
const down = (lead: Lead): Lead => ({ ...lead, health: { ...lead.health, left: 0 } });

function until(run: Run, r: RunRules, done: (run: Run) => boolean, cap = 60 * 120): Run {
	for (let i = 0; i < cap && !done(run); i++) run = stepRun(run, input, r).run;
	return run;
}

/** The second wave, every foe of it loose in the city. */
function loose(r: RunRules): Run {
	let run = createRun(r, 'chase', 150);
	run = { ...run, lead: down(run.lead!) };
	run = until(run, r, (now) => now.waves!.index === 1);
	return until(
		run,
		r,
		(now) =>
			!now.lead!.drop && !!now.lead!.roam && now.waves!.escorts.every((e) => !e.drop && !!e.roam),
		60 * 20
	);
}

const foes = (run: Run) => [run.lead, ...(run.waves?.escorts ?? [])].filter((f): f is Lead => !!f);

/** All of the wave's foes moved onto one spot, `spread` apart. */
function bunched(run: Run, at: Vec3, spread: number): Run {
	const put = (foe: Lead, k: number): Lead => {
		const p = { x: at.x + k * spread, y: foe.position.y, z: at.z + k * spread * 0.5 };
		return { ...foe, position: p, before: p };
	};
	return {
		...run,
		lead: put(run.lead!, 0),
		waves: { ...run.waves!, escorts: run.waves!.escorts.map((e, k) => put(e, k + 1)) }
	};
}

describe('the contact step in a run (#971 S3)', () => {
	const r = rules();
	const start = loose(r);

	it('makes a body of every mover the run holds, every step: the machine, the pilot, every foe', () => {
		const pilot = createPilot(
			{ x: start.craft.position.x + 30, y: 0, z: start.craft.position.z },
			0
		);
		let run: Run = { ...start, foot: pilot, footBefore: pilot };
		for (let i = 0; i < 90; i++) {
			const before = run;
			run = stepRun(run, input, r).run;
			const { refs } = bodiesOf(run, before, r);
			expect(refs.filter((x) => x.who === 'craft')).toHaveLength(1);
			expect(refs.filter((x) => x.who === 'pilot')).toHaveLength(run.foot ? 1 : 0);
			const up = [run.lead, ...run.waves!.escorts].filter((f) => f && f.health.left > 0 && !f.drop);
			expect(refs.filter((x) => x.who === 'foe').length).toBe(up.length);
		}
	});

	it('pushes the wave’s foes apart: bunched in one spot, they end apart', () => {
		const at = { x: start.lead!.position.x, y: 0, z: start.lead!.position.z };
		let run = bunched(start, at, 0.5);
		expect(foes(run).length).toBeGreaterThan(1);
		for (let i = 0; i < 20; i++) run = stepRun(run, input, r).run;
		const all = foes(run).filter((f) => f.health.left > 0);
		for (let i = 0; i < all.length; i++)
			for (let j = i + 1; j < all.length; j++)
				expect(deepest(foeBody(all[i]!, PODS), foeBody(all[j]!, PODS))?.depth ?? 0).toBeLessThan(
					0.05
				);
		// Off, they stand in one another as before.
		let off = bunched(start, at, 0.5);
		const legacy = rules({ contact: LEGACY_CONTACT });
		off = stepRun(off, input, legacy).run;
		const [a, b] = foes(off);
		expect(deepest(foeBody(a!, PODS), foeBody(b!, PODS))).not.toBeNull();
	});

	it('stands every walker on the floor it found, on its feet', () => {
		// Down off the roofs and walking the streets.
		let run = until(start, r, (now) => foes(now).some((f) => f.walker?.grounded), 60 * 40);
		let checked = 0;
		for (let i = 0; i < 120; i++) {
			run = stepRun(run, input, r).run;
			for (const f of foes(run))
				if (f.walker?.grounded && f.walker.ground !== undefined) {
					expect(f.position.y).toBeCloseTo(f.walker.ground + f.walker.stand, 5);
					checked++;
				}
		}
		expect(checked).toBeGreaterThan(0);
	});

	it('stops a foe at the parked machine, which never moves', () => {
		const pilot = createPilot(
			{ x: start.craft.position.x + 60, y: 0, z: start.craft.position.z },
			0
		);
		// The machine standing parked in Guardian on the street, and the lead walked into it.
		const mode = {
			...start.mode!,
			form: 'guardian' as const,
			progress: 1,
			grounded: true,
			stand: 0,
			park: 1
		};
		const foot = defaultGuardianTuning.parkFootHeight;
		const craft = { ...start.craft, position: { ...start.craft.position, y: foot }, speed: 0 };
		let run: Run = { ...start, mode, craft, craftBefore: craft, foot: pilot, footBefore: pilot };
		const lead = run.lead!;
		// On its feet on the street, its legs in the machine's.
		const p = { x: craft.position.x + 2, y: lead.walker!.stand, z: craft.position.z };
		const walker = { ...lead.walker!, grounded: true, ground: 0 };
		run = { ...run, lead: { ...lead, position: p, before: p, walker } };
		expect(
			deepest(foeBody(run.lead!, PODS), machineSolids(craft, mode, defaultGuardianTuning))
		).not.toBeNull();
		const step = stepRun(run, input, r);
		const after = step.run;
		expect(after.craft.position.x).toBeCloseTo(craft.position.x, 6);
		expect(after.craft.position.z).toBeCloseTo(craft.position.z, 6);
		const solids = machineSolids(after.craft, after.mode!, defaultGuardianTuning);
		expect(deepest(foeBody(after.lead!, PODS), solids)?.depth ?? 0).toBeLessThan(0.05);
	});

	it('rams a walker with the fighter in the city: both are hit, through the one damage path', () => {
		const sr = rules({ shield: { ...defaultShieldTuning } });
		const lead = start.lead!;
		// The fighter level with the walker's body, 20 m off, flying at it.
		const from = { x: lead.position.x - 20, y: lead.position.y, z: lead.position.z };
		const craft = { position: from, orientation: lookRotation({ x: 1, y: 0, z: 0 }), speed: 120 };
		const mode = {
			...start.mode!,
			form: 'fighter' as const,
			progress: 0,
			grounded: false,
			stand: 0
		};
		let run: Run = { ...start, mode, craft, craftBefore: craft };
		let rammed = false;
		let hit = false;
		for (let i = 0; i < 30 && !rammed; i++) {
			const step = stepRun(run, { ...input, intent: () => ({ ...level, throttle: 1 }) }, sr);
			run = step.run;
			// The walker held still where it was, so the fighter reaches it.
			run = { ...run, lead: { ...run.lead!, position: lead.position, before: lead.position } };
			rammed ||= !!step.ram;
			hit ||= !!step.hit;
		}
		expect(rammed).toBe(true);
		expect(hit).toBe(true);
		expect(run.lead!.health.left).toBeLessThan(lead.health.left);
		expect(step0Contacts(sr)).toBe(true);
	});

	it('meets a pod still flying in where it is drawn, not in the air above it (#2692)', () => {
		const wave = until(
			{ ...createRun(r, 'chase', 150), lead: down(start.lead!) },
			r,
			(now) => now.waves!.index === 1
		);
		const flyingIn = (f: Lead) =>
			foeModel(f, PODS) === 'regult' && !!f.drop && f.drop.delayMs <= 0 && !f.walker;
		const run = until(wave, r, (now) => foes(now).some(flyingIn), 60 * 20);
		const pod = foes(run).find(flyingIn)!;
		const mode = {
			...start.mode!,
			form: 'fighter' as const,
			progress: 0,
			grounded: false,
			stand: 0
		};
		/** Whether the fighter, `up` metres over the pod's centre, meets a foe this step. */
		const at = (up: number) => {
			const p = { ...pod.position, y: pod.position.y + up };
			const craft = { position: p, orientation: lookRotation({ x: 1, y: 0, z: 0 }), speed: 120 };
			const before = { ...craft, position: { ...p, x: p.x - 2 } };
			const step = stepRun({ ...run, mode, craft, craftBefore: before }, input, r);
			return !!step.contacts?.some((c) => c.kinds.includes('regult') && c.what === 'ram');
		};
		// Its drawn legs, 5 to 13 m under its centre.
		expect({ above: at(15), legs: at(-9) }).toEqual({ above: false, legs: true });
		const { bodies, refs } = bodiesOf(run, run, r);
		const body = bodies[refs.findIndex((x) => x.who === 'foe' && foes(run)[x.index] === pod)]!;
		expect(body.base).toBeCloseTo(pod.position.y - FOE_LOOKS.regult.stand!, 6);
	});

	/** The ram's contact is on step.contacts, kinds and all. */
	function step0Contacts(sr: RunRules): boolean {
		const lead = start.lead!;
		const at = { x: lead.position.x - 1, y: lead.position.y, z: lead.position.z };
		const craft = { position: at, orientation: lookRotation({ x: 1, y: 0, z: 0 }), speed: 120 };
		const mode = {
			...start.mode!,
			form: 'fighter' as const,
			progress: 0,
			grounded: false,
			stand: 0
		};
		const run: Run = {
			...start,
			mode,
			craft,
			craftBefore: { ...craft, position: { ...at, x: at.x - 2 } }
		};
		const step = stepRun(run, input, sr);
		return !!step.contacts?.some((c) => c.kinds[0] === 'fighter' && c.what === 'ram');
	}
});
