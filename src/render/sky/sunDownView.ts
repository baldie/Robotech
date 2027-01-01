/**
 * The sun going down over the Earth town (#4264, standard since #4344): takes the
 * light core/earth/sunDown asks for and gives it to everything drawn. Omitted only
 * with `?sundown=off`.
 *
 * The town's look (`movingLight`) is changed in place, so what is made later takes it as
 * it is by then; what is made already is told, its uniforms set again. The colours go in
 * steps too small to see. The sun itself, whose every move draws the shadow map of the
 * whole town again, goes in `SUN_STEPS` from one light to the next.
 */
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color4, Vector3 } from '@babylonjs/core/Maths/math';
import type { Scene } from '@babylonjs/core/scene';
import { sunStep, type SunNow } from '../../core/earth/sunDown';
import type { Waves } from '../../core/waves/waves';
import { rigOf } from '../city/shadowRig';
import { sunAt, townLookAt, type MovingLight } from '../city/townLight';
import { DAY_SKY } from '../groups';
import { paintSky } from './daySky';

/** How many times the sun moves from one light to the next, and the shadows with it. */
export const SUN_STEPS = 8;
/** How many times the colours change in that. */
const COLOUR_STEPS = 96;

export interface SunDownView {
	/** This frame's waves and the run's clock (ms). Before the storm's own frame (./storm), which lays its dust over the haze. */
	frame(waves: Waves | null | undefined, clock: number): void;
	/** The light drawn now, 0 the afternoon to 2 sunset, and how often the sun has moved. */
	stats(): { readonly light: number; readonly moves: number };
}

const put = (to: [number, number, number], from: readonly [number, number, number]) => {
	[to[0], to[1], to[2]] = from;
};

export function createSunDown(scene: Scene, look: MovingLight): SunDownView {
	let now: SunNow | null = null;
	let coloured = 0;
	let stood = 0;
	let moves = 0;

	function relight(light: number, sun: number) {
		const next = townLookAt(light);
		const turned = sun !== stood;
		if (turned) {
			put(look.key, sunAt(townLookAt(sun).height));
			stood = sun;
			moves++;
		}
		put(look.haze, next.haze);
		put(look.sun.lit, next.lit);
		put(look.sun.shade, next.shade);
		look.sun.keep = next.keep;

		const values: Readonly<Record<string, Vector3>> = {
			key: new Vector3(...look.key),
			haze: new Vector3(...look.haze),
			// A room's, which no shadow map covers (city/index `LOW_SUN`).
			sunTone: new Vector3(...look.sun.lit),
			sunShade: new Vector3(...look.sun.shade)
		};
		// The paints that haze through a plugin (city/hazePlugin) read the look itself.
		for (const m of scene.materials) {
			if (!(m instanceof ShaderMaterial)) continue;
			const { uniforms } = m.options;
			for (const name in values) if (uniforms.includes(name)) m.setVector3(name, values[name]!);
		}
		const sky = scene.getMeshByName(DAY_SKY)?.material as ShaderMaterial | undefined;
		if (sky) {
			paintSky(sky, next.sky);
			sky.setVector3('horizon', values['haze']!);
			// The disc goes down smoothly: it draws nothing again.
			sky.setVector3('sun', new Vector3(...sunAt(next.height)));
		}
		const storm = scene.getMaterialByName('sandstorm') as ShaderMaterial | null;
		storm?.setVector3('sun', values['key']!);
		scene.clearColor = new Color4(...look.haze, 1);
		rigOf(scene)?.relight(turned);
	}

	return {
		frame(waves, clock) {
			now = sunStep(now, waves, clock);
			const light = Math.round(now.light * COLOUR_STEPS) / COLOUR_STEPS;
			if (light === coloured) return;
			coloured = light;
			relight(light, Math.round(now.light * SUN_STEPS) / SUN_STEPS);
		},
		stats: () => ({ light: coloured, moves })
	};
}
