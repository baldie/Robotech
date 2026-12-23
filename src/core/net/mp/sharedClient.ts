/** The page's client of a shared world (#2434). */
import type { RunRules } from '../../run';
import type { NetClient } from '../transport';
import type { View } from '../view';
import type { MpClient } from './client';
import type { Screen } from './messages';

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
}

export function createSharedClient(
	mp: MpClient,
	options: SharedClientOptions
): SharedClient | null {
	void mp;
	void options;
	return null;
}
