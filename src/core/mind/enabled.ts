/**
 * Learned enemies' switch (#627): `?learned=on`, the word Options >
 * Experimental > Learned enemies stands for. Its own module so main.ts can
 * read it without pulling the mind (core/mind/learned) into the main chunk.
 */
export function learnedEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('learned')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}
