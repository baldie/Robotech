// The pilot's jump heard as they hop into the Veritech (#4490): once, as they take off.
import { expect, it, vi } from 'vitest';
import { STEP_CLIPS } from '../core/audio/steps';
import { STEP_MS } from '../core/loop';
import { CLIMB } from '../render/climb';
import { createStepAudio, type FootNews } from './stepAudio';

const quiet: FootNews = { exited: false, boarded: false };
const IN: FootNews = { ...quiet, boarded: true };
const OUT: FootNews = { ...quiet, exited: true };
const JUMP: FootNews = { ...quiet, jumped: true };
const LAND: FootNews = { ...quiet, landed: 4 };

/** When (ms) the jump was heard, `news` by the tick it happens on. */
function heard(news: Readonly<Record<number, FootNews>>, ticks = 400, clockAt = (t: number) => t) {
	let now = 0;
	const at: number[] = [];
	const starts = vi.fn(() => at.push(now));
	const node = () => ({
		connect: () => undefined,
		disconnect: () => undefined,
		gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} },
		playbackRate: { value: 1 },
		start: starts
	});
	const ctx = {
		currentTime: 0,
		createBufferSource: node,
		createGain: node,
		decodeAudioData: async () => ({ duration: STEP_CLIPS.pilot_jump.seconds })
	};
	const bus = { ctx, out: {} };
	const audio = createStepAudio({ bus: () => bus } as never, { random: () => 0.5 });
	return {
		at,
		async run() {
			audio.warm();
			await vi.waitFor(() => {
				audio.jump();
				expect(starts).toHaveBeenCalled();
			});
			at.length = 0;
			for (let t = 0; t < ticks; t++) {
				now = clockAt(t) * STEP_MS;
				audio.hops(news[t], now);
			}
			return at;
		}
	};
}
vi.stubGlobal(
	'Audio',
	class {
		canPlayType = () => 'probably';
	}
);
vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
const TAKEOFF = Math.ceil(CLIMB.pushMs / STEP_MS - 1e-6);

it('sounds once a boarding, as the feet leave the ground, over repeated entries and exits', async () => {
	const at = await heard({ 10: IN, 100: OUT, 200: IN, 300: OUT, 350: IN }).run();
	expect(at.map((ms) => Math.round(ms / STEP_MS))).toEqual([10, 200, 350].map((t) => t + TAKEOFF));
});

it('never doubles up with a jump still in the air, and does sound after one landed', async () => {
	expect(await heard({ 10: JUMP, 20: IN }).run()).toHaveLength(1);
	expect(await heard({ 10: JUMP, 40: LAND, 45: IN }).run()).toHaveLength(2);
});

it('has none for getting out, for out again before the hop, or for the run before', async () => {
	expect(await heard({ 10: OUT }).run()).toEqual([]);
	expect(await heard({ 10: IN, 14: OUT }).run()).toEqual([]);
	// A new run begun before the hop: its clock starts over.
	expect(await heard({ 100: IN }, 400, (t) => (t < 104 ? t : t - 104)).run()).toEqual([]);
});
