// The budget's server (#3905): typed stub, written test-first.
import { serveDir } from '../visual/serve.ts';

export interface ServedH2 {
	url: string;
	/** For Chromium's --ignore-certificate-errors-spki-list. */
	spki: string;
	state: { root: string; full: number; checked: number };
	close(): Promise<void>;
}

export async function serveH2(dir: string): Promise<ServedH2> {
	const s = await serveDir(dir, { gzip: true });
	return { url: s.url, spki: '', state: { root: dir, full: 0, checked: 0 }, close: s.close };
}
