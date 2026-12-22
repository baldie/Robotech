import { describe, expect, it } from 'vitest';
import { checkFlight } from './flight-check.ts';

/** A craft that answers its throttle at once, unless its flight step has stopped. */
function craft(opts: { speed: number; frozen?: boolean; deaf?: boolean; stalls?: boolean }) {
	const flown = { ok: true, elapsedMs: 30_000, frames: 70, msSinceLastFrame: 16 };
	let speed = opts.speed;
	let throttle = 50;
	const set = (to: number) => {
		if (opts.deaf) return;
		throttle = to;
		if (!opts.frozen) speed = 40 + 1.6 * to;
	};
	return {
		lever: 'The mouse wheel',
		speed: async () => String(speed),
		throttle: async () => `${throttle}%`,
		fly: async () => {
			set(100);
			return flown;
		},
		easeOff: async () => set(55),
		until: async (arrived: () => Promise<boolean>) => {
			if (opts.stalls) return { ...flown, ok: false, msSinceLastFrame: 40_000 };
			await arrived();
			return flown;
		}
	};
}

describe('checkFlight (#2645)', () => {
	it('passes a craft already at its top speed before the throttle opens', async () => {
		expect(await checkFlight(craft({ speed: 200 }))).toBeNull();
	});

	it('passes a craft still short of its top speed', async () => {
		expect(await checkFlight(craft({ speed: 198 }))).toBeNull();
	});

	it.each([120, 198, 200])('fails a flight step that has stopped at %i m/s', async (speed) => {
		expect(await checkFlight(craft({ speed, frozen: true }))).toMatch(/flight step is not running/);
	});

	it('fails a throttle that never opened', async () => {
		expect(await checkFlight(craft({ speed: 200, deaf: true }))).toMatch(
			/mouse wheel did not move the throttle/
		);
	});

	it('says so when rendering stops as the throttle eases off', async () => {
		expect(await checkFlight(craft({ speed: 200, stalls: true }))).toMatch(/Rendering stalled/);
	});
});
