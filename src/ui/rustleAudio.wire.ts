/**
 * Page wiring for the Flowers of Life's rustle as they turn (#3228) and as the
 * player pushes through them (#3371, #3721).
 */
import type { Ear } from '../core/audio/intruder';
import { tramChimePan } from '../core/audio/tram';
import type { Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';
import { lazySound } from './lazySound';
import type { SoundWire } from './soundWire';

export interface RustleWire extends SoundWire {
	frameTurning(
		turning: { readonly at: Vec3; readonly share: number } | null,
		ear: Ear | null
	): void;
}

export function wireRustleAudio(engine: EngineAudio): RustleWire {
	const rustle = lazySound(
		() =>
			import('./rustleAudio').then((loaded) => ({
				audio: loaded.createRustleAudio(engine),
				share: loaded.rustleShare
			})),
		'The rustle is unavailable:'
	);
	return {
		step({ step }) {
			if (step.brushed) void rustle.load().then((loaded) => loaded?.audio.push());
		},
		frameTurning(turning, ear) {
			if (turning) void rustle.load();
			const loaded = rustle.current;
			if (!loaded) return;
			const off =
				turning && ear ? Math.hypot(turning.at.x - ear.eye.x, turning.at.z - ear.eye.z) : 0;
			const level = turning ? turning.share * loaded.share(off) : 0;
			loaded.audio.frame(level, turning ? tramChimePan(turning.at, ear) : 0);
		}
	};
}
