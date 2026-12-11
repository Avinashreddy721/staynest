import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import type {
	BedResponse,
	RoomGender,
	RoomResponse,
	RoomStatus,
} from "../../../shared/types/inventory.ts";
import { useOrganizationId } from "../../auth/useAuth.ts";
import {
	Alert,
	Badge,
	Button,
	ConfirmDialog,
	EmptyState,
	ErrorState,
	LoadingBlock,
	Modal,
	PageHeader,
	SelectField,
	StatusBadge,
	TextField,
} from "../../components/ui/index.tsx";
import { errorMessage, fieldErrorsOf } from "../../lib/api.ts";
import { emptyToNull, genderLabel } from "../../lib/format.ts";
import { formatMoney, minorToRupeesInput, rupeesToMinor } from "../../lib/money.ts";
import { inventoryApi, type BedInput } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import { hasErrors, validateMax, validateRequired, validateSlugCode, type Errors } from "../../lib/validation.ts";
import { PropertyFormModal } from "./PropertiesPage.tsx";

export function PropertyDetailPage() {
	const organizationId = useOrganizationId();
	const { propertyId = "" } = useParams();

	const property = useResource(
		() => inventoryApi.getProperty(organizationId, propertyId),
		[organizationId, propertyId],
	);
	const rooms = useResource(
		() => inventoryApi.listRooms(organizationId, propertyId),
		[organizationId, propertyId],
	);

	const [editingProperty, setEditingProperty] = useState(false);
	const [roomModal, setRoomModal] = useState<RoomResponse | "new" | null>(null);
	const [deletingRoom, setDeletingRoom] = useState<RoomResponse | null>(null);
	const [deleteBusy, setDeleteBusy] = useState(false);
	const [deleteError, setDeleteError] = useState<string | null>(null);

	function refreshAll() {
		property.reload();
		rooms.reload();
	}

	async function confirmDeleteRoom() {
		if (!deletingRoom) {
			return;
		}
		setDeleteBusy(true);
		setDeleteError(null);
		try {
			await inventoryApi.deleteRoom(organizationId, deletingRoom.id);
			setDeletingRoom(null);
			refreshAll();
		} catch (caught) {
			setDeleteError(errorMessage(caught, "Unable to delete room"));
		} finally {
			setDeleteBusy(false);
		}
	}

	if (property.loading && !property.data) {
		return <LoadingBlock label="Loading property" />;
	}
	if (property.error && !property.data) {
		return <ErrorState error={property.error} onRetry={property.reload} />;
	}
	if (!property.data) {
		return null;
	}
	const data = property.data;

	return (
		<>
			<p className="mb-3 text-sm">
				<Link className="font-semibold text-sage hover:underline" to="/admin/properties">
					← All properties
				</Link>
			</p>
			<PageHeader
				actions={
					<>
						<Button onClick={() => setEditingProperty(true)} variant="secondary">
							Edit property
						</Button>
						<Button onClick={() => setRoomModal("new")}>Add room</Button>
					</>
				}
				subtitle={
					<span className="flex flex-wrap items-center gap-2">
						<span className="font-mono text-xs">{data.code}</span>
						<StatusBadge status={data.status} />
						<Badge>{genderLabel(data.accommodationGender)}</Badge>
						{data.foodIncluded ? <Badge tone="good">Meals included</Badge> : null}
						<span>
							{data.roomCount} rooms · {data.bedCount} beds
						</span>
					</span>
				}
				title={data.name}
			/>

			{rooms.loading && !rooms.data ? <LoadingBlock label="Loading rooms" /> : null}
			{rooms.error && !rooms.data ? <ErrorState error={rooms.error} onRetry={rooms.reload} /> : null}
			{rooms.data && rooms.data.items.length === 0 ? (
				<EmptyState action={<Button onClick={() => setRoomModal("new")}>Add a room</Button>} title="No rooms yet">
					Rooms hold beds. Add a room, then add its beds.
				</EmptyState>
			) : null}

			{rooms.data && rooms.data.items.length > 0 ? (
				<ul className="space-y-4">
					{rooms.data.items.map((room) => (
						<RoomCard
							key={room.id}
							onChanged={refreshAll}
							onDelete={() => {
								setDeleteError(null);
								setDeletingRoom(room);
							}}
							onEdit={() => setRoomModal(room)}
							room={room}
						/>
					))}
				</ul>
			) : null}

			{editingProperty ? (
				<PropertyFormModal
					onClose={() => setEditingProperty(false)}
					onSaved={() => {
						setEditingProperty(false);
						refreshAll();
					}}
					property={data}
				/>
			) : null}

			{roomModal ? (
				<RoomFormModal
					onClose={() => setRoomModal(null)}
					onSaved={() => {
						setRoomModal(null);
						refreshAll();
					}}
					propertyId={propertyId}
					room={roomModal === "new" ? null : roomModal}
				/>
			) : null}

			<ConfirmDialog
				busy={deleteBusy}
				confirmLabel="Delete room"
				error={deleteError}
				onCancel={() => setDeletingRoom(null)}
				onConfirm={confirmDeleteRoom}
				open={deletingRoom !== null}
				title="Delete this room?"
			>
				<p>
					Room <strong>{deletingRoom?.name}</strong> will be removed. Rooms that still have beds or stay
					history can’t be deleted. Set them to inactive instead.
				</p>
			</ConfirmDialog>
		</>
	);
}

