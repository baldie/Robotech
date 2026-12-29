// Every building inside (#629, standard since #919): the insides of all the
// buildings round about, each drawn whole behind its windows, which the city
// leaves clear for them (CityView.seeInto), each window's own pane standing in
// for the glass, translucent (#650, interiorView PANE_FRAGMENT). One set for the whole visit,
// shared by the pilot on foot (footStage) and the Veritech (main.ts), so
// getting out or back in never rebuilds what is already there.
//
// What is drawn is what the stream holds (core/city/stream ALL_INTERIORS):
// built a slice at a time within the frame's few milliseconds, nearest first.
// A window shows its rooms only once they are drawn; until then it is painted,
// as ever, so a building still being built never shows a hole.
import type { Scene } from '@babylonjs/core/scene';
import { drawnAround, type StreamTuning } from '../../core/city/stream';
import { warmAround } from '../../core/onfoot/warm';
import type { FootWorld } from '../../core/onfoot/world';
import { localeOf } from '../../core/world/locale';
import type { CityView } from './index';
import { createInsideViews, viewsShare, type InsideViews } from './insideViews';
import type { CityLook } from './looks';
import type { CeilingLights } from '../../core/city/ceilingLights';

/**
 * Above this height (m) the Veritech stops bringing insides in: from high over
 * the city a window is a few pixels. What is held stays drawn until it is left
 * behind. Pacing guess, not yet seen by David.
 */
export const ALL_HIGH = 160;

/**
 * On low power, faster than this (m/s on plan) nothing new is begun: a phone
 * cannot build insides as fast as the fighter passes them, so it spends
 * nothing trying, and draws what it holds. Desktops build on at any speed.
 */
export const ALL_FAST_LOW_POWER = 40;

export interface AllInsides {
	readonly views: InsideViews;
	/**
	 * This frame, from (x, y, z): the stream focused there (below ALL_HIGH),
	 * a slice of building, and every held inside in reach drawn whole;
	 * `current` furnished (the pilot's building), `lobbies` as #410's.
	 */
	frame(
		x: number,
		y: number,
		z: number,
		budgetMs: number,
		current?: number,
		lobbies?: readonly number[],
		lobbyTriangles?: number
	): void;
	/**
	 * What is drawn and held now, for a headless check:
	 * `buildings,triangles,held,pending,mean ms,worst ms` (the last two: this
	 * code's own time a frame, over the last 120 frames).
	 */
	said(): string;
	/** Nothing drawn, every window painted: the city left behind. Reusable. */
	clear(): void;
	dispose(): void;
}

export function createAllInsides(
	scene: Scene,
	world: FootWorld,
	city: CityView,
	look: CityLook,
	tuning: StreamTuning,
	{
		offices = false,
		wrecks = false,
		lights = null,
		lowPower = false,
		now = () => performance.now()
	}: {
		offices?: boolean;
		wrecks?: boolean;
		lights?: CeilingLights | null;
		lowPower?: boolean;
		/**
		 * The clock (ms) the frame's budget and the speed on plan are read by:
		 * performance.now in the game; a test passes a fake one so what is built
		 * a frame never hangs on how busy the machine is (#817).
		 */
		now?: () => number;
	} = {}
): AllInsides {
	/** Where the last frame was from, and when: the speed on plan. */
	let last: { x: number; z: number; t: number } | null = null;
	const views = createInsideViews(scene, world, look, {
		offices,
		sliced: true,
		wrecks,
		lights,
		// Its windows clear, the panes stand in for the glass (#650).
		street: true
	});
	const onEarth = !localeOf(world.layout).shell;
	let seen = -1;
	/** The milliseconds spent here over the last frames, for a headless check. */
	const spent: number[] = [];
	const tell = () => {
		if (views.version === seen) return;
		seen = views.version;
		city.seeInto?.(views.drawn());
	};
	return {
		views,
		frame(x, y, z, budgetMs, current = -1, lobbies = [], lobbyTriangles = Infinity) {
			const t0 = now();
			const dt = last ? (t0 - last.t) / 1000 : 0;
			const speed = last && dt > 0 ? Math.hypot(x - last.x, z - last.z) / dt : 0;
			last = { x, z, t: t0 };
			const busy = lowPower && speed > ALL_FAST_LOW_POWER;
			if (!busy) {
				if (y < ALL_HIGH) world.interiors.focus(x, z);
				world.interiors.step(budgetMs / 2, now);
			}
			const reach = drawnAround(world.interiors, world.layout, x, z, tuning.drop);
			const drawn = views.drawn();
			const around = busy
				? // One half built is finished (#2704), not thrown away to be begun again.
					reach.filter((id) => drawn.has(id) || id === current || views.started(id))
				: reach;
			views.frame(current, lobbies, viewsShare(budgetMs, now() - t0), now, lobbyTriangles, around);
			tell();
			// On Earth the armour's missiles look in at open doorways down the street (#3800):
			// the houses' furniture planned ahead, every floor (#3810), in what is left of the frame's share.
			if (onEarth && !busy)
				warmAround(world.interiors, null, x, y, z, budgetMs - (now() - t0), {
					offices,
					reach: Infinity,
					everyFloor: true,
					now
				});
			spent.push(now() - t0);
			if (spent.length > 120) spent.shift();
		},
		said() {
			const { buildings, triangles } = views.stats();
			const mean = spent.length ? spent.reduce((a, b) => a + b, 0) / spent.length : 0;
			const worst = spent.length ? Math.max(...spent) : 0;
			return `${buildings},${triangles},${world.interiors.size},${world.interiors.pending},${mean.toFixed(2)},${worst.toFixed(1)}`;
		},
		clear() {
			last = null;
			views.frame(-1, [], 0);
			world.interiors.unfocus();
			tell();
		},
		dispose() {
			views.dispose();
			tell();
		}
	};
}
