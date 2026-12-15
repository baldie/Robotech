/**
 * Which tab pipe a page uses (#1556): a SharedWorker holding the room, or
 * where there is none, a BroadcastChannel answered by the page holding a Web
 * Lock. Null where neither can run.
 */
export interface PipeEnv {
	readonly SharedWorker?: unknown;
	readonly BroadcastChannel?: unknown;
	readonly locks?: unknown;
}

export function pickPipe(env: PipeEnv): 'shared' | 'broadcast' | null {
	// Stub (#1556, test first).
	void env;
	return null;
}
