import { DurableObject } from "cloudflare:workers";

/**
 * One Durable Object instance per realtime channel ("org:<id>" or "user:<id>").
 *
 * Uses the WebSocket Hibernation API, so an idle channel costs nothing while
 * the sockets stay open. The hub does no authorization itself: the Worker only
 * forwards an upgrade after checking the session and membership, and only the
 * Worker can reach the internal `/publish` endpoint through the binding.
 */
export class RealtimeHub extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		// Keep-alive pings are answered without waking the object.
		this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
	}

	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);

		if (request.method === "POST" && url.pathname === "/publish") {
			const payload = await request.text();
			let delivered = 0;
			for (const socket of this.ctx.getWebSockets()) {
				try {
					socket.send(payload);
					delivered += 1;
				} catch {
					// A socket that is already closing is cleaned up by webSocketClose.
				}
			}
			return Response.json({ delivered });
		}

		if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
			const pair = new WebSocketPair();
			const client = pair[0];
			const server = pair[1];
			this.ctx.acceptWebSocket(server);
			server.send(JSON.stringify({ type: "realtime.connected", at: new Date().toISOString() }));
			return new Response(null, { status: 101, webSocket: client });
		}

		return new Response("Not found", { status: 404 });
	}

	// Clients only send "ping" (auto-answered). Anything else is ignored.
	webSocketMessage(): void {}

	webSocketClose(socket: WebSocket, code: number, reason: string): void {
		try {
			socket.close(code, reason);
		} catch {
			// Already closed.
		}
	}

	webSocketError(socket: WebSocket): void {
		try {
			socket.close(1011, "error");
		} catch {
			// Already closed.
		}
	}
}
