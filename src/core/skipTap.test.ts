/**
 * The Use that skips a cutscene does nothing else (#1564). Pressing Use raises
 * `exit` on key-down and, let go before a hold, `exitTap` on a later sample
 * (render/devices/flightInput `stepUse`). The key-down skips a raid's cutscene
 * (or the Destroid's); its release must not then get into the Veritech beside
 * a pilot holding a kit, nor out of it on the U.N. Spacy hangar's green deck.
 * And a frozen step (MIA, a cutscene) drops every press it reads, all of
 * `PRESSES`, so none banks up into the step after it.
 */
import { describe, expect, it } from 'vitest';
import { ceilingBreach } from './arrival/ceiling';
import { CITY, cityLayout } from './city/layout';
import { cityLayout as hangarCity } from './city/simCity';
import { defaultGrazeTuning, type Graze } from './collision/graze';
import { defaultShieldTuning } from './collision/shield';
import { box } from './collision/proxy';
import { DEATH } from './death/death';
import { REPAIR } from './depot/repair';
import { createArcadeModel } from './flight/arcade';
import { defaultTuning } from './flight/model';
import { defaultGuardianTuning, stepGuardian } from './guardian/guardian';
import { boulevardZ, leadRoute } from './guide/route';
import { HOLD_MS } from './input/tapHold';
import type { InputIntent } from './input/intent';
import { lookRotation, defaultMissionTuning } from './mission/sequencer';
import { createLatch, latch, replayInput, sampleInput } from './net/input';
import { PRESSES, type Press } from './net/messages';
import * as onFootCode from './onfoot';
import { PILOT } from './onfoot';
import { STEP_MS } from './loop';
import { createRun, stepReads, stepRun, type Run, type RunInput, type RunRules } from './run';
import { LIFT } from './spacy/lift';
import { liftPose } from './spacy/pose';
import { raidWatching } from './waves/raid';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

const r: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	arrival: breach,
	lead: route,
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
	shield: defaultShieldTuning,
	death: DEATH,
	repair: { racks: [], tuning: REPAIR },
	raid: { hall: CITY, seed: () => 1 }
};

/** A raid's cutscene just begun (#834): the wave's blast, nothing landed yet. */
const scene = (run: Run): Run => ({
	...run,
	raid: {
		seed: 1,
		holes: [],
		scene: { hole: 0, ms: 0, openMs: 0, to: run.craft.position, landedMs: null }
	}
});

/** Guardian parked with two hits, the pilot out 3 m from it with a kit in hand (#920). */
function kitted(): Run {
	const run = createRun(r, 'chase', 150);
	const craft = {
		position: { x: 0, y: defaultGuardianTuning.parkFootHeight, z: boulevard + 8 },
		orientation: lookRotation({ x: 1, y: 0, z: 0 }),
		speed: 0
	};
	return scene({
		...run,
		arrival: { ...run.arrival!, phase: 'flight' },
		craft,
		craftBefore: craft,
		mode: {
			form: 'guardian',
			progress: 1,
			stand: 0,
			vy: 0,
			grounded: true,
			stride: 0,
			gait: 0,
			park: 1,
			canopy: 1
		},
		foot: onFootCode.createPilot({ x: 3, y: 0, z: boulevard + 8 }, 0),
		footBefore: null,
		lead: null,
		death: { hits: 2, hitAt: 0, mia: null },
		repair: { toolkit: true, heldMs: 0, rack: null, gone: [] }
	} as Run);
}

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };

/** A device and its key events, which land between steps as the browser's do. */
interface Device {
	readonly input: RunInput;
	readonly events: () => void;
}

/**
 * The Use key as flightInput keeps it (#920): down before step `downAt`, up
 * before step `downAt + heldFor`. The press is raised on key-down; each step's
 * sample (the stick's read) ticks the press on and, once it is up short of
 * `HOLD_MS`, raises the tap. In the machine nothing is ever held
 * (`useHeldNow` is on foot only), so the tap comes on the press's own sample.
 */
function useKey(downAt: number, heldFor: number, onFoot: () => boolean): Device {
	let step = -1;
	let exitPending = false;
	let armed = false;
	let downMs = 0;
	let tapPending = false;
	const down = () => onFoot() && step >= downAt && step < downAt + heldFor;
	return {
		events: () => {
			step++;
			if (step === downAt) {
				exitPending = true;
				armed = true;
			}
		},
		input: {
			launch: () => false,
			intent: () => {
				if (down()) {
					downMs += STEP_MS;
					if (downMs >= HOLD_MS) armed = false;
				} else {
					if (armed) tapPending = true;
					armed = false;
					downMs = 0;
				}
				return level;
			},
			exit: () => {
				const p = exitPending;
				exitPending = false;
				return p;
			},
			exitHeld: () => down() && downMs >= HOLD_MS,
			exitTap: () => {
				const t = tapPending;
				tapPending = false;
				return t;
			},
			foot: () => onFootCode.STAND_STILL
		}
	};
}

