import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { PropertyGender, PropertyResponse, PropertyStatus } from "../../../shared/types/inventory.ts";
import { useOrganizationId } from "../../auth/useAuth.ts";
import {
	Alert,
	Badge,
	Button,
	CheckboxField,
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
import { inventoryApi, type PropertyInput } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import {
	hasErrors,
	validateMax,
	validateRequired,
	validateSlugCode,
	type Errors,
} from "../../lib/validation.ts";

type FieldName =
	| "name"
	| "code"
	| "addressLine"
	| "city"
	| "region"
	| "postalCode"
	| "countryCode"
	| "contactPhone";

export function PropertyFormModal({
	property,
	onClose,
	onSaved,
}: {
	property: PropertyResponse | null;
	onClose: () => void;
	onSaved: () => void;
}) {
	const organizationId = useOrganizationId();
	const [form, setForm] = useState({
		name: property?.name ?? "",
		code: property?.code ?? "",
		addressLine: property?.addressLine ?? "",
		city: property?.city ?? "",
		region: property?.region ?? "",
		postalCode: property?.postalCode ?? "",
		countryCode: property?.countryCode ?? "",
		contactPhone: property?.contactPhone ?? "",
	});
	const [gender, setGender] = useState<PropertyGender>(property?.accommodationGender ?? "segregated");
	const [status, setStatus] = useState<PropertyStatus>(property?.status ?? "active");
	const [foodIncluded, setFoodIncluded] = useState(property?.foodIncluded ?? false);
	const [errors, setErrors] = useState<Errors<FieldName>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	function set(field: keyof typeof form, value: string) {
		setForm((previous) => ({ ...previous, [field]: value }));
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<FieldName> = {};
		const country = form.countryCode.trim();
		const checks: Array<[FieldName, string | undefined]> = [
			["name", validateRequired(form.name, "Name")],
			["code", validateSlugCode(form.code, "Code", 32)],
			["addressLine", validateMax(form.addressLine, "Address", 200)],
			["city", validateMax(form.city, "City", 80)],
			["region", validateMax(form.region, "Region", 80)],
			["postalCode", validateMax(form.postalCode, "Postal code", 16)],
			["countryCode", country && !/^[A-Za-z]{2}$/.test(country) ? "Use a two-letter country code, e.g. IN" : undefined],
			["contactPhone", validateMax(form.contactPhone, "Phone", 32)],
		];
		for (const [key, message] of checks) {
			if (message) {
				next[key] = message;
			}
		}
		setErrors(next);
		setFormError(null);
		if (hasErrors(next)) {
			return;
		}

		const body: PropertyInput = {
			name: form.name.trim(),
			code: form.code.trim().toLowerCase(),
			accommodationGender: gender,
			status,
			foodIncluded,
			addressLine: emptyToNull(form.addressLine),
			city: emptyToNull(form.city),
			region: emptyToNull(form.region),
			postalCode: emptyToNull(form.postalCode),
			countryCode: emptyToNull(form.countryCode)?.toUpperCase() ?? null,
			contactPhone: emptyToNull(form.contactPhone),
		};

		setSaving(true);
		try {
			if (property) {
				await inventoryApi.updateProperty(organizationId, property.id, body);
			} else {
				await inventoryApi.createProperty(organizationId, body);
			}
			onSaved();
		} catch (caught) {
			const fields = fieldErrorsOf(caught);
			setErrors({
				name: fields.name,
				code: fields.code,
				addressLine: fields.addressLine,
				city: fields.city,
				region: fields.region,
				postalCode: fields.postalCode,
				countryCode: fields.countryCode,
				contactPhone: fields.contactPhone,
			});
			setFormError(errorMessage(caught, "Unable to save property"));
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
					<Button form="property-form" loading={saving} type="submit">
						{property ? "Save changes" : "Create property"}
					</Button>
				</>
			}
			onClose={saving ? () => undefined : onClose}
			open
			title={property ? "Edit property" : "New property"}
			wide
		>
			<form className="grid gap-4 sm:grid-cols-2" id="property-form" noValidate onSubmit={handleSubmit}>
				{formError ? <Alert className="sm:col-span-2" tone="error">{formError}</Alert> : null}
				<TextField error={errors.name} label="Name" maxLength={120} onChange={(e) => set("name", e.target.value)} required value={form.name} />
				<TextField
					error={errors.code}
					hint="Lowercase letters, numbers, hyphens."
					label="Code"
					maxLength={32}
					onChange={(e) => set("code", e.target.value)}
					required
					value={form.code}
				/>
				<SelectField label="Accommodation" onChange={(e) => setGender(e.target.value as PropertyGender)} value={gender}>
					<option value="men">Men</option>
					<option value="women">Women</option>
					<option value="segregated">Separate floors / rooms</option>
				</SelectField>
				<SelectField label="Status" onChange={(e) => setStatus(e.target.value as PropertyStatus)} value={status}>
					<option value="active">Active</option>
					<option value="inactive">Inactive</option>
				</SelectField>
				<TextField error={errors.addressLine} label="Address" maxLength={200} onChange={(e) => set("addressLine", e.target.value)} value={form.addressLine} wrapperClassName="sm:col-span-2" />
				<TextField error={errors.city} label="City" maxLength={80} onChange={(e) => set("city", e.target.value)} value={form.city} />
				<TextField error={errors.region} label="Region / state" maxLength={80} onChange={(e) => set("region", e.target.value)} value={form.region} />
				<TextField error={errors.postalCode} label="Postal code" maxLength={16} onChange={(e) => set("postalCode", e.target.value)} value={form.postalCode} />
				<TextField error={errors.countryCode} label="Country code" maxLength={2} onChange={(e) => set("countryCode", e.target.value)} placeholder="IN" value={form.countryCode} />
				<TextField error={errors.contactPhone} label="Contact phone" maxLength={32} onChange={(e) => set("contactPhone", e.target.value)} type="tel" value={form.contactPhone} />
				<div className="flex items-end pb-2">
					<CheckboxField
						checked={foodIncluded}
						hint="Residents get meals as part of their stay."
						label="Meals included"
						onChange={(e) => setFoodIncluded(e.target.checked)}
					/>
				</div>
			</form>
		</Modal>
	);
}

export function PropertiesPage() {
	const organizationId = useOrganizationId();
	const [statusFilter, setStatusFilter] = useState<"" | PropertyStatus>("");
	const { data, error, loading, reload } = useResource(
		() => inventoryApi.listProperties(organizationId, statusFilter || undefined),
		[organizationId, statusFilter],
	);

	const [editing, setEditing] = useState<PropertyResponse | "new" | null>(null);
	const [deleting, setDeleting] = useState<PropertyResponse | null>(null);
	const [deleteBusy, setDeleteBusy] = useState(false);
	const [deleteError, setDeleteError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	async function confirmDelete() {
		if (!deleting) {
			return;
		}
		setDeleteBusy(true);
		setDeleteError(null);
		try {
			await inventoryApi.deleteProperty(organizationId, deleting.id);
			setNotice(`Deleted ${deleting.name}.`);
			setDeleting(null);
			reload();
		} catch (caught) {
			setDeleteError(errorMessage(caught, "Unable to delete property"));
		} finally {
			setDeleteBusy(false);
		}
	}

	return (
		<>
			<PageHeader
				actions={<Button onClick={() => setEditing("new")}>New property</Button>}
				subtitle="Each property holds rooms, and each room holds beds."
				title="Properties"
			/>

			<div className="mb-5 flex items-center gap-3">
				<div className="w-44">
					<SelectField
						label="Status"
						onChange={(event) => setStatusFilter(event.target.value as "" | PropertyStatus)}
						value={statusFilter}
					>
						<option value="">All</option>
						<option value="active">Active</option>
						<option value="inactive">Inactive</option>
					</SelectField>
				</div>
			</div>

			{notice ? <Alert className="mb-5" tone="success">{notice}</Alert> : null}
			{loading && !data ? <LoadingBlock label="Loading properties" /> : null}
			{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}

			{data && data.items.length === 0 ? (
				<EmptyState
					action={<Button onClick={() => setEditing("new")}>Create a property</Button>}
					title="No properties yet"
				>
					Add your first property, then create rooms and beds inside it.
				</EmptyState>
			) : null}

			{data && data.items.length > 0 ? (
				<ul className="grid gap-4 lg:grid-cols-2">
					{data.items.map((property) => (
						<li className="flex flex-col rounded-2xl border border-line bg-card p-5" key={property.id}>
							<div className="flex items-start justify-between gap-3">
								<div className="min-w-0">
									<Link
										className="font-display text-2xl font-semibold hover:text-sage"
										to={`/admin/properties/${property.id}`}
									>
										{property.name}
									</Link>
									<p className="mt-0.5 text-sm text-ink/60">
										<span className="font-mono text-xs">{property.code}</span>
										{property.city ? ` · ${property.city}` : ""}
									</p>
								</div>
								<StatusBadge status={property.status} />
							</div>
							<div className="mt-4 flex flex-wrap gap-2">
								<Badge>{genderLabel(property.accommodationGender)}</Badge>
								<Badge tone={property.foodIncluded ? "good" : "neutral"}>
									{property.foodIncluded ? "Meals included" : "No meals"}
								</Badge>
							</div>
							<p className="mt-4 text-sm text-ink/70">
								{property.roomCount} room{property.roomCount === 1 ? "" : "s"} · {property.bedCount} bed
								{property.bedCount === 1 ? "" : "s"}
							</p>
							<div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
								<Link
									className="inline-flex rounded-full bg-sage px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-sage-deep"
									to={`/admin/properties/${property.id}`}
								>
									Rooms & beds
								</Link>
								<Button onClick={() => setEditing(property)} size="sm" variant="secondary">
									Edit
								</Button>
								<Button
									onClick={() => {
										setDeleteError(null);
										setDeleting(property);
									}}
									size="sm"
									variant="ghost"
								>
									Delete
								</Button>
							</div>
						</li>
					))}
				</ul>
			) : null}

			{editing ? (
				<PropertyFormModal
					onClose={() => setEditing(null)}
					onSaved={() => {
						setNotice(editing === "new" ? "Property created." : "Property updated.");
						setEditing(null);
						reload();
					}}
					property={editing === "new" ? null : editing}
				/>
			) : null}

			<ConfirmDialog
				busy={deleteBusy}
				confirmLabel="Delete property"
				error={deleteError}
				onCancel={() => setDeleting(null)}
				onConfirm={confirmDelete}
				open={deleting !== null}
				title="Delete this property?"
			>
				<p>
					<strong>{deleting?.name}</strong> will be permanently removed. This only works when it has no
					rooms or stay history. Otherwise, set it to inactive instead.
				</p>
			</ConfirmDialog>
		</>
	);
}
