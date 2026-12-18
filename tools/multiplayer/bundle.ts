/** Stub (#1586, test-first): bundles the relay into one file. */
export const RELAY_FILE = 'relay.mjs';

export interface RelayBundle {
	/** The bundled file. */
	readonly file: string;
	/** Every module it was built from, absolute. */
	readonly inputs: readonly string[];
}

export async function bundleRelay(outDir: string): Promise<RelayBundle> {
	return { file: `${outDir}/${RELAY_FILE}`, inputs: [] };
}
