import { describe, expect, it, vi } from 'vitest';
import { INVID_HEARD } from '../core/audio/invid';
import { createHealth } from '../core/combat/damage';
import type { InvidDeed } from '../core/earth/invidActs';
import type { Scout } from '../core/earth/scout';
import { createInvidAudio } from './invidAudio';

const EAR = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
const param = () => ({ value: 0, setTargetAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
interface Node {
	to?: unknown;
	connect(to: unknown): unknown;
	disconnect(): void;
}
const node = (): Node => ({
	connect(to) {
		this.to = to;
		return to;
	},
	disconnect() {}
});

function world(indoors = true) {
	const sources: { loop: boolean; onended: (() => void) | null; stop: () => void }[] = [];
	const panners: Node[] = [];
	const ctx = {
		state: 'running',
		currentTime: 0,
		createBuffer: (_: number, n: number, rate: number) => ({
			duration: n / rate,
			getChannelData: () => new Float32Array(n)
		}),
		createBufferSource() {
			const s = { ...node(), playbackRate: param(), loop: false, onended: null, start: vi.fn() };
			const source = { ...s, stop: vi.fn() };
			sources.push(source);
			return source;
		},
		createGain: () => ({ ...node(), gain: param() }),
		createStereoPanner() {
			const p = { ...node(), pan: param() };
			panners.push(p);
			return p;
		}
	};
	const [out, outside] = [node(), node()];
	const bus = { ctx, out, ...(indoors ? { outside } : {}) };
	const work: (() => void)[] = [];
	const audio = createInvidAudio({ bus: () => bus as never }, 'crab', {
		random: () => 0.5,
		later: (w) => void work.push(w)
	});
	const make = () => {
		while (work.length) work.shift()!();
	};
	return { audio, make, sources, panners, out, outside };
}
const scout = (id: number, more: object = {}) =>
	({
		id,
		position: { x: 0, y: 0, z: 3 },
		speed: 5,
		health: createHealth('grunt'),
		alert: { state: 'unaware' },
		...more
	}) as unknown as Scout;
const did = (what: InvidDeed, id = 1) => [{ id, what, at: { x: 0, y: 0, z: 3 } }];

describe('the Scouts’ voice played (#3433)', () => {
	it('is not ready till its sounds are made and plays nothing before', () => {
		const { audio, make, sources } = world();
		expect(audio.ready).toBe(false);
		audio.step(did('raise'));
		audio.frame(0, [scout(1)], EAR);
		expect(sources).toHaveLength(0);
		make();
		expect(audio.ready).toBe(true);
		audio.frame(16, [scout(1)], EAR);
		expect(sources).toHaveLength(0);
	});

	it('plays behind the walls, where there are any', () => {
		for (const indoors of [true, false]) {
			const w = world(indoors);
			w.make();
			w.audio.step(did('raise'));
			w.audio.frame(0, [scout(1)], EAR);
			expect(w.audio.heard.plays).toEqual({ raise: 1 });
			expect(w.panners[0]!.to).toBe(indoors ? w.outside : w.out);
		}
	});

	it('holds no more of a sound than its voices, and lets them go as they end', () => {
		const { audio, make, sources } = world();
		make();
		for (let k = 0; k < 10; k++) {
			audio.step(did('raise'));
			audio.frame(k * 100, [scout(1)], EAR);
		}
		expect(sources).toHaveLength(INVID_HEARD.sounds.raise.voices.desktop);
		sources[0]!.onended!();
		audio.step(did('raise'));
		audio.frame(2000, [scout(1)], EAR);
		expect(sources).toHaveLength(INVID_HEARD.sounds.raise.voices.desktop + 1);
	});

	it('keeps one flying going till it lands, and stops it when the game is paused', () => {
		const { audio, make, sources } = world();
		make();
		const flying = [scout(1, { flight: { phase: 'air' } })];
		audio.frame(0, flying, EAR);
		audio.frame(16, flying, EAR);
		expect(sources).toHaveLength(1);
		expect(audio.heard.loops).toBe(1);
		audio.frame(32, null, EAR);
		expect(audio.heard.loops).toBe(0);
		expect(sources[0]!.stop).toHaveBeenCalled();
	});
});
