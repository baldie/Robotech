import { describe, expect, it, vi } from 'vitest';
import { createLiftDeckAudio } from './liftDeckAudio';

interface RecordedOsc {
	type: string;
	startedAt: number | null;
	stoppedAt: number | null;
}

function makeFakeBus() {
	const oscs: RecordedOsc[] = [];
	const param = () => ({
		value: 0,
		setValueAtTime: vi.fn(),
		linearRampToValueAtTime: vi.fn(),
		exponentialRampToValueAtTime: vi.fn(),
		setTargetAtTime: vi.fn(),
		cancelScheduledValues: vi.fn()
	});
	const node = () => ({ connect: vi.fn().mockReturnThis(), disconnect: vi.fn() });
	const ctx = {
		currentTime: 1,
		createGain: () => ({ ...node(), gain: param() }),
		createBiquadFilter: () => ({ ...node(), type: '', frequency: param(), Q: param() }),
		createStereoPanner: () => ({ ...node(), pan: param() }),
		createOscillator: () => {
			const rec: RecordedOsc = { type: '', startedAt: null, stoppedAt: null };
			return {
				...node(),
				get type() {
					return rec.type;
				},
				set type(v: string) {
					rec.type = v;
				},
				frequency: param(),
				onended: null as (() => void) | null,
				start: vi.fn((t = 0) => {
					rec.startedAt = t;
					oscs.push(rec);
				}),
				stop: vi.fn((t: number) => {
					rec.stoppedAt = t;
				})
			};
		}
	} as unknown as AudioContext;
	return { bus: { ctx, out: node() as unknown as AudioNode }, ctx, oscs };
}

const ear = {
	eye: { x: 0, y: 1, z: 5 },
	target: { x: 0, y: 1, z: 0 },
	up: { x: 0, y: 1, z: 0 }
};

const rising = {
	phase: 'rising' as const,
	at: { x: 0, y: 1, z: 0 },
	progress: 0.4,
	reach: 60
};

describe('createLiftDeckAudio (#2228, #3655)', () => {
	it('stops the continuous hydraulic groan while paused and resumes without a spurious latch clunk', () => {
		const fake = makeFakeBus();
		const audio = createLiftDeckAudio({ bus: () => fake.bus });

		// Cycle starts: 2 finite latch oscillators (triangle + square) + 2 continuous groan oscillators (sawtooth + sine).
		audio.frame(rising, ear, true);
		expect(fake.oscs.filter((o) => o.stoppedAt === null)).toHaveLength(2);
		const latchesBeforePause = fake.oscs.filter((o) => o.type === 'triangle').length;
		expect(latchesBeforePause).toBe(1);

		// Pausing freezes the lift sample in `phase: 'rising'`, but `live = false` must stop both groan oscillators.
		for (let i = 0; i < 10; i++) audio.frame(rising, ear, false);
		expect(fake.oscs.filter((o) => o.stoppedAt === null)).toHaveLength(0);
		expect(fake.oscs.filter((o) => o.type === 'triangle')).toHaveLength(latchesBeforePause);

		// Unpausing mid-travel restarts the groan smoothly without re-firing the metallic latch clunk.
		audio.frame(rising, ear, true);
		expect(fake.oscs.filter((o) => o.stoppedAt === null)).toHaveLength(2);
		expect(fake.oscs.filter((o) => o.type === 'triangle')).toHaveLength(latchesBeforePause);

		// Reaching the stops silences the groan and fires the stop thud once.
		const stopped = { ...rising, phase: 'stopped' as const, progress: 1 };
		const beforeStopCount = fake.oscs.length;
		audio.frame(stopped, ear, true);
		expect(fake.oscs.filter((o) => o.stoppedAt === null)).toHaveLength(0);
		const thuds = fake.oscs.slice(beforeStopCount).filter((o) => o.type === 'sine');
		expect(thuds).toHaveLength(1);
		expect(thuds[0]!.stoppedAt).not.toBeNull();
	});

	it('suppresses latch while paused, preserves opening phase across pause, and resets to idle when sample clears', () => {
		const fake = makeFakeBus();
		const audio = createLiftDeckAudio({ bus: () => fake.bus });
		const opening = { ...rising, phase: 'opening' as const, progress: 0 };

		// Paused before any cue played: stays silent and does not fire latch yet.
		audio.frame(opening, ear, false);
		expect(fake.oscs).toHaveLength(0);

		// Unpausing fires the latch once; no groan during opening.
		audio.frame(opening, ear, true);
		expect(fake.oscs.filter((o) => o.type === 'triangle')).toHaveLength(1);
		expect(fake.oscs.filter((o) => o.stoppedAt === null)).toHaveLength(0);

		// Pause and resume while bay doors are still opening: no duplicate latch.
		audio.frame(opening, ear, false);
		audio.frame(opening, ear, true);
		expect(fake.oscs.filter((o) => o.type === 'triangle')).toHaveLength(1);

		// Transition into rising starts the groan without another latch.
		audio.frame(rising, ear, true);
		expect(fake.oscs.filter((o) => o.type === 'triangle')).toHaveLength(1);
		expect(fake.oscs.filter((o) => o.stoppedAt === null)).toHaveLength(2);

		// Ending / resetting with null sample stops the groan and returns phase to idle for the next cycle.
		audio.frame(null, ear, false);
		expect(fake.oscs.filter((o) => o.stoppedAt === null)).toHaveLength(0);

		audio.frame(rising, ear, true);
		expect(fake.oscs.filter((o) => o.type === 'triangle')).toHaveLength(2);
		expect(fake.oscs.filter((o) => o.stoppedAt === null)).toHaveLength(2);
	});
});
