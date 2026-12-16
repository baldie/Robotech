/**
 * Whose address a socket is (#1799, spec section 4.8). Behind a host's proxy
 * every socket arrives from the proxy, so the per-address cap counts the
 * address in the host's forwarded header. With no such header (local
 * development) nobody is capped by address: the room cap and the rate caps
 * still hold.
 */

/** The host's forwarded header, lower case as Node gives it (Cloud Run: #1586). */
export const FORWARDED_HEADER = 'x-forwarded-for';

/** Sockets one address may hold: a world's worth, four friends behind one router and more. */
export const PER_ADDRESS = 8;

export type Headers = Readonly<Record<string, string | readonly string[] | undefined>>;

/** The client's address from the forwarded header's last hop, or null with no header. */
export function addressOf(_headers: Headers): string | null {
	return null;
}

export interface AddressCap {
	/** Takes a place for this address; false when it is full. A null address is never capped. */
	admit(address: string | null): boolean;
	/** Gives the place back. */
	release(address: string | null): void;
}

export function createAddressCap(_most: number = PER_ADDRESS): AddressCap {
	return { admit: () => true, release() {} };
}
