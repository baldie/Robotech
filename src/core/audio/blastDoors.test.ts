import { describe, expect, it } from 'vitest';
import { DOORS, stepDoors } from '../arrival/doors';
import {
	BLAST_CLIP,
	BLAST_DOORS,
	BLAST_IDLE,
	blastGain,
	pickBlastDoors,
	stepBlastCue,
	type BlastCue
} from './blastDoors';

/** Runs the doors frame by frame toward each `want` in turn, collecting the cues. */
function run(wants: readonly { want: boolean; ms: number; snap?: boolean }[], frameMs = 16) {
	let open = 0;
	let state: BlastCue = BLAST_IDLE;
	const cues: string[] = [];
	for (const { want, ms, snap } of wants) {
		for (let t = 0; t < ms; t += frameMs) {
			open = snap ? (want ? 1 : 0) : stepDoors(open, want, frameMs);
			const next = stepBlastCue(state, open);
			state = next.state;
			if (next.cue) cues.push(next.cue);
		}
	}
	return cues;
}

describe('blast doors cue (#658)', () => {
	it('starts once per opening, however many frames the doors take', () => {
		expect(run([{ want: true, ms: DOORS.openMs * 2 }])).toEqual(['start']);
	});

	it('plays nothing on closing', () => {
		expect(
			run([
				{ want: true, ms: DOORS.openMs + 100 },
				{ want: false, ms: DOORS.closeMs + 100 }
			])
		).toEqual(['start']);
	});

	it('starts again for each wave the doors open for', () => {
		const wave = [
			{ want: true, ms: DOORS.openMs + 500 },
			{ want: false, ms: DOORS.closeMs + 500 }
		];
		expect(run([...wave, ...wave, ...wave])).toEqual(['start', 'start', 'start']);
	});

	it('cuts an opening the doors turn back from, and starts afresh when they reopen', () => {
		expect(
			run([
				{ want: true, ms: DOORS.openMs / 2 },
				{ want: false, ms: 300 },
				{ want: true, ms: DOORS.openMs * 2 }
			])
		).toEqual(['start', 'cut', 'start']);
	});

	it('holds through a paused frame mid-travel', () => {
		let state: BlastCue = BLAST_IDLE;
		const cues: (string | null)[] = [];
		for (const open of [0.1, 0.2, 0.2, 0.2, 0.3, 1, 1]) {
			const next = stepBlastCue(state, open);
			state = next.state;
			cues.push(next.cue);
		}
		expect(cues).toEqual(['start', null, null, null, null, null, null]);
	});

	it('starts once when the doors snap open under the arrival black', () => {
		expect(run([{ want: true, ms: 500, snap: true }])).toEqual(['start']);
	});

	it('is silent with the doors shut', () => {
		expect(run([{ want: false, ms: 3000 }])).toEqual([]);
	});
});

describe('blast doors level (#658)', () => {
	it('lands at its LUFS near the doors, under the SDF-1 alarm', () => {
		const lufsAt = (d: number) => BLAST_CLIP.lufs + 20 * Math.log10(blastGain(d));
		expect(lufsAt(0)).toBeCloseTo(BLAST_DOORS.lufs, 6);
		expect(lufsAt(BLAST_DOORS.near)).toBeCloseTo(BLAST_DOORS.lufs, 6);
		expect(BLAST_DOORS.lufs).toBeLessThan(-25);
	});

	it('falls off as 1/distance past `near`', () => {
		expect(blastGain(BLAST_DOORS.near * 4)).toBeCloseTo(blastGain(0) / 4, 9);
	});

	it('holds while the doors travel and fits inside what the file has left', () => {
		expect(BLAST_DOORS.holdS).toBeCloseTo(DOORS.openMs / 1000, 9);
		expect(BLAST_DOORS.offsetS + BLAST_DOORS.holdS + BLAST_DOORS.fadeS).toBeLessThanOrEqual(
			BLAST_CLIP.seconds
		);
	});
});

describe('pickBlastDoors (#658)', () => {
	it('is on by default; ?doorsfx=off, 0 or false silences it', () => {
		expect(pickBlastDoors('')).toBe(true);
		expect(pickBlastDoors('?doorsfx=on')).toBe(true);
		expect(pickBlastDoors('?doorsfx=off')).toBe(false);
		expect(pickBlastDoors('?doorsfx=0')).toBe(false);
		expect(pickBlastDoors('?doorsfx=FALSE')).toBe(false);
	});
});
