import {
	createBedRoute,
	deleteBedRoute,
	getBedRoute,
	listBedsRoute,
	searchBedsRoute,
	updateBedRoute,
} from "../routes/beds.ts";
import {
	createPropertyRoute,
	deletePropertyRoute,
	getPropertyRoute,
	listPropertiesRoute,
	updatePropertyRoute,
} from "../routes/properties.ts";
import {
	createRoomRoute,
	deleteRoomRoute,
	getRoomRoute,
	listRoomsRoute,
	updateRoomRoute,
} from "../routes/rooms.ts";
import { requireOrganizationMembership } from "../services/authorization-service.ts";
import {
	createBed,
	getBed,
	listBeds,
	removeBed,
	searchBeds,
	updateBed,
} from "../services/bed-service.ts";
import {
	createProperty,
	getProperty,
	listProperties,
	removeProperty,
	updateProperty,
} from "../services/property-service.ts";
import {
	createRoom,
	getRoom,
	listRooms,
	removeRoom,
	updateRoom,
} from "../services/room-service.ts";
import type { AppOpenApi } from "../types/app.ts";

export function mountInventoryRoutes(app: AppOpenApi): void {
	// ---- Properties ----
	app.openapi(listPropertiesRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const query = c.req.valid("query");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await listProperties(c.env.DB, membership, query), 200);
	});

	app.openapi(createPropertyRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await createProperty(c.env.DB, membership, body), 201);
	});

	app.openapi(getPropertyRoute, async (c) => {
		const { organizationId, propertyId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getProperty(c.env.DB, membership, propertyId), 200);
	});

	app.openapi(updatePropertyRoute, async (c) => {
		const { organizationId, propertyId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await updateProperty(c.env.DB, membership, propertyId, body), 200);
	});

	app.openapi(deletePropertyRoute, async (c) => {
		const { organizationId, propertyId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await removeProperty(c.env.DB, membership, propertyId), 200);
	});

	// ---- Rooms ----
	app.openapi(listRoomsRoute, async (c) => {
		const { organizationId, propertyId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await listRooms(c.env.DB, membership, propertyId), 200);
	});

	app.openapi(createRoomRoute, async (c) => {
		const { organizationId, propertyId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await createRoom(c.env.DB, membership, propertyId, body), 201);
	});

	app.openapi(getRoomRoute, async (c) => {
		const { organizationId, roomId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getRoom(c.env.DB, membership, roomId), 200);
	});

	app.openapi(updateRoomRoute, async (c) => {
		const { organizationId, roomId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await updateRoom(c.env.DB, membership, roomId, body), 200);
	});

	app.openapi(deleteRoomRoute, async (c) => {
		const { organizationId, roomId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await removeRoom(c.env.DB, membership, roomId), 200);
	});

	// ---- Beds ----
	app.openapi(searchBedsRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const query = c.req.valid("query");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await searchBeds(c.env.DB, membership, query), 200);
	});

	app.openapi(listBedsRoute, async (c) => {
		const { organizationId, roomId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await listBeds(c.env.DB, membership, roomId), 200);
	});

	app.openapi(createBedRoute, async (c) => {
		const { organizationId, roomId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await createBed(c.env.DB, membership, roomId, body), 201);
	});

	app.openapi(getBedRoute, async (c) => {
		const { organizationId, bedId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getBed(c.env.DB, membership, bedId), 200);
	});

	app.openapi(updateBedRoute, async (c) => {
		const { organizationId, bedId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await updateBed(c.env.DB, membership, bedId, body), 200);
	});

	app.openapi(deleteBedRoute, async (c) => {
		const { organizationId, bedId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await removeBed(c.env.DB, membership, bedId), 200);
	});
}
