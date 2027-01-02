/**
 * Co-op: one player playing the idol's song takes only their own camera and hold
 * (#4582, camera audit 7). Everybody else plays on in the jet, Battloid, car or
 * on foot, still hearing the song and seeing the Zentraedi transfixed.
 */
import { describe, expect, it } from 'vitest';
import {
	CASSETTE,
	cassetteShotView,
	cutsceneOn,
	playingStereo,
	songOn,
	spellbound,
	takeDisc
} from '../../cassette/cassette';
import { STEP_MS } from '../../loop';
import { STAND_STILL, createPilot } from '../../onfoot';
import {
	afoot,
	city,
	driving,
	farFrom,
	hands,
	start,
	two,
	use,
	walking
} from '../../players/stepWorld.checks';
import { seatOf, stepWorld } from '../../players/world';
import { silenceStereo, stepRun, type Run, type RunInput } from '../../run';
import { coopRules } from './hostedWorld';
import { record } from './script.checks';
import { createWorldHarness } from './worldHarness';

const rules = coopRules(city(true, '&death=off'));
const sites = rules.cassette!.sites;
const tuning = rules.cassette!.tuning;

const seedLead = start(rules).lead!;

/** One engaged Zentraedi within earshot of stereo `shop`, ready for the song to take. */
function foeNear(base: Run, shop = 0): Run {
	const at = sites.stereos[shop]!.at;
	const lead = {
		...seedLead,
		drop: null,
		transfix: null,
		caughtBy: [],
		position: { x: at.x, y: 40, z: at.z + 180 },
		before: { x: at.x, y: 40, z: at.z + 180 }
	};
	return { ...base, lead, waves: base.waves ? { ...base.waves, escorts: [] } : base.waves };
}

/** On foot beside boombox `shop` carrying disc `disc`, with a Zentraedi in earshot. */
function starterAt(shop = 0, disc = 0): Run {
	const base = foeNear(afoot(rules), shop);
	const stereo = sites.stereos[shop]!;
	const foot = createPilot(stereo.at, 0);
	return {
		...base,
		foot,
		footBefore: foot,
		cassette: takeDisc(base.cassette!, disc)
	};
}

/** A Battloid standing on a clear street crossing far from `ada`. */
function battloidFar(ada: Run): Run {
	const away = farFrom(ada, afoot(rules));
	const base = start(rules);
	const at = away.foot!.position;
	const height = rules.guardian!.tuning.battloid.footHeight;
	const craft = {
		...base.craft,
		position: { x: at.x, y: at.y + height, z: at.z },
		speed: 0
	};
	return {
		...base,
		craft,
		craftBefore: craft,
		mode: { ...base.mode!, form: 'battloid', progress: 1, stand: 1, grounded: true, vy: 0 }
	};
}

type Mode = 'jet' | 'battloid' | 'driving' | 'on foot';

function teammateIn(mode: Mode, ada: Run): { run: Run; input: RunInput } {
	switch (mode) {
		case 'jet':
			return {
				run: start(rules),
				input: hands({
					intent: () => ({ pitch: 0.05, yaw: 0.25, roll: 0.2, throttle: 0.8, boost: false })
				})
			};
		case 'battloid':
			return {
				run: battloidFar(ada),
				input: hands({
					// Forward on the stick walks Battloid (-pitch, core/guardian/guardian.ts).
					intent: () => ({ pitch: -1, yaw: 0.15, roll: 0, throttle: 0.5, boost: false })
				})
			};
		case 'driving':
			return {
				run: start(rules, { kind: 'drive', dying: false }),
				input: driving
			};
		case 'on foot':
			return {
				run: farFrom(ada, afoot(rules)),
				input: walking
			};
	}
}

const bodyPos = (run: Run) => run.drive ?? run.foot?.position ?? run.craft.position;
const dist2d = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

const INSERT_TICKS = Math.ceil(tuning.insertMs / STEP_MS);
const LEAD_TICKS = Math.ceil(tuning.leadMs / STEP_MS);
const CUT_TICKS = Math.ceil(tuning.cutsceneMs / STEP_MS);

