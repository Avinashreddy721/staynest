import type { Context } from "hono";
import type { RealtimeEvent, RealtimeEventType } from "../../shared/types/realtime.ts";
import type { AppEnv } from "../types/app.ts";

export type RealtimeChannel =
	| { kind: "org"; organizationId: string }
	| { kind: "user"; userId: string };

export type RealtimeEmit = {
	channel: RealtimeChannel;
	type: RealtimeEventType;
	message?: string;
	entityId?: string;
};

export function channelName(channel: RealtimeChannel): string {
	return channel.kind === "org" ? `org:${channel.organizationId}` : `user:${channel.userId}`;
}

export function getRealtimeStub(env: Env, channel: RealtimeChannel) {
	const namespace = env.REALTIME;
	return namespace.get(namespace.idFromName(channelName(channel)));
}

/**
 * Best-effort fan-out. Realtime is an enhancement: a failure here must never
 * fail or slow the request that caused the change, so errors are logged only.
 */
export async function publishRealtime(env: Env, emits: readonly RealtimeEmit[]): Promise<void> {
	if (!env.REALTIME) {
		return;
	}
	const at = new Date().toISOString();
	await Promise.all(
		emits.map(async (emit) => {
			const organizationId = emit.channel.kind === "org" ? emit.channel.organizationId : undefined;
			const event: RealtimeEvent = {
				type: emit.type,
				at,
				message: emit.message,
				entityId: emit.entityId,
				organizationId,
			};
			try {
				await getRealtimeStub(env, emit.channel).fetch("https://realtime.internal/publish", {
					method: "POST",
					body: JSON.stringify(event),
				});
			} catch (error) {
				console.error(
					JSON.stringify({
						message: "realtime publish failed",
						channel: channelName(emit.channel),
						type: emit.type,
						error: error instanceof Error ? error.message : "unknown error",
					}),
				);
			}
		}),
	);
}

/** Publishes after the response is sent when an execution context exists, otherwise inline. */
export async function emitRealtime(
	c: Context<AppEnv>,
	emits: readonly RealtimeEmit[],
): Promise<void> {
	if (emits.length === 0) {
		return;
	}
	const task = publishRealtime(c.env, emits);
	try {
		c.executionCtx.waitUntil(task);
	} catch {
		// No ExecutionContext (unit tests calling app.request): finish before returning.
		await task;
	}
}
