/** Stub (#2432): which pipe single player's server is across. */
export type NetPipe = 'loopback' | 'worker';
export function pickNetPipe(_search: string, _minds = false): NetPipe {
	return 'loopback';
}
export async function openNetPipe<T>(
	_kind: NetPipe,
	make: { readonly loopback: () => T; readonly worker: () => Promise<T> }
): Promise<T> {
	await Promise.resolve();
	return make.loopback();
}