/** `n` steps through the device itself, or through the local server's record (#835). */
function play(run: Run, rules: RunRules, device: Device, n: number, net: boolean): Run[] {
	const seen: Run[] = [];
	const held = createLatch();
	for (let tick = 0; tick < n; tick++) {
		device.events();
		let input = device.input;
		if (net) {
			const record = sampleInput(device.input, tick, stepReads(run, rules));
			latch(held, record);
			input = replayInput(held, record);
		}
		run = stepRun(run, input, rules).run;
		seen.push(run);
	}
	return seen;
}

const HOLDS = [0, 1, 6];
const PATHS = [
	{ net: false, path: 'the device' },
	{ net: true, path: 'the net record' }
];

describe('a tap of the Use skips a raid cutscene and does nothing else (#1564)', () => {
	for (const { net, path } of PATHS)
		for (const heldFor of HOLDS)
			it(`beside the damaged Veritech with a kit, held ${heldFor} steps, through ${path}: still on foot`, () => {
				let now = kitted();
				const steps = play(
					now,
					r,
					useKey(0, heldFor, () => !!now.foot),
					heldFor + 10,
					net
				).map((s) => (now = s));
				// The key-down skipped it.
				expect(raidWatching(steps[0]!.raid)).toBe(false);
				for (const s of steps) expect(s.foot).not.toBeNull();
				// The kit and the hits untouched: the tap neither got in nor repaired.
				expect(now.repair!.toolkit).toBe(true);
				expect(now.death.hits).toBe(2);
			});

	it('the next tap, after the skip, gets in as ever', () => {
		let now = play(
			kitted(),
			r,
			useKey(0, 1, () => true),
			6,
			true
		).at(-1)!;
		expect(now.foot).not.toBeNull();
		const steps = play(
			now,
			r,
			useKey(0, 1, () => !!now.foot),
			6,
			true
		).map((s) => (now = s));
		expect(steps.some((s) => s.foot === null)).toBe(true);
	});

	it('without a cutscene the same tap gets in (the setup is a real repair spot)', () => {
		let now: Run = { ...kitted(), raid: null };
		play(
			now,
			r,
			useKey(0, 1, () => !!now.foot),
			6,
			true
		).forEach((s) => (now = s));
		expect(now.foot).toBeNull();
	});
});

describe('a tap of the Use skips a raid cutscene on the Spacy deck (#1564, `?unhangar=on`)', () => {
	const city = hangarCity('?unhangar=on', 1);
	const hangar = city.spacyHangar!;
	const deck: RunRules = { ...r, spacy: { hangar, hangars: [hangar], tuning: LIFT } };
	/** In Guardian on the lift's deck at the street, green, standing still. */
	const onDeck = (): Run => {
		const posed = liftPose(createRun(deck, 'chase', 150), deck, 0);
		return scene({
			...posed,
			foot: null,
			lead: null,
			spacy: { ...posed.spacy!, ride: null, latched: false }
		});
	};

	it('has a hangar to stand in', () => expect(hangar).toBeTruthy());

	for (const { net, path } of PATHS)
		it(`through ${path}: the pilot stays in the machine`, () => {
			let now = onDeck();
			const steps = play(
				now,
				deck,
				useKey(0, 1, () => !!now.foot),
				8,
				net
			).map((s) => (now = s));
			expect(raidWatching(steps[0]!.raid)).toBe(false);
			for (const s of steps) expect(s.foot).toBeNull();
		});

	it('without a cutscene the same tap gets out (the deck is green)', () => {
		let now: Run = { ...onDeck(), raid: null };
		play(
			now,
			deck,
			useKey(0, 1, () => !!now.foot),
			4,
			true
		).forEach((s) => (now = s));
		expect(now.foot).not.toBeNull();
	});
});

describe('a frozen step drops every press (#441, #1564)', () => {
	const mia = (): Run => ({
		...kitted(),
		raid: null,
		death: {
			hits: 3,
			hitAt: 0,
			mia: { atMs: 0, afoot: true, at: { x: 3, y: 0, z: boulevard + 8 }, from: null }
		}
	});
	const frozenRuns = [
		{ what: 'MIA', run: mia },
		{ what: "a raid's cutscene", run: kitted }
	];
	for (const { what, run } of frozenRuns)
		it(`${what}: no press of PRESSES is left waiting for the next step`, () => {
			const now = run();
			const held = createLatch();
			for (const p of PRESSES) held.pending.add(p);
			const record = {
				v: 1 as const,
				tick: 0,
				presses: [] as Press[],
				stick: { intent: level, foot: onFootCode.STAND_STILL },
				held: { fire: false, exitHeld: false, look: 0, aim: null }
			};
			stepRun(now, replayInput(held, record as never), r);
			expect([...held.pending]).toEqual([]);
		});
});
