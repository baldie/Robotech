/**
 * The page of a player who is down in a shared world with waves (#3032;
 * multiplayer spec section 8.2): whom they watch until they are back, and what
 * the MIA screen says meanwhile. Part of the shared world's chunk.
 */
import type { BoomCast, ChaseView } from '../../core/camera/chase';
import { inSpacyHangar } from '../../core/city/spacyHangar';
import type { MpClient, RemotePlayer } from '../../core/net/mp/client';
import { belowInHangar } from '../../core/net/mp/hangarView';
import { createWatch, upIn } from '../../core/net/mp/watch';
import type { View } from '../../core/net/view';
import type { PlaceWorld } from '../../core/place/place';
import type { MiaWait } from '../hud/mia';

export interface Downed {
	/**
	 * Each frame: the eye behind whom they watch, or null (alive, under the
	 * stamp, or nobody is up). `ms` is how long the MIA screen has run.
	 */
	frame(
		run: View,
		ms: number | null,
		nowMs: number,
		dtMs: number,
		cast: BoomCast | null,
		footCast?: BoomCast | null
	): ChaseView | null;
	/** The last frame watched somebody: the picture runs on, where the MIA screen holds it. */
	readonly watching: boolean;
	/** Whom the last frame watched. */
	readonly who: RemotePlayer | null;
	/** A press, or a tap: on to the next of them. */
	next(): void;
	/** What the MIA screen says for `run`. */
	wait(run: View): MiaWait;
}

const aboveHangar = (places: PlaceWorld | null | undefined, r: RemotePlayer): boolean =>
	!belowInHangar(places, r.pose) && !places?.hangars.some((h) => inSpacyHangar(h, r.pose));

export function createDowned(
	mp: Pick<MpClient, 'remotes' | 'roster'>,
	places: PlaceWorld | null = null
): Downed {
	const watch = createWatch();
	return {
		frame: (run, ms, nowMs, dtMs, cast, footCast = null) => {
			void footCast;
			return watch.frame({
				ms,
				others: ms === null ? [] : mp.remotes(nowMs).filter((r) => aboveHangar(places, r)),
				up: upIn(run.players, mp.roster),
				dtMs,
				cast
			});
		},
		get watching() {
			return watch.who !== null;
		},
		get who() {
			return watch.who;
		},
		next: () => watch.next(),
		wait: ({ waves, death }) => ({
			lostAt: waves?.over === 'mia' ? waves.index + 1 : null,
			watching: watch.who?.name ?? null,
			many: watch.many,
			cleared: (!!waves && waves.phase !== 'fighting') || !!death.mia?.deserted
		})
	};
}
