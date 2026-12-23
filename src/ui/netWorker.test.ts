import { describe, expect, it } from 'vitest';
import { whenReady } from './netWorker';

const said = (type: string, data?: unknown) => Object.assign(new Event(type), { data });
const outcome = (p: Promise<void>) =>
	Promise.race([
		p.then(
			() => 'ready',
			() => 'failed'
		),
		new Promise<string>((done) => setTimeout(done, 20, 'waiting'))
	]);

describe('the background server is there before the page plays on it (#2432, review)', () => {
	it('one that will not load is a failure, for the page to stay on the loopback', async () => {
		const worker = new EventTarget();
		const ready = whenReady(worker as Worker);
		worker.dispatchEvent(said('error'));
		expect(await outcome(ready)).toBe('failed');
	});

	it('is ready only when it says so', async () => {
		const worker = new EventTarget();
		const ready = whenReady(worker as Worker);
		expect(await outcome(ready)).toBe('waiting');
		worker.dispatchEvent(said('message', { kind: 'ready' }));
		expect(await outcome(ready)).toBe('ready');
	});
});
