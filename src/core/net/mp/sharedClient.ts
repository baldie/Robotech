/**
 * The page's client of a shared world (#2434; multiplayer spec sections 4.5 and
 * 4.7, phase 4b item 4): the same `NetClient` the page steps single player
 * through, over its seat in a hosted room (./client). Its own player is
 * predicted (core/net/predict) and put right by the room's snapshots; everybody
 * else is drawn from them, 100 ms back, as any other seat is.
 *
 * The world is the server's: `start` asks for no run of the page's making. It
 * gives the view the room sent, or, for a player who is missing in action in a
 * world without waves, goes in again for a new craft; with them, the room brings
 * them back once the wave is over (#3032). Of the acts only `suspend` is the page's to say.
 */
import { heardBy, type ToldEvent } from '../../players/events';
import { playerIdOf } from '../../players/world';
import { stepReads, type RunRules } from '../../run';
import { createHearing } from '../hearing';
import { handsOff, sampleInput } from '../input';
import type { InputRecord } from '../messages';
import { createPredictor } from '../predict';
import { createSnapReceiver, type SnapReceiver } from '../snapshots';
import type { NetClient } from '../transport';
import type { View } from '../view';
import type { MpClient } from './client';
import type { Screen } from './messages';
import { cleanScreen, fromWire, withSight } from './roomSight';
import { glided } from './foeGlide';
import { othersIn } from './sharedPoses';
import { toWire } from './wire';

export interface SharedClientOptions {
	readonly rules: RunRules;
	/** The page's screen now (core/net/mp/roomSight). */
	readonly screen: () => Screen;
	/** The page's player is in the world with a new craft: the camera cuts to it. */
	readonly entered?: () => void;
	/** Hears each view taken off the wire and its tick: a test's. */
	readonly taken?: (tick: number, view: View) => void;
}

export interface SharedClient extends NetClient {
	/** The world has come: `start` has a view to give. */
	readonly ready: Promise<void>;
	/** Times the page's player has come into the world: 0 before the first. */
	readonly entries: number;
	away(on: boolean): void;
}

/** What the room has said and the page's next step will take in. */
interface Word {
	/** The last record it was stepped on; null before the first. */
	readonly read: number | null;
	readonly view: View;
	readonly hash?: string;
}

/** Snapshots a page that is not stepping keeps, and what happened in them: two seconds. */
const WORDS_KEPT = 40;

export function createSharedClient(mp: MpClient, options: SharedClientOptions): SharedClient {
	const { rules } = options;
	/** Everything of the page's player in the world, from one `enter` to the next. */
	const seat = () => {
		const me = playerIdOf(mp.token ?? '');
		const predictor = createPredictor(me, (record, run, by) =>
			withSight(record, cleanScreen(options.screen()), run, by)
		);
		return { me, predictor, hearing: createHearing(me), began: 0 };
	};
	let own = seat();
	/** The world it has come into and not stepped in yet. */
	let arrived: View | null = null;
	let words: Word[] = [];
	let last: View | null = null;
	let receiver: SnapReceiver = createSnapReceiver();
	let entry = 0;
	let entries = 0;
	let tick = 0;
	let sent: InputRecord | null = null;
	/** The page's menu is open (#3029): it steps on, hands off. */
	let isAway = false;
	let isReady: () => void = () => {};
	const ready = new Promise<void>((done) => (isReady = done));

	/** The page's own ticks since the room's last word of the foes. */
	let since = 0;
	/** The predicted run as the page has it: its Intruders gone on meanwhile (./foeGlide). */
	const shown = () => (last = glided(own.predictor.run, since));

	/** The page moves over to the world it has come into. */
	const arrive = () => {
		if (!arrived) return;
		own.began = own.predictor.begin(arrived, rules);
		arrived = null;
		since = 0;
		shown();
	};
	mp.enter({
		screen: options.screen,
		get snap() {
			return receiver.tick;
		},
		take({ entry: of, read, snap, hash }) {
			if (of !== entry) {
				// Nothing said against what this page had before it went in (again).
				if (snap.base !== null) return;
				entry = of;
				receiver = createSnapReceiver();
			}
			const first = receiver.tick === null;
			const got = receiver.take(snap);
			if (!got) return;
			const { view } = got;
			options.taken?.(snap.tick, view);
			if (first) {
				own = seat();
				words = [];
				arrived = view;
				entries++;
				isReady();
				if (entries > 1) options.entered?.();
			} else words.push({ read, view, ...(hash === undefined ? {} : { hash }) });
			// The page's own ticks, not the room's: how long before its last record's step it was.
			for (const t of got.events)
				own.hearing.told(read === null ? tick : read - (snap.tick - t.tick), t.events);
			if (words.length > WORDS_KEPT) {
				words = words.slice(-1);
				own.hearing.missed();
			}
			mp.others(othersIn(view, mp.roster, snap.tick, rules));
		}
	});

	const takeIn = () => {
		since++;
		if (words.length) since = 0;
		arrive();
		for (const { read, view, hash } of words)
			own.predictor.take({
				through: read === null ? { seq: own.began } : { tick: read },
				view,
				...(hash === undefined ? {} : { hash })
			});
		words = [];
	};
	const sync = (run: View) => {
		if (run !== last) throw new Error('shared client: the run changed between steps (#2434)');
	};
	return {
		ready,
		get entries() {
			return entries;
		},
		start() {
			const over = !rules.waves && !!last?.death.mia && !arrived;
			arrive();
			if (!last) throw new Error('shared client: a start before the world has come');
			if (over) mp.reenter();
			return last;
		},
		act(run, act, by) {
			if (act.kind !== 'suspend') return run;
			sync(run);
			own.predictor.act(act, by);
			mp.letGo();
			return shown();
		},
		step(run, input, by) {
			sync(run);
			takeIn();
			const { me, predictor, hearing } = own;
			predictor.settle();
			// As the room will read it: through the wire and back.
			// The devices are read with the menu open too: what was pressed in it is spent there.
			const hands = sampleInput(input, tick, stepReads(predictor.run, by));
			const wire = toWire(isAway ? handsOff(tick) : hands);
			// Its seat freed for idling, nobody answers: it stands still rather than log steps for ever,
			// until the menu closes or, with it closed, somebody is at the controls (#3216).
			if ((isAway && mp.kicked) || !mp.hands(wire)) return heardBy(me, { run: last!, events: [] });
			sent = fromWire(wire);
			const step = predictor.step(sent, by);
			const fresh = hearing.stepped(tick, step.events as readonly ToldEvent[]);
			hearing.given(tick, fresh);
			tick++;
			const now = shown();
			if (step.held) return heardBy(me, { run: now, held: step.held, events: [] });
			return heardBy(me, { run: now, events: [...hearing.take(), ...fresh] });
		},
		clear() {
			own.predictor.clear();
		},
		away(on) {
			isAway = on;
			if (!on) mp.comeBack();
		},
		get tick() {
			return tick;
		},
		get record() {
			return sent;
		},
		get drift() {
			return own.predictor.drift;
		},
		ease: (alpha) => own.predictor.ease(alpha),
		close: () => mp.close()
	};
}