function RoomCard({
	room,
	onEdit,
	onDelete,
	onChanged,
}: {
	room: RoomResponse;
	onEdit: () => void;
	onDelete: () => void;
	onChanged: () => void;
}) {
	const organizationId = useOrganizationId();
	const [expanded, setExpanded] = useState(false);

	return (
		<li className="rounded-2xl border border-line bg-card">
			<div className="flex flex-wrap items-center justify-between gap-4 p-5">
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-2">
						<h2 className="font-display text-xl font-semibold">{room.name}</h2>
						<StatusBadge status={room.status} />
						<Badge>{genderLabel(room.accommodationGender)}</Badge>
					</div>
					<p className="mt-1 text-sm text-ink/60">
						<span className="font-mono text-xs">{room.code}</span>
						{room.floorLabel ? ` · Floor ${room.floorLabel}` : ""} · {room.availableBedCount} of{" "}
						{room.bedCount} beds free
					</p>
					<p className="mt-0.5 text-sm text-ink/60">
						{room.monthlyRentMinor !== null ? `${formatMoney(room.monthlyRentMinor)} / month` : "Rent not set"}
						{room.securityDepositMinor !== null ? ` · ${formatMoney(room.securityDepositMinor)} deposit` : ""}
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button aria-expanded={expanded} onClick={() => setExpanded((value) => !value)} size="sm">
						{expanded ? "Hide beds" : `Beds (${room.bedCount})`}
					</Button>
					<Button onClick={onEdit} size="sm" variant="secondary">
						Edit
					</Button>
					<Button onClick={onDelete} size="sm" variant="ghost">
						Delete
					</Button>
				</div>
			</div>
			{expanded ? (
				<div className="border-t border-line bg-paper/50 p-5">
					<BedPanel
						onChanged={() => {
							onChanged();
						}}
						organizationId={organizationId}
						roomId={room.id}
					/>
				</div>
			) : null}
		</li>
	);
}

