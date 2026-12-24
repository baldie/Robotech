/**
 * Which pipe single player's server is across (#2432; Decision 0019, multiplayer
 * spec phase 4b). Boot-safe: the page reads only this, and fetches the client
 * that does not wait (core/net/predictClient) with the Worker, when it is picked.
 *
 * The loopback is the default until the Worker is measured on a real phone and
 * David says so: the Worker stands a second city on the page's plan (#2768,
 * core/net/worldMessage), its foes still until it has. `npm run perf:pipe`
 * measures one against the other.
 */
export type NetPipe = 'loopback' | 'worker';

/** `minds`: the page reads the foes' minds and edits them live (the AI editor), which no wire carries. */
// `sim`: `?netpipe=worker` steps the run in a Web Worker and predicts it here; the rules are the same.
export function pickNetPipe(search: string, minds = false): NetPipe {
	const word = new URLSearchParams(search).get('netpipe')?.trim().toLowerCase();
	return word === 'worker' && !minds ? 'worker' : 'loopback';
}

/** The client over `kind`: only that one is made, the loopback's at once. */
export function openNetPipe<T>(
	kind: NetPipe,
	make: { readonly loopback: () => T; readonly worker: () => Promise<T> }
): T | Promise<T> {
	return kind === 'worker' ? make.worker() : make.loopback();
}
