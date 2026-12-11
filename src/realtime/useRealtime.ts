import { useContext, useEffect, useRef } from "react";
import type { RealtimeEvent } from "../../shared/types/realtime.ts";
import { RealtimeContext, type RealtimeContextValue } from "./realtime-context.ts";

export function useRealtime(): RealtimeContextValue {
	const value = useContext(RealtimeContext);
	if (!value) {
		throw new Error("useRealtime must be used inside <RealtimeProvider>");
	}
	return value;
}

/**
 * Reloads a resource when a matching event arrives (or after a reconnect).
 * `prefixes` match the start of the event type, e.g. "payment." or "stay.".
 * Bursts are coalesced into one reload.
 */
export function useRealtimeRefresh(reload: () => void, prefixes: readonly string[]): void {
	const { subscribe } = useRealtime();
	const reloadRef = useRef(reload);
	useEffect(() => {
		reloadRef.current = reload;
	});
	const key = prefixes.join("|");

	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const unsubscribe = subscribe((event: RealtimeEvent) => {
			const relevant =
				event.type === "realtime.resync" ||
				(event.type !== "realtime.connected" &&
					prefixes.some((prefix) => event.type.startsWith(prefix)));
			if (!relevant) {
				return;
			}
			clearTimeout(timer);
			timer = setTimeout(() => reloadRef.current(), 250);
		});
		return () => {
			clearTimeout(timer);
			unsubscribe();
		};
		// oxlint-disable-next-line react/exhaustive-deps
	}, [subscribe, key]);
}

/** Runs a callback for every event of the given type prefixes (no reload debounce). */
export function useRealtimeEvent(
	handler: (event: RealtimeEvent) => void,
	prefixes: readonly string[],
): void {
	const { subscribe } = useRealtime();
	const handlerRef = useRef(handler);
	useEffect(() => {
		handlerRef.current = handler;
	});
	const key = prefixes.join("|");

	useEffect(() => {
		return subscribe((event) => {
			if (prefixes.some((prefix) => event.type.startsWith(prefix))) {
				handlerRef.current(event);
			}
		});
		// oxlint-disable-next-line react/exhaustive-deps
	}, [subscribe, key]);
}
