/**
 * Into a joined world behind the join cover (#2876): its code, its city, the
 * city drawn once, then the world itself, and only then the cover down. The
 * order is the point: a shared world has the player in it from `enter` on, so
 * the long wait comes before that and they never fly blind.
 */
import type { JoinCover } from './joinCover';
import { AWAY_TOO_LONG, NO_ANSWER, watchAway } from './turnedAway';

/** Said on the title when the server goes before the city is built. */
export const LOST_WORLD = 'Lost the connection to that world.';

/** The room lets a page go that says nothing for five seconds (core/net/mp/room). */
const KEEP_ALIVE_MS = 1000;

export interface JoinSteps<L, C> {
	/** The code the world needs. */
	load(): Promise<L>;
	/** The city, built in one go. */
	build(loaded: L): C;
	/** Everything in the city drawn once, or given up waiting for. */
	ready(): Promise<unknown>;
	/** The world's game is on (#4494): a lobby is waited out here, the level in. */
	begun?(): Promise<unknown>;
	/** The page moves over to the world. */
	enter(loaded: L, city: C): Promise<void>;
	/** The first frames of the world itself. */
	drawn(): Promise<unknown>;
	/** The page starts over, at the title, which says `why`. */
	reload(why: string): void;
}

/**
 * Rejects when the join came to nothing and the title can come back: the caller
 * shows it, then lowers the cover. A server gone once the city stands, or a world
 * that will not have the page (#3196: its seat freed for idling, the socket still
 * open), starts the page over instead, still black: the deck would have a city
 * standing in it. The title then says why (#3344).
 */
export async function enterBehind<L, C>(
	joined: {
		readonly client: { keepAlive(): void; readonly kicked?: 'idle' | 'closed' | null };
		readonly link: { readonly open: boolean; onClose(listener: () => void): void };
	},
	cover: JoinCover,
	steps: JoinSteps<L, C>
): Promise<void> {
	const { client, link } = joined;
	let lost = !link.open;
	const gone = new Promise<'gone'>((resolve) => {
		if (lost) resolve('gone');
		link.onClose(() => {
			lost = true;
			resolve('gone');
		});
	});
	const away = watchAway();
	/** Its seat freed and the player back to be told: no use drawing a city it is not in. */
	let freed = false;
	let giveUp: () => void = () => {};
	const givenUp = new Promise<void>((resolve) => (giveUp = resolve));
	const beat = setInterval(() => {
		client.keepAlive();
		if (client.kicked && !away.hidden) {
			freed = true;
			giveUp();
		}
	}, KEEP_ALIVE_MS);
	try {
		const loaded = await Promise.race([steps.load(), gone.then(() => null)]);
		if (lost || loaded === null) throw new Error(LOST_WORLD);
		const city = steps.build(loaded);
		const entered = steps
			.ready()
			.then(() => (lost || freed ? undefined : steps.begun?.()))
			.then(() => (lost || freed ? undefined : steps.enter(loaded, city)));
		let failed = false;
		await Promise.race([entered, gone, givenUp]).catch((error: unknown) => {
			failed = true;
			console.error('Could not enter the world: starting over', error);
		});
		if (lost || failed || freed) {
			// Its end is the page's: nobody waits on it now.
			entered.catch(() => {});
			steps.reload(
				client.kicked === 'idle' || away.long ? AWAY_TOO_LONG : lost ? LOST_WORLD : NO_ANSWER
			);
			return;
		}
	} finally {
		clearInterval(beat);
		away.stop();
	}
	await steps.drawn();
	cover.lower();
}
