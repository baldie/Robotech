/**
 * The local server's Web Worker (#835 slice 2, Decision 0017): the one
 * authoritative sim off the page's thread. It loads only `src/core`, never
 * Babylon or the page (`server.worker.test.ts` walks its imports to prove it),
 * so a phone pays for no engine twice.
 *
 * Not started by the game yet: a worker's server holds no run or rules until
 * it can build them from data on its own side (the plan's slice 2
 * prerequisites). Until then single player steps through the same-thread
 * loopback (core/net/transport).
 */
import { servePort, type Port } from './port';
import { createLocalServer } from './server';

servePort(self as unknown as Port, createLocalServer());
