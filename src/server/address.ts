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
export function addressOf(headers: Headers): string | null {
	const value = headers[FORWARDED_HEADER];
	const line = typeof value === 'string' ? value : value?.at(-1);
	const last = line?.split(',').at(-1)?.trim();
	return last ? last : null;
}

export interface AddressCap {
	/** Takes a place for this address; false when it is full. A null address is never capped. */
	admit(address: string | null): boolean;
	/** Gives the place back. */
	release(address: string | null): void;
}

export function createAddressCap(most: number = PER_ADDRESS): AddressCap {
	const held = new Map<string, number>();
	return {
		admit(address) {
			if (address === null) return true;
			const n = held.get(address) ?? 0;
			if (n >= most) return false;
			held.set(address, n + 1);
			return true;
		},
		release(address) {
			if (address === null) return;
			const n = (held.get(address) ?? 0) - 1;
			if (n > 0) held.set(address, n);
			else held.delete(address);
		}
	};
}
