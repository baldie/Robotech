import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineAudio } from './engineAudio';
import type { SoundFrameCtx } from './soundWire';

const audio = vi.hoisted(() => ({
	warm: vi.fn(),
	play: vi.fn(() => true),
	stop: vi.fn()
}));
vi.mock('./armourChangeAudio', () => ({ createArmourChangeAudio: () => audio }));

import { wireArmourChangeAudio } from './armourChangeAudio.wire';

const film = { fold: vi.fn(), stopFold: vi.fn() };
const onEarth = { run: { tank: {} }, rules: { drive: {} } } as unknown as SoundFrameCtx;

async function ready() {
	const w = wireArmourChangeAudio({ film } as unknown as EngineAudio);
	w.frame!(onEarth);
	await vi.waitFor(() => expect(audio.warm).toHaveBeenCalled());
	return w;
}

beforeEach(() => {
	vi.clearAllMocks();
	audio.play.mockReturnValue(true);
});

describe('wireArmourChangeAudio (#3447)', () => {
	it.each(['up', 'down'] as const)(
		'changing %s plays David’s sound and never the Veritech transform',
		async (way) => {
			const w = await ready();
			w.change(750, way, 750);
			expect(audio.play).toHaveBeenCalledExactlyOnceWith(way);
			expect(film.fold).not.toHaveBeenCalled();
			expect(film.stopFold).toHaveBeenCalledOnce();
		}
	);

	it('stands in the Veritech transform only while the files are not ready', async () => {
		const w = await ready();
		audio.play.mockReturnValue(false);
		w.change(300, 'up', 750);
		expect(film.fold).toHaveBeenCalledExactlyOnceWith(300, 750);
	});
});
