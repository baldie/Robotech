/**
 * The last leg's soot (#1710): when a building reaches its last leg, a few
 * big black smears climb its wall from the heads of its burning windows,
 * where the fire inside has licked out and up. In the wreck scorch's style
 * (#788): the same pool of marks and the same sooty, ragged look, stood up on
 * the wall and drawn taller than wide.
 *
 * - **Where.** Over a few of its burning windows (core/city/burnWindows), the
 *   first with a storey's wall over them: the smear rises from the window's head,
 *   as wide as the window, cut at the wall's ends and its top.
 * - **How long.** Until the building comes down: its marks go at its `fall`
 *   (#581), as the hits' marks on it do. A new run clears them.
 * - **Cheap.** A ring of SOOT_STREAKS.cap marks, two triangles each, one draw
 *   call (render/wreckScorchView): core/city/fxBudget's `sootStreaks`.
 *
 * Engine-free: render/city/ruinStageView lays them at the `stage: 'lastLeg'`
 * event. Every number here is a taste guess (colour-lighting, ship-and-log).
 */
import type { WreckScorch } from '../combat/wreckScorch';
import type { BurnWindow } from './burnWindows';

export const SOOT_STREAKS = {
	/** Marks the ring holds, the retiring ones too. */
	cap: { desktop: 14, lowPower: 6 },
	/** Windows a building's last leg smears, of its burning ones. */
	perBuilding: { desktop: 4, lowPower: 2 },
	/** A smear's half-width over its window's (m), and its least and most. */
	widen: 1.3,
	half: [1, 3.4] as const,
	/** Its height over its width: the view draws it this much taller. */
	stretch: 1.9,
	/** How much of its height stands over the window's head. */
	above: 0.6,
	/** Metres below the head it starts: over the frame's top. */
	under: 0.25,
	/** Wall (m) a window wants over its head to be smeared first: a top floor's is cut by the roof. */
	room: 2.5
} as const;

const tier = (lowPower: boolean) => (lowPower ? 'lowPower' : 'desktop');

/** The ring's slots on this tier. */
export const sootStreakCap = (lowPower: boolean): number => SOOT_STREAKS.cap[tier(lowPower)];

/** How many windows a last leg smears on this tier. */
export const sootPerBuilding = (lowPower: boolean): number =>
	SOOT_STREAKS.perBuilding[tier(lowPower)];

/**
 * Which of a building's burning windows its last leg smears, `n` of them:
 * the first with room over their heads, then the rest, in their order.
 */
export function sootWindows(burning: readonly BurnWindow[], n: number): BurnWindow[] {
	const roomy = burning.filter((w) => w.top - w.head >= SOOT_STREAKS.room);
	const rest = burning.filter((w) => w.top - w.head < SOOT_STREAKS.room);
	return [...roomy, ...rest].slice(0, n);
}

/**
 * The smear over burning window `w`: on its wall, facing out, rising from its
 * head, cut to the wall. The mark's `size` is its half-width; the view
 * stretches it SOOT_STREAKS.stretch times up the wall, and its clip `v` is in
 * those stretched metres.
 */
export function sootStreak(w: BurnWindow): Omit<WreckScorch, 'born' | 'retired'> {
	const s = SOOT_STREAKS;
	const size = Math.min(s.half[1], Math.max(s.half[0], w.half * s.widen));
	const tall = size * s.stretch;
	const y = w.head + tall * (2 * s.above - 1);
	// Its own x runs along the wall, so that cross(normal, x) is straight up.
	const [ox, oz] = w.out;
	// The wall's ends, along that x: one way or the other along the wall's run.
	const d = oz * w.along[0] - ox * w.along[1] >= 0 ? 1 : -1;
	const ends = [w.left * d, w.right * d];
	return {
		x: w.x,
		y,
		z: w.z,
		nx: ox,
		ny: 0,
		nz: oz,
		tx: oz,
		ty: 0,
		tz: -ox,
		size,
		u0: Math.max(-size, Math.min(...ends)),
		u1: Math.min(size, Math.max(...ends)),
		v0: w.head - s.under - y,
		v1: Math.max(w.head - s.under - y, w.top - y)
	};
}
