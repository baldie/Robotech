// Starts a trainer worker (tools/mind/train.ts) under tsx: a worker thread
// does not inherit the parent's loader, so it registers its own.
import { register } from 'tsx/esm/api';
import { workerData } from 'node:worker_threads';

register();
await import(workerData.entry);
