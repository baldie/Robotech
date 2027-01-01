/**
 * A card over a cutscene (#4500): its picture and its playback begin together. The card
 * held the run to the end of its fade, so the cutscene's first frame stood frozen on
 * screen for as long, its sound on.
 */
import { describe, expect, it } from 'vitest';
import { cardCover, cardHolds, cardTuningOf, defaultCardTuning } from '../biomeCard/card';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { createIntro, defaultIntroTuning } from '../intro/launch';
import { STEP_MS } from '../loop';
import { defaultMissionTuning } from '../mission/sequencer';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import { applyAct, startRun } from './index';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const rules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: defaultIntroTuning,
	spawn: { position: { x: 0, y: 60, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }
};
const input: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
};
/** In the player's hands: past the title and the launch. */
const plain: Run = {
	...startRun(rules, { from: 'chase', speed: 0, stages: [] }),
	intro: null
};
const opening = (phase: 'land' | 'yard'): Run => ({
	...plain,
	opening: { phase, ms: 0, walkMs: 0, seed: 1 }
});
const deck: Run = { ...plain, intro: { ...createIntro(), phase: 'deck' } };
const arriving: Run = { ...plain, arrival: { phase: 'descent', ms: 0 } as never };

const cover = (run: Run) => cardCover(run.card ?? null, cardTuningOf(run.card ?? null));

/** `run` under a card told at once that the scene is in, up to the step before any of it shows. */
function covered(run: Run, cut = false): Run {
	run = applyAct(run, rules, { kind: 'card', entry: 'start', cut });
	run = applyAct(run, rules, { kind: 'shown' });
	for (let k = 0; k < 1000; k++) {
		const next = stepRun(run, input, rules).run;
		if (cover(next) < 1) return run;
		run = next;
	}
	throw new Error('never shown');
}

describe('a card over a cutscene (#4500)', () => {
	for (const [name, run] of [
		['the opening on Earth', opening('land')],
		['the launch from the deck', deck]
	] as const)
		for (const cut of [false, true])
			it(`${name}${cut ? ', reduced motion' : ''}: plays from the first step that shows it`, () => {
				let now = covered(run, cut);
				expect(now.clock, 'it played on unseen').toBe(run.clock);
				// The one step between the black and the first picture may be the card's own.
				now = stepRun(now, input, rules).run;
				const from = now.clock;
				expect(from).toBeLessThanOrEqual(run.clock + STEP_MS);
				const steps = Math.ceil(defaultCardTuning.fadeMs / STEP_MS);
				for (let k = 1; k <= steps; k++) {
					const step = stepRun(now, input, rules);
					expect(step.held, `step ${k}: a frozen picture`).toBeUndefined();
					now = step.run;
					expect(now.clock).toBeCloseTo(from + k * STEP_MS);
				}
				expect(now.card?.phase, 'the fade never ended').toBe('open');
				expect(cover(now)).toBe(0);
			});

	it('the arrival in the city is one too', () => {
		const run = applyAct(arriving, rules, { kind: 'card', entry: 'arrival', cut: false });
		expect(cardHolds(run.card!)).toBe(true);
		expect(cardHolds({ ...run.card!, phase: 'fade' })).toBe(false);
	});

	it('where the player has control at once, the fade still holds the run', () => {
		for (const run of [plain, opening('yard')]) {
			const now = covered(run);
			const step = stepRun(now, input, rules);
			expect(step.held).toBe('card');
			expect(cardHolds(step.run.card!)).toBe(true);
		}
	});

	it('a load still coming in is waited out, however slow (the renderer says when one has stalled)', () => {
		let run = applyAct(opening('land'), rules, { kind: 'card', entry: 'start', cut: false });
		for (let ms = 0; ms < 60_000; ms += STEP_MS) run = stepRun(run, input, rules).run;
		expect(run.card?.phase).toBe('black');
	});
});
