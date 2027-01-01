/**
 * The biome card on the space-to-city handoff (#2006): David started in space
 * with the card on and flew through the breach into the city with no card. The
 * card went up only at the run's start; the arrival (core/arrival/flow) never
 * raised it.
 */
import { describe, expect, it, vi } from 'vitest';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { STEP_MS } from '../loop';
import { defaultAutopilotTuning } from '../mission/autopilot';
import { DOORS_MS } from '../mission/doors';
import { createMission, defaultMissionTuning } from '../mission/sequencer';
import { createRun, type Run, type RunRules } from '../run';
import { createArrivalFlow } from '../arrival/flow';
import {
	arrivalBlack,
	biomeName,
	cardAfterReset,
	cardCover,
	cardHolds,
	cardOnEntry,
	defaultCardTuning,
	FADE_STEPS,
	startCard,
	stepCard,
	type BiomeCard
} from './card';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const space: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning },
	intro: null,
	autopilot: { ...defaultAutopilotTuning },
	arrives: true
};
/** A space run through the breach, its doors shut and the black down. */
const crossed: Run = {
	...createRun(space, 'title'),
	mission: { ...createMission(), phase: 'ended', phaseMs: DOORS_MS + 2000 }
};
const inCity: Run = { ...createRun(space, 'title'), arrives: false };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Space to the city, frame by frame, with the card on or off: what each frame raised. */
async function cross(cardOn: boolean) {
	const flow = createArrivalFlow({
		load: vi.fn(async () => 'module'),
		build: vi.fn(() => ({ name: 'city' })),
		enter: vi.fn(() => inCity),
		leave: vi.fn(),
		log: vi.fn()
	});
	// Started in space: the boot card has already opened.
	let card: BiomeCard | null = cardOn ? { ...startCard(), phase: 'open' } : null;
	const frames = [];
	let run = crossed;
	// The craft crosses: the city's code is fetched.
	flow.frame(run, false);
	await settle();
	// Built under the black, entered, then flown on in the city.
	for (let i = 0; i < 3; i++) {
		const frame = flow.frame(run, false);
		run = frame.run;
		card = cardOnEntry(cardOn, frame.entered, card);
		frames.push({ ...frame, card });
	}
	return frames;
}

describe('the biome card on the arrival (#2006)', () => {
	it('goes up with the city on the frame the run enters it, and not before', async () => {
		const [built, entered, flown] = await cross(true);
		expect(built!.entered).toBe(false);
		expect(flown!.entered).toBe(false);
		expect(built!.card!.phase).toBe('open');
		expect(entered!.entered).toBe(true);
		expect(entered!.run).toBe(inCity);
		expect(entered!.card).toEqual({
			phase: 'black',
			phaseMs: 0,
			capped: false,
			entry: 'arrival',
			shown: false,
			cut: false,
			plays: false
		});
		expect(cardCover(entered!.card)).toBe(1);
		expect(biomeName('city').name).toBe('City Section 2');
	});

	it('holds until the city reports ready, then fades in even steps, then lets the run go', async () => {
		let card = (await cross(true))[1]!.card!;
		// Long past the minimum, the city still loading: the black holds the run.
		for (let i = 0; i < 4 * Math.ceil(defaultCardTuning.minMs / STEP_MS); i++)
			card = stepCard(card, false);
		expect(card.phase).toBe('black');
		expect(cardHolds(card)).toBe(true);
		// The city says ready: the fade starts at once.
		card = stepCard(card, true);
		expect(card.phase).toBe('fade');
		const covers = new Set<number>();
		while (card.phase === 'fade') {
			covers.add(cardCover(card));
			card = stepCard(card, true);
		}
		expect([...covers].every((c) => Number.isInteger(c * FADE_STEPS))).toBe(true);
		expect(covers.size).toBeGreaterThan(1);
		expect(card.phase).toBe('open');
		expect(cardHolds(card)).toBe(false);
		// Still the arrival's card: its black stays the arrival's, so none follows the fade.
		expect(card.entry).toBe('arrival');
		expect(arrivalBlack(card, 1)).toBe(0);
	});

	it("is the arrival's one black: the arrival's own cover never shows after it", async () => {
		const card = (await cross(true))[1]!.card;
		expect(arrivalBlack(card, 1)).toBe(0);
		expect(arrivalBlack(card ? { ...card, phase: 'open' } : null, 1)).toBe(0);
		// The boot card leaves the arrival's black alone, and so does no card.
		expect(arrivalBlack({ ...startCard(), phase: 'open' }, 0.6)).toBe(0.6);
		expect(arrivalBlack(null, 0.6)).toBe(0.6);
	});

	it("is done with on a retry or a replay, so the next arrival's black is its own again", () => {
		const arrivalCard = startCard('arrival');
		expect(cardAfterReset(arrivalCard)).toBeNull();
		const boot = { ...startCard(), phase: 'open' as const };
		expect(cardAfterReset(boot)).toBe(boot);
		expect(cardAfterReset(null)).toBeNull();
	});

	it('changes nothing with the toggle off', async () => {
		const frames = await cross(false);
		expect(frames.map((f) => f.card)).toEqual([null, null, null]);
		expect(frames[1]!.run).toBe(inCity);
		expect(frames[1]!.entered).toBe(true);
	});
});
