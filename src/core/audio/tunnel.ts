/**
 * Boulevard tunnel acoustics (#2225): flying, stomping, or driving into Macross
 * City's 40 m boulevard tunnel (#671) shifts engine, gunfire, footsteps, and
 * car audio into a tight concrete-and-steel resonance (~35 ms slapback echo
 * plus a warm low-mid body boost) that snaps back to open air outside.
 *
 * Ships behind an Experimental toggle (`?tunnelacoustics=on`), off by default.
 * Pure, engine-free. Numbers are guesses for David's ear (Taste.md, audio).
 */
import { TUNNEL, type Tunnel } from '../city/tunnel';

export const TUNNEL_AUDIO = {
	/** Slapback echo delay time (seconds): ~35 ms concrete tunnel reflection. Guess. */
	delayS: 0.035,
	/** Slapback feedback gain: low, tight decay without ringing. Guess. */
	feedback: 0.28,
	/** Low-mid body boost shelf corner (Hz). Guess. */
	shelfHz: 320,
	/** Low-mid body boost gain (dB) when inside the tunnel. Guess. */
	shelfDb: 4.5,
	/** Dry path gain inside the tunnel. Guess. */
	dryGain: 0.95,
	/** Wet slapback path gain inside the tunnel. Guess. */
	wetGain: 0.42,
	/** Seconds to glide in or out of the tunnel acoustics. Guess. */
	glideS: 0.18
} as const;

/** Time constant that gets a setTargetAtTime glide ~95% of the way in TUNNEL_AUDIO.glideS. */
export const TUNNEL_AUDIO_TAU = TUNNEL_AUDIO.glideS / 3;

export interface TunnelMix {
	readonly dry: number;
	readonly wet: number;
	readonly shelfDb: number;
}

/** Whether `at` is inside the covered boulevard tunnel (between portals, wall to wall, under the roof slab). */
export function inTunnel(
	t: Tunnel | null | undefined,
	at: { readonly x: number; readonly y: number; readonly z: number }
): boolean {
	if (!t) return false;
	if (at.z <= t.z0 || at.z >= t.z1) return false;
	const [w, e] = t.mouths;
	if (at.x < w.portal || at.x > e.portal) return false;
	return at.y >= t.road - 2 && at.y < -TUNNEL.roof / 2;
}

/** The tunnel bus's dry/wet mix and low-mid shelf boost: bypassed outside, resonant inside. */
export function tunnelMix(inside: boolean): TunnelMix {
	return inside
		? { dry: TUNNEL_AUDIO.dryGain, wet: TUNNEL_AUDIO.wetGain, shelfDb: TUNNEL_AUDIO.shelfDb }
		: { dry: 1, wet: 0, shelfDb: 0 };
}

/**
 * Tunnel acoustics experiment (#2225): off by default, `?tunnelacoustics=on` turns it on.
 * Tag: view (audio mix only; never changes simulation rules).
 */
export function pickTunnelAudio(search: string): boolean {
	const raw = new URLSearchParams(search).get('tunnelacoustics')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}