describe("co-op idol's song cutscene (#4582)", () => {
	it.each<Mode>(['jet', 'battloid', 'driving', 'on foot'])(
		'keeps the teammate in %s in full control and view while the starter gets the shot and then their own view back',
		(mode) => {
			const ada = starterAt(0, 0);
			const mate = teammateIn(mode, ada);
			let world = two(ada, mate.run);

			// Tick 0: Ada puts the disc in the boombox; Ben is already active in their mode.
			world = stepWorld(world, { ada: use, ben: mate.input }, rules).world;
			expect(world.cassette?.phase).toBe('playing');

			// Advance through insert click + lead beat until the cutscene begins.
			for (let t = 0; t < INSERT_TICKS + LEAD_TICKS + 2; t++) {
				world = stepWorld(world, { ada: hands(), ben: mate.input }, rules).world;
				if (world.cassette?.shot) break;
			}
			expect(world.cassette?.shot).not.toBeNull();

			// Walk through the entire 4.8 s cutscene while BOTH players press movement/controls.
			const adaAtCutStart = { ...seatOf(world, 'ada').foot!.position };
			const benAtCutStart = { ...bodyPos(seatOf(world, 'ben')) };
			let adaShotTicks = 0;
			let benShotTicks = 0;
			let benCutsceneOnTicks = 0;

			for (let t = 0; t < CUT_TICKS; t++) {
				const adaView = seatOf(world, 'ada');
				const benView = seatOf(world, 'ben');
				if (cassetteShotView(adaView, 0, tuning)) adaShotTicks++;
				if (cassetteShotView(benView, 0, tuning)) benShotTicks++;
				if (cutsceneOn(benView.cassette, benView.clock, tuning, benView.you)) benCutsceneOnTicks++;
				world = stepWorld(world, { ada: walking, ben: mate.input }, rules).world;
			}

			// Teammate never lost their camera or controls, still hears the song and sees foes react.
			expect(benShotTicks).toBe(0);
			expect(benCutsceneOnTicks).toBe(0);
			expect(world.cassette?.playedBy).toBe('ada');
			const benAfterCut = seatOf(world, 'ben');
			expect(songOn(benAfterCut.cassette, benAfterCut.clock)).toBe(true);
			expect(playingStereo(benAfterCut.cassette, sites)).not.toBeNull();
			expect(spellbound(benAfterCut.lead)).toBe(true);

			const benMoved = dist2d(benAtCutStart, bodyPos(benAfterCut));
			if (mode === 'jet') expect(benMoved).toBeGreaterThan(200);
			else if (mode === 'battloid') expect(benMoved).toBeGreaterThan(15);
			else if (mode === 'driving') expect(benMoved).toBeGreaterThan(15);
			else expect(benMoved).toBeGreaterThan(10);

			// Starter got the full cutscene shot and was held still during it.
			expect(adaShotTicks).toBeGreaterThanOrEqual(CUT_TICKS - 2);
			const adaAfterCut = seatOf(world, 'ada');
			expect(dist2d(adaAtCutStart, adaAfterCut.foot!.position)).toBeLessThan(0.05);

			// Past the cutscene: starter gets their own view and controls back.
			world = stepWorld(world, { ada: walking, ben: mate.input }, rules).world;
			const adaBack = seatOf(world, 'ada');
			expect(cutsceneOn(adaBack.cassette, adaBack.clock, tuning, adaBack.you)).toBe(false);
			expect(cassetteShotView(adaBack, 0, tuning)).toBeNull();
			for (let t = 0; t < 45; t++)
				world = stepWorld(world, { ada: walking, ben: mate.input }, rules).world;
			expect(dist2d(adaAtCutStart, seatOf(world, 'ada').foot!.position)).toBeGreaterThan(1);
		}
	);

	it('delivers the same split to predicting clients over a network pipe with zero desyncs', () => {
		const ada = starterAt(0, 0);
		const ben = farFrom(ada, afoot(rules));
		let adaShots = 0;
		let benShots = 0;
		const h = createWorldHarness({
			starts: [ada, ben],
			rules,
			clock: 'host',
			pipe: { delay: 60 },
			script: (p, t) =>
				p === 0
					? record(t, { presses: t === 5 ? ['exit'] : [], foot: STAND_STILL })
					: record(t, { foot: { ...STAND_STILL, forward: 1 } }),
			watch: (p, _, client) => {
				if (cassetteShotView(client.run, 0, tuning)) {
					if (p === 0) adaShots++;
					else benShots++;
				}
			}
		});

		const benStart = { ...h.clients[1]!.run.foot!.position };
		h.run(INSERT_TICKS + LEAD_TICKS + CUT_TICKS + 40);

		expect(benShots).toBe(0);
		expect(adaShots).toBeGreaterThan(200);
		expect(cassetteShotView(h.clients[0]!.run, 0, tuning)).toBeNull();
		expect(dist2d(benStart, h.clients[1]!.run.foot!.position)).toBeGreaterThan(20);
		expect(h.clients[1]!.drift.desyncs).toBe(0);
		expect(songOn(h.clients[1]!.run.cassette, h.clients[1]!.run.clock)).toBe(true);
		expect(spellbound(h.clients[1]!.run.lead)).toBe(true);
	});

	it('clears playedBy when a song stops and scopes a second song to whoever starts it next', () => {
		const ada = starterAt(0, 0);
		const stereo1 = sites.stereos[1]!;
		const benBase = afoot(rules);
		const benFoot = createPilot(stereo1.at, 0);
		const ben = { ...benBase, foot: benFoot, footBefore: benFoot };
		let world = two(ada, ben);

		// Ada starts the first song.
		world = stepWorld(world, { ada: use, ben: hands() }, rules).world;
		expect(world.cassette?.playedBy).toBe('ada');

		// First boombox destroyed -> playedBy cleared; Ben takes disc 1 and plays it at stereo 1.
		const silenced = silenceStereo(seatOf(world, 'ada'));
		expect(silenced.cassette?.playedBy).toBeUndefined();
		world = {
			...world,
			cassette: takeDisc(silenced.cassette!, 1),
			players: {
				...world.players,
				ben: { ...world.players['ben']!, carries: 'tape' }
			},
			lead: foeNear(ada, 1).lead
		};
		// Ada stands in the open street before Ben's cutscene begins, then walks freely during it.
		world = stepWorld(world, { ada: hands(), ben: use }, rules).world;
		expect(world.cassette?.playedBy).toBe('ben');

		for (let t = 0; t < INSERT_TICKS + LEAD_TICKS + 2; t++) {
			world = stepWorld(world, { ada: hands(), ben: hands() }, rules).world;
			if (world.cassette?.shot) break;
		}
		expect(world.cassette?.shot).not.toBeNull();
		expect(cassetteShotView(seatOf(world, 'ben'), 0, tuning)).not.toBeNull();
		expect(cassetteShotView(seatOf(world, 'ada'), 0, tuning)).toBeNull();
		// Ada walks freely during Ben's cutscene while Ben is held still.
		const adaPos = { ...seatOf(world, 'ada').foot!.position };
		const benPos = { ...seatOf(world, 'ben').foot!.position };
		for (let t = 0; t < 60; t++)
			world = stepWorld(world, { ada: walking, ben: walking }, rules).world;
		expect(dist2d(adaPos, seatOf(world, 'ada').foot!.position)).toBeGreaterThan(2);
		expect(dist2d(benPos, seatOf(world, 'ben').foot!.position)).toBeLessThan(0.05);
	});

	it('leaves single player unchanged while scoping co-op shots to the starter', () => {
		const soloRules = city(true, '&death=off');
		let run = foeNear(afoot(soloRules), 0);
		const foot = createPilot(sites.stereos[0]!.at, 0);
		run = { ...run, foot, footBefore: foot, cassette: takeDisc(run.cassette!, 0) };
		run = stepRun(run, use, soloRules).run;
		expect(run.cassette?.playedBy).toBeUndefined();
		for (let t = 0; t < INSERT_TICKS + LEAD_TICKS + 2; t++) {
			run = stepRun(run, hands(), soloRules).run;
			if (run.cassette?.shot) break;
		}
		expect(cutsceneOn(run.cassette, run.clock, tuning, run.you)).toBe(true);
		expect(cassetteShotView(run, 0, tuning)).not.toBeNull();
		const heldAt = { ...run.foot!.position };
		for (let t = 0; t < CUT_TICKS; t++) run = stepRun(run, walking, soloRules).run;
		expect(dist2d(heldAt, run.foot!.position)).toBeLessThan(0.05);
		run = stepRun(run, walking, soloRules).run;
		expect(cassetteShotView(run, 0, tuning)).toBeNull();
		// Same shot in a co-op world owned by 'ada' must not fire for 'ben'.
		const coopView = {
			...run,
			clock: run.cassette!.playedAt! + CASSETTE.leadMs,
			cassette: { ...run.cassette!, playedBy: 'ada' as const },
			you: 'ben' as const
		};
		expect(cassetteShotView(coopView, 0, tuning)).toBeNull();
	});
});
