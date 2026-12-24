/**
 * One end of a message channel that copies what crosses it (#835 slice 2): what
 * co-op's room in a SharedWorker and its pages speak through (core/net/mp/tabPipe,
 * render/mp).
 */

/** What a message event carries: the copy that crossed. */
export interface PortEvent {
	readonly data: unknown;
}

/**
 * One end of a message channel: a `MessagePort` (the browser's or node's), or a
 * worker's own global scope. `start` is a `MessagePort`'s, which queues messages
 * until it is called.
 */
export interface Port {
	postMessage(message: unknown): void;
	addEventListener(type: 'message', listener: (event: PortEvent) => void): void;
	removeEventListener(type: 'message', listener: (event: PortEvent) => void): void;
	start?(): void;
	close?(): void;
}
