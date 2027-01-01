/** The lobby's page (#4494). A stub: the tests come first. */
import type { MpClient } from '../../core/net/mp/client';

export type LobbyClient = Pick<
	MpClient,
	| 'you'
	| 'roster'
	| 'lobby'
	| 'idleWarning'
	| 'onLobby'
	| 'me'
	| 'loaded'
	| 'here'
	| 'start'
	| 'suspend'
	| 'say'
	| 'chat'
	| 'slowed'
	| 'phrase'
	| 'typing'
>;

export interface LobbyOptions {
	readonly client: LobbyClient;
	/** Where the world is: "City · wave 1". */
	readonly where: string;
	/** Of the game just lost, if they come from one. */
	readonly said?: string;
	readonly store: Pick<Storage, 'getItem' | 'setItem'> | null;
	/** False with `?mpchat=off`. */
	readonly chat: boolean;
	readonly touch: () => boolean;
	readonly pads: () => readonly (Gamepad | null)[];
	/** Leave was pressed. */
	readonly leave: () => void;
}

export interface LobbyPage {
	readonly open: boolean;
	/** The level is loaded: resolves once the game is on too, whichever comes last. */
	ready(): Promise<void>;
	/** One frame: what it shows, and the pads. Its own loop calls it. */
	frame(nowMs: number): void;
	close(): void;
}

export function openLobby(options: LobbyOptions): LobbyPage {
	document.body.append(document.createElement('dialog'));
	void options;
	return { open: false, ready: () => new Promise(() => {}), frame() {}, close() {} };
}