function BedPanel({
	organizationId,
	roomId,
	onChanged,
}: {
	organizationId: string;
	roomId: string;
	onChanged: () => void;
}) {
	const { data, error, loading, reload } = useResource(
		() => inventoryApi.listBeds(organizationId, roomId),
		[organizationId, roomId],
	);
	const [bedModal, setBedModal] = useState<BedResponse | "new" | null>(null);
	const [deleting, setDeleting] = useState<BedResponse | null>(null);
	const [deleteBusy, setDeleteBusy] = useState(false);
	const [deleteError, setDeleteError] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);
	const [updatingId, setUpdatingId] = useState<string | null>(null);

	function changed() {
		reload();
		onChanged();
	}

	async function setStatus(bed: BedResponse, status: BedInput["status"]) {
		setActionError(null);
		setUpdatingId(bed.id);
		try {
			await inventoryApi.updateBed(organizationId, bed.id, { status });
			changed();
		} catch (caught) {
			setActionError(errorMessage(caught, "Unable to update bed"));
		} finally {
			setUpdatingId(null);
		}
	}

	async function confirmDelete() {
		if (!deleting) {
			return;
		}
		setDeleteBusy(true);
		setDeleteError(null);
		try {
			await inventoryApi.deleteBed(organizationId, deleting.id);
			setDeleting(null);
			changed();
		} catch (caught) {
			setDeleteError(errorMessage(caught, "Unable to delete bed"));
		} finally {
			setDeleteBusy(false);
		}
	}

	return (
		<div>
			<div className="mb-4 flex items-center justify-between gap-3">
				<h3 className="text-sm font-bold tracking-wide text-ink/60 uppercase">Beds</h3>
				<Button onClick={() => setBedModal("new")} size="sm">
					Add bed
				</Button>
			</div>
			{actionError ? <Alert className="mb-3" tone="error">{actionError}</Alert> : null}
			{loading && !data ? <LoadingBlock label="Loading beds" /> : null}
			{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
			{data && data.items.length === 0 ? (
				<p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink/60">
					No beds in this room yet.
				</p>
			) : null}
			{data && data.items.length > 0 ? (
				<ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{data.items.map((bed) => (
						<li className="rounded-xl border border-line bg-card p-3.5" key={bed.id}>
							<div className="flex items-center justify-between gap-2">
								<p className="font-mono text-sm font-bold uppercase">{bed.label}</p>
								<StatusBadge status={bed.status} />
							</div>
							<div className="mt-3 flex flex-wrap items-center gap-2">
								{bed.status === "occupied" ? (
									<span className="text-xs text-ink/55">Occupied by an active stay</span>
								) : (
									<select
										aria-label={`Status for bed ${bed.label}`}
										className="rounded-lg border border-line bg-white px-2 py-1 text-xs font-semibold"
										disabled={updatingId === bed.id}
										onChange={(event) => setStatus(bed, event.target.value as BedInput["status"])}
										value={bed.status}
									>
										<option value="available">Available</option>
										<option value="reserved">Reserved</option>
										<option value="out_of_service">Out of service</option>
									</select>
								)}
								<button
									className="ml-auto text-xs font-semibold text-ink/60 hover:text-ink"
									onClick={() => setBedModal(bed)}
									type="button"
								>
									Rename
								</button>
								<button
									className="text-xs font-semibold text-clay hover:underline"
									onClick={() => {
										setDeleteError(null);
										setDeleting(bed);
									}}
									type="button"
								>
									Delete
								</button>
							</div>
						</li>
					))}
				</ul>
			) : null}

			{bedModal ? (
				<BedFormModal
					bed={bedModal === "new" ? null : bedModal}
					onClose={() => setBedModal(null)}
					onSaved={() => {
						setBedModal(null);
						changed();
					}}
					roomId={roomId}
				/>
			) : null}

			<ConfirmDialog
				busy={deleteBusy}
				confirmLabel="Delete bed"
				error={deleteError}
				onCancel={() => setDeleting(null)}
				onConfirm={confirmDelete}
				open={deleting !== null}
				title="Delete this bed?"
			>
				<p>
					Bed <strong className="font-mono uppercase">{deleting?.label}</strong> will be removed. Beds with
					stay history can’t be deleted. Mark them out of service instead.
				</p>
			</ConfirmDialog>
		</div>
	);
}

function BedFormModal({
	bed,
	roomId,
	onClose,
	onSaved,
}: {
	bed: BedResponse | null;
	roomId: string;
	onClose: () => void;
	onSaved: () => void;
}) {
	const organizationId = useOrganizationId();
	const [label, setLabel] = useState(bed?.label ?? "");
	const [status, setStatus] = useState<Exclude<BedResponse["status"], "occupied">>(
		bed && bed.status !== "occupied" ? bed.status : "available",
	);
	const [error, setError] = useState<string | undefined>();
	const [formError, setFormError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const problem = validateSlugCode(label, "Label", 16);
		setError(problem);
		setFormError(null);
		if (problem) {
			return;
		}
		setSaving(true);
		try {
			if (bed) {
				await inventoryApi.updateBed(organizationId, bed.id, {
					label: label.trim().toLowerCase(),
					...(bed.status === "occupied" ? {} : { status }),
				});
			} else {
				await inventoryApi.createBed(organizationId, roomId, { label: label.trim().toLowerCase(), status });
			}
			onSaved();
		} catch (caught) {
			setError(fieldErrorsOf(caught).label);
			setFormError(errorMessage(caught, "Unable to save bed"));
			setSaving(false);
		}
	}

	return (
		<Modal
			footer={
				<>
					<Button disabled={saving} onClick={onClose} variant="secondary">
						Cancel
					</Button>
					<Button form="bed-form" loading={saving} type="submit">
						{bed ? "Save" : "Add bed"}
					</Button>
				</>
			}
			onClose={saving ? () => undefined : onClose}
			open
			title={bed ? "Edit bed" : "Add bed"}
		>
			<form className="space-y-4" id="bed-form" noValidate onSubmit={handleSubmit}>
				{formError ? <Alert tone="error">{formError}</Alert> : null}
				<TextField
					error={error}
					hint="Short, e.g. a1, b2, lower-1."
					label="Bed label"
					maxLength={16}
					onChange={(event) => setLabel(event.target.value)}
					required
					value={label}
				/>
				{bed?.status === "occupied" ? null : (
					<SelectField
						label="Status"
						onChange={(event) => setStatus(event.target.value as typeof status)}
						value={status}
					>
						<option value="available">Available</option>
						<option value="reserved">Reserved</option>
						<option value="out_of_service">Out of service</option>
					</SelectField>
				)}
			</form>
		</Modal>
	);
}

type RoomField = "name" | "code" | "floorLabel" | "monthlyRent" | "securityDeposit";

