/**
 * How a fight went, a line a step (#3865): the nightly run on David's PC times
 * the same scripted fight every night, and two nights only compare while it
 * plays out the same. A line is the step's clock, the core events that happened
 * in it, how many foes there are, and where everything stands to the metre.
 *
 * Render only reads: it watches the steps and changes nothing. Off until the
 * bench turns it on, so the frame probe costs nobody else anything.
 */
import { allFoes } from '../core/body/foes';
import type { Run } from '../core/run';
import { happened } from './frameCapture';

/** What a line reads of the run: every body that moves. */
export type Played = Pick<Run, 'clock' | 'craft' | 'foot' | 'drive' | 'scouts' | 'lead' | 'waves'>;

export interface PlayLog {
	/** Starts (or stops) writing, from nothing. */
	watch(on: boolean): void;
	/** One fixed step, after it. */
	step(run: Played, step: object): void;
	/** The lines since the last take. */
	take(): string[];
}

interface Spot {
	readonly x: number;
	readonly y?: number;
	readonly z: number;
}

const sum = (at: Spot) => at.x + (at.y ?? 0) * 3 + at.z * 7;

/** One step in one line. Events are in name order, so a build that lists them otherwise writes the same. */
export function playLine(run: Played, step: object): string {
	const fields = step as Record<string, unknown>;
	const events: string[] = [];
	for (const key in fields) if (key !== 'run' && happened(fields[key])) events.push(key);
	let foes = 0;
	let there = 0;
	for (const foe of allFoes(run))
		if (foe) {
			foes++;
			there += sum(foe.position);
		}
	for (const scout of run.scouts ?? []) {
		foes++;
		there += sum(scout.position);
	}
	const at = sum(run.drive ?? (run.foot ?? run.craft).position);
	return `${Math.round(run.clock)} ${events.sort().join(',')} ${foes} ${Math.round(there)} ${Math.round(at)}`;
}

export function createPlayLog(): PlayLog {
	let on = false;
	let lines: string[] = [];
	return {
		watch(next) {
			on = next;
			lines = [];
		},
		step(run, step) {
			if (on) lines.push(playLine(run, step));
		},
		take() {
			const out = lines;
			lines = [];
			return out;
		}
	};
}
