/**
 * Page wiring for the Cyclone's engine (#4284, #3721): David's own files, for
 * the one ridden and for one rolling on by itself (#3816), off the run's drive.
 */
import { engineHeard, revsNow } from '../core/audio/cycloneEngine';
import type { MovedCar } from '../core/drive';
import { lazySound } from './lazySound';
import { frameSoundEnded, setDataset, type SoundWire, type SoundWireDeps } from './soundWire';

export default function wireCycloneEngineAudio(deps: SoundWireDeps): SoundWire {
	const engine = lazySound(
		() =>
			import('./cycloneEngineAudio').then(({ createCycloneEngineAudio }) =>
				createCycloneEngineAudio(deps.engine)
			),
		'The Cyclone engine is unavailable:',
		{ onReady: (audio) => audio.warm() }
	);
	/** The sim clock at the last rev: it is not played again for a while. */
	let revvedMs: number | null = null;
	const silence = () => {
		revvedMs = null;
		engine.current?.stop();
		setDataset('cycloneEngine', '');
	};
	return {
		step({ step, run }) {
			if (!run.tank || !step.drive) return;
			// Got on with its tank empty (#4095): it does not start.
			if (step.drive.in?.dry) engine.current?.fail();
			const { drive, clock } = step.run;
			if (revsNow(step.drive.step, drive, clock, revvedMs)) {
				revvedMs = clock;
				engine.current?.rev();
			}
		},
		frame(ctx) {
			const { run, rules, inCity, paused, seenEar } = ctx;
			if (!run.tank || !rules.drive) return;
			if (frameSoundEnded(ctx)) return silence();
			const audio = engine.want();
			const { code, tuning } = rules.drive;
			const { top } = tuning.classes.cyclone;
			const d = run.drive;
			// Labouring in the soft sand (#3445).
			const bog = (at: { readonly x: number; readonly z: number }) =>
				rules.storm?.bogAt(at.x, at.z) ?? 0;
			const alone = (c: MovedCar) => ({
				at: c,
				engine: engineHeard(
					{ cls: 'cyclone', vx: c.vx ?? 0, vz: c.vz ?? 0, boost: 0 },
					true,
					top,
					bog(c)
				)
			});
			audio?.frame(
				paused
					? null
					: {
							engine: engineHeard(d, !!d && code.engineOn(d), top, d ? bog(d) : 0),
							loose: inCity ? (run.cars ?? []).filter(code.runsLoose).map(alone) : [],
							ear: seenEar
						}
			);
			const now = audio?.sounding;
			setDataset('cycloneEngine', now?.engine ? 'ridden' : now?.loose ? 'loose' : '');
		},
		reset: silence
	};
}
