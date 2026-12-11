/**
 * Realtime events pushed over WebSockets.
 *
 * Staff connect to an organization channel; residents and applicants connect to
 * their own user channel. Events are hints: clients refetch through the normal
 * authorized API, so an event never carries private data beyond a short message.
 */
export type RealtimeEventType =
	| "realtime.connected"
	/** Client-only: emitted after a dropped connection comes back, so pages reload what they missed. */
	| "realtime.resync"
	| "application.submitted"
	| "application.approved"
	| "application.rejected"
	| "application.withdrawn"
	| "payment.created"
	| "payment.submitted"
	| "payment.paid"
	| "payment.rejected"
	| "payment.void"
	| "stay.changed"
	| "inventory.changed"
	| "subscription.changed";

export type RealtimeEvent = {
	type: RealtimeEventType;
	at: string;
	message?: string;
	entityId?: string;
	organizationId?: string;
};
