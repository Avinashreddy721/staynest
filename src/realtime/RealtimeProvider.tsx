import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RealtimeEvent } from "../../shared/types/realtime.ts";
import { useAuth } from "../auth/useAuth.ts";
import {
	RealtimeContext,
	type RealtimeContextValue,
	type RealtimeHandler,
	type RealtimeStatus,
} from "./realtime-context.ts";

const PING_INTERVAL_MS = 25_000;
const MAX_BACKOFF_MS = 30_000;
const TOAST_MS = 7_000;

type Toast = { id: number; message: string };

function socketUrl(path: string): string {
	const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
	return `${protocol}//${window.location.host}${path}`;
}

/**
 * Keeps one WebSocket open per channel with exponential backoff reconnects and
 * a keep-alive ping. After a drop, a `realtime.resync` event tells pages to
 * reload anything they may have missed while disconnected.
 */
function useChannel(
	path: string | null,
	onEvent: (event: RealtimeEvent) => void,
	onStatus: (status: RealtimeStatus) => void,
): void {
	useEffect(() => {
		if (!path) {
			onStatus("off");
			return;
		}

		let socket: WebSocket | null = null;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;
		let pingTimer: ReturnType<typeof setInterval> | undefined;
		let stopped = false;
		let attempt = 0;
		let hasConnected = false;

		const connect = () => {
			onStatus("connecting");
			const ws = new WebSocket(socketUrl(path));
			socket = ws;

			ws.onopen = () => {
				attempt = 0;
				onStatus("live");
				pingTimer = setInterval(() => {
					if (ws.readyState === WebSocket.OPEN) {
						ws.send("ping");
					}
				}, PING_INTERVAL_MS);
				if (hasConnected) {
					onEvent({ type: "realtime.resync", at: new Date().toISOString() });
				}
				hasConnected = true;
			};

			ws.onmessage = (message) => {
				if (typeof message.data !== "string" || message.data === "pong") {
					return;
				}
				try {
					const event = JSON.parse(message.data) as RealtimeEvent;
					if (event && typeof event.type === "string") {
						onEvent(event);
					}
				} catch {
					// Ignore malformed frames.
				}
			};

			ws.onclose = () => {
				clearInterval(pingTimer);
				if (stopped) {
					return;
				}
				onStatus("offline");
				const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt) + Math.random() * 500;
				attempt += 1;
				retryTimer = setTimeout(connect, delay);
			};

			ws.onerror = () => {
				// onclose follows and handles the retry.
			};
		};

		connect();

		return () => {
			stopped = true;
			clearTimeout(retryTimer);
			clearInterval(pingTimer);
			socket?.close();
		};
		// oxlint-disable-next-line react/exhaustive-deps
	}, [path]);
}

function combine(a: RealtimeStatus, b: RealtimeStatus): RealtimeStatus {
	const statuses = [a, b].filter((status) => status !== "off");
	if (statuses.length === 0) {
		return "off";
	}
	if (statuses.every((status) => status === "live")) {
		return "live";
	}
	if (statuses.some((status) => status === "offline")) {
		return "offline";
	}
	return "connecting";
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
	const { user, activeOrganizationId, isStaffish } = useAuth();
	const handlers = useRef(new Set<RealtimeHandler>());
	const [userStatus, setUserStatus] = useState<RealtimeStatus>("off");
	const [orgStatus, setOrgStatus] = useState<RealtimeStatus>("off");
	const [toasts, setToasts] = useState<Toast[]>([]);
	const nextToastId = useRef(1);

	const dispatch = useCallback((event: RealtimeEvent) => {
		for (const handler of handlers.current) {
			handler(event);
		}
		if (event.message && event.type !== "realtime.connected" && event.type !== "realtime.resync") {
			const id = nextToastId.current++;
			setToasts((current) => [...current.slice(-3), { id, message: event.message as string }]);
			window.setTimeout(() => {
				setToasts((current) => current.filter((toast) => toast.id !== id));
			}, TOAST_MS);
		}
	}, []);

	useChannel(user ? "/api/realtime/me" : null, dispatch, setUserStatus);
	useChannel(
		user && isStaffish && activeOrganizationId
			? `/api/organizations/${activeOrganizationId}/realtime`
			: null,
		dispatch,
		setOrgStatus,
	);

	const subscribe = useCallback((handler: RealtimeHandler) => {
		handlers.current.add(handler);
		return () => {
			handlers.current.delete(handler);
		};
	}, []);

	const status = combine(userStatus, orgStatus);
	const value = useMemo<RealtimeContextValue>(() => ({ status, subscribe }), [status, subscribe]);

	return (
		<RealtimeContext.Provider value={value}>
			{children}
			<div
				aria-live="polite"
				className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
			>
				{toasts.map((toast) => (
					<button
						className="pointer-events-auto rounded-xl border border-line bg-card px-4 py-3 text-left text-sm font-medium text-ink shadow-lg"
						key={toast.id}
						onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}
						type="button"
					>
						{toast.message}
					</button>
				))}
			</div>
		</RealtimeContext.Provider>
	);
}
