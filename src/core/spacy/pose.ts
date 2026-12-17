/**
 * `?shotlift=` (#1478, capture and test only; `sim`): the Veritech standing in
 * Guardian on the U.N. Spacy hangar's lift (#1258), facing into its depot as
 * it drove on from the street, the deck `deck` of the way down (0 at the
 * street, 1 on the hall's floor) and riding on down unless it is already
 * there. For `npm run shot`: the camera down the shaft and in the hall.
 * Staged on the new run by core/net/start; `stepRun` does the rest.
 * Engine-free.
 */
import { createMode } from '../guardian/mode';
import { lookRotation } from '../mission/sequencer';
import type { Run, RunRules } from '../run';
import { createLift, deckTop } from './lift';

/** `?shotlift=<0..1>`: how far down the deck starts; null without the word. */
export function pickShotLift(search: string): number | null {
	const raw = new URLSearchParams(search).get('shotlift');
	if (raw === null || raw.trim() === '') return null;
	const k = Number(raw);
	return Number.isFinite(k) ? Math.min(1, Math.max(0, k)) : null;
}

/** `run` with the machine on the hangar's deck `deck` of the way down; the same run with no hangar. */
export function liftPose(run: Run, rules: RunRules, deck: number, hangar = 0): Run {
	const s = rules.spacy;
	const g = rules.guardian;
	const i = Math.min(Math.max(0, hangar | 0), (s?.hangars.length ?? 1) - 1);
	const h = s?.hangars[i];
	if (!s || !g || !h) return run;
	const k = Math.min(1, Math.max(0, deck));
	const rider = g.tuning.footHeight;
	const craft = {
		position: { x: h.at.x, y: deckTop(h, k) + rider, z: h.at.z },
		// Into the depot: the seat behind it is toward the street, past the hall's front wall.
		orientation: lookRotation({ x: -h.out[0], y: 0, z: -h.out[1] }),
		speed: 0
	};
	const riding = k < 1;
	return {
		...run,
		arrival: run.arrival && { ...run.arrival, phase: 'flight' },
		craft,
		craftBefore: craft,
		mode: { ...createMode(), form: 'guardian', progress: 1, stand: 0, grounded: true },
		spacy: {
			...createLift(i),
			// On the deck partway down or riding, the player is in this hangar's instance (#1771).
			inside: true,
			door: 1,
			deck: k,
			ride: riding ? 'down' : null,
			light: 'green',
			rider,
			latched: riding
		}
	};
}