function RoomFormModal({
	room,
	propertyId,
	onClose,
	onSaved,
}: {
	room: RoomResponse | null;
	propertyId: string;
	onClose: () => void;
	onSaved: () => void;
}) {
	const organizationId = useOrganizationId();
	const [name, setName] = useState(room?.name ?? "");
	const [code, setCode] = useState(room?.code ?? "");
	const [floorLabel, setFloorLabel] = useState(room?.floorLabel ?? "");
	const [gender, setGender] = useState<RoomGender>(room?.accommodationGender ?? "men");
	const [status, setStatus] = useState<RoomStatus>(room?.status ?? "active");
	const [monthlyRent, setMonthlyRent] = useState(minorToRupeesInput(room?.monthlyRentMinor));
	const [securityDeposit, setSecurityDeposit] = useState(minorToRupeesInput(room?.securityDepositMinor));
	const [errors, setErrors] = useState<Errors<RoomField>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<RoomField> = {};
		const checks: Array<[RoomField, string | undefined]> = [
			["name", validateRequired(name, "Name")],
			["code", validateSlugCode(code, "Code", 32)],
			["floorLabel", validateMax(floorLabel, "Floor", 32)],
		];
		for (const [key, message] of checks) {
			if (message) {
				next[key] = message;
			}
		}
		const rentMinor = monthlyRent.trim() ? rupeesToMinor(monthlyRent) : null;
		const depositMinor = securityDeposit.trim() ? rupeesToMinor(securityDeposit) : null;
		if (monthlyRent.trim() && rentMinor === null) {
			next.monthlyRent = "Enter an amount in rupees, for example 6500";
		}
		if (securityDeposit.trim() && depositMinor === null) {
			next.securityDeposit = "Enter an amount in rupees, for example 10000";
		}
		setErrors(next);
		setFormError(null);
		if (hasErrors(next)) {
			return;
		}
		const body = {
			monthlyRentMinor: rentMinor,
			securityDepositMinor: depositMinor,
			name: name.trim(),
			code: code.trim().toLowerCase(),
			floorLabel: emptyToNull(floorLabel),
			accommodationGender: gender,
			status,
		};
		setSaving(true);
		try {
			if (room) {
				await inventoryApi.updateRoom(organizationId, room.id, body);
			} else {
				await inventoryApi.createRoom(organizationId, propertyId, body);
			}
			onSaved();
		} catch (caught) {
			const fields = fieldErrorsOf(caught);
			setErrors({ name: fields.name, code: fields.code, floorLabel: fields.floorLabel });
			setFormError(errorMessage(caught, "Unable to save room"));
			setSaving(false);
		}
	}

	return (
		<Modal
			footer={
				<>
					<Button disabled={saving} onClick={onClose} variant="secondary">
						Cancel
					</Button>
					<Button form="room-form" loading={saving} type="submit">
						{room ? "Save changes" : "Create room"}
					</Button>
				</>
			}
			onClose={saving ? () => undefined : onClose}
			open
			title={room ? "Edit room" : "Add room"}
		>
			<form className="grid gap-4 sm:grid-cols-2" id="room-form" noValidate onSubmit={handleSubmit}>
				{formError ? <Alert className="sm:col-span-2" tone="error">{formError}</Alert> : null}
				<TextField error={errors.name} label="Name" maxLength={120} onChange={(e) => setName(e.target.value)} required value={name} />
				<TextField
					error={errors.code}
					hint="Lowercase, numbers, hyphens."
					label="Code"
					maxLength={32}
					onChange={(e) => setCode(e.target.value)}
					required
					value={code}
				/>
				<TextField error={errors.floorLabel} label="Floor" maxLength={32} onChange={(e) => setFloorLabel(e.target.value)} placeholder="2" value={floorLabel} />
				<SelectField label="Gender" onChange={(e) => setGender(e.target.value as RoomGender)} value={gender}>
					<option value="men">Men</option>
					<option value="women">Women</option>
				</SelectField>
				<TextField
					error={errors.monthlyRent}
					hint="Per bed, per month, in rupees. Used for rent charges."
					inputMode="decimal"
					label="Monthly rent (₹)"
					onChange={(e) => setMonthlyRent(e.target.value)}
					value={monthlyRent}
				/>
				<TextField
					error={errors.securityDeposit}
					hint="One-time, per bed, in rupees."
					inputMode="decimal"
					label="Security deposit (₹)"
					onChange={(e) => setSecurityDeposit(e.target.value)}
					value={securityDeposit}
				/>
				<SelectField label="Status" onChange={(e) => setStatus(e.target.value as RoomStatus)} value={status} wrapperClassName="sm:col-span-2">
					<option value="active">Active</option>
					<option value="maintenance">Maintenance</option>
					<option value="inactive">Inactive</option>
				</SelectField>
			</form>
		</Modal>
	);
}
