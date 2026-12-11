import { createContext } from "react";
import type { RealtimeEvent } from "../../shared/types/realtime.ts";

export type RealtimeStatus = "off" | "connecting" | "live" | "offline";

export type RealtimeHandler = (event: RealtimeEvent) => void;

export type RealtimeContextValue = {
	status: RealtimeStatus;
	/** Registers a listener for every pushed event. Returns an unsubscribe function. */
	subscribe: (handler: RealtimeHandler) => () => void;
};

export const RealtimeContext = createContext<RealtimeContextValue | null>(null);
