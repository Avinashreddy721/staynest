import { useEffect, useState, type FormEvent } from "react";
import { useOrganizationId } from "../../auth/useAuth.ts";
import {
	Alert,
	Button,
	Card,
	ErrorState,
	LoadingBlock,
	PageHeader,
	StatusBadge,
	TextAreaField,
	TextField,
} from "../../components/ui/index.tsx";
import { errorMessage, fieldErrorsOf } from "../../lib/api.ts";
import { emptyToNull } from "../../lib/format.ts";
import { organizationApi } from "../../lib/services.ts";
import { useResource } from "../../lib/useResource.ts";
import { NewBusinessCard, SubscriptionCard } from "./SubscriptionCard.tsx";
import {
	hasErrors,
	validateEmail,
	validateMax,
	validateRequired,
	type Errors,
} from "../../lib/validation.ts";

type FieldName =
	| "name"
	| "contactEmail"
	| "contactPhone"
	| "addressLine"
	| "city"
	| "region"
	| "description";

export function OrganizationPage() {
	const organizationId = useOrganizationId();
	const { data, error, loading, reload } = useResource(
		() => organizationApi.get(organizationId),
		[organizationId],
	);

	const [form, setForm] = useState<Record<FieldName, string>>({
		name: "",
		contactEmail: "",
		contactPhone: "",
		addressLine: "",
		city: "",
		region: "",
		description: "",
	});
	const [errors, setErrors] = useState<Errors<FieldName>>({});
	const [formError, setFormError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (data) {
			setForm({
				name: data.name,
				contactEmail: data.contactEmail ?? "",
				contactPhone: data.contactPhone ?? "",
				addressLine: data.addressLine ?? "",
				city: data.city ?? "",
				region: data.region ?? "",
				description: data.description ?? "",
			});
		}
	}, [data]);

	function set(field: FieldName, value: string) {
		setForm((previous) => ({ ...previous, [field]: value }));
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const next: Errors<FieldName> = {};
		const checks: Array<[FieldName, string | undefined]> = [
			["name", validateRequired(form.name, "Name")],
			["contactEmail", form.contactEmail.trim() ? validateEmail(form.contactEmail) : undefined],
			["contactPhone", validateMax(form.contactPhone, "Phone", 32)],
			["addressLine", validateMax(form.addressLine, "Address", 200)],
			["city", validateMax(form.city, "City", 80)],
			["region", validateMax(form.region, "Region", 80)],
			["description", validateMax(form.description, "Description", 1000)],
		];
		for (const [key, message] of checks) {
			if (message) {
				next[key] = message;
			}
		}
		setErrors(next);
		setFormError(null);
		setSaved(false);
		if (hasErrors(next)) {
			return;
		}
		setSaving(true);
		try {
			await organizationApi.update(organizationId, {
				name: form.name.trim(),
				contactEmail: emptyToNull(form.contactEmail),
				contactPhone: emptyToNull(form.contactPhone),
				addressLine: emptyToNull(form.addressLine),
				city: emptyToNull(form.city),
				region: emptyToNull(form.region),
				description: emptyToNull(form.description),
			});
			setSaved(true);
			reload();
		} catch (caught) {
			const fields = fieldErrorsOf(caught);
			setErrors({
				name: fields.name,
				contactEmail: fields.contactEmail,
				contactPhone: fields.contactPhone,
				addressLine: fields.addressLine,
				city: fields.city,
				region: fields.region,
				description: fields.description,
			});
			setFormError(errorMessage(caught, "Unable to save settings"));
		} finally {
			setSaving(false);
		}
	}

	return (
		<>
			<PageHeader
				subtitle="Public details shown to applicants on the registration form and landing page."
				title="Organization settings"
			/>
			<SubscriptionCard />
			{loading && !data ? <LoadingBlock label="Loading organization" /> : null}
			{error && !data ? <ErrorState error={error} onRetry={reload} /> : null}
			{data ? (
				<Card>
					<div className="mb-6 flex flex-wrap items-center gap-3 text-sm">
						<span className="rounded-full bg-mist px-3 py-1 font-mono text-xs">/{data.slug}</span>
						<StatusBadge status={data.status} />
					</div>
					<form className="grid max-w-3xl gap-5 sm:grid-cols-2" noValidate onSubmit={handleSubmit}>
						{saved ? <Alert className="sm:col-span-2" tone="success">Settings saved.</Alert> : null}
						{formError ? <Alert className="sm:col-span-2" tone="error">{formError}</Alert> : null}
						<TextField
							error={errors.name}
							label="Organization name"
							maxLength={120}
							onChange={(event) => set("name", event.target.value)}
							required
							value={form.name}
							wrapperClassName="sm:col-span-2"
						/>
						<TextField
							error={errors.contactEmail}
							label="Contact email"
							onChange={(event) => set("contactEmail", event.target.value)}
							type="email"
							value={form.contactEmail}
						/>
						<TextField
							error={errors.contactPhone}
							label="Contact phone"
							maxLength={32}
							onChange={(event) => set("contactPhone", event.target.value)}
							type="tel"
							value={form.contactPhone}
						/>
						<TextField
							error={errors.addressLine}
							label="Address"
							maxLength={200}
							onChange={(event) => set("addressLine", event.target.value)}
							value={form.addressLine}
							wrapperClassName="sm:col-span-2"
						/>
						<TextField
							error={errors.city}
							label="City"
							maxLength={80}
							onChange={(event) => set("city", event.target.value)}
							value={form.city}
						/>
						<TextField
							error={errors.region}
							label="Region / state"
							maxLength={80}
							onChange={(event) => set("region", event.target.value)}
							value={form.region}
						/>
						<TextAreaField
							error={errors.description}
							hint={`${form.description.length}/1000`}
							label="Description"
							maxLength={1000}
							onChange={(event) => set("description", event.target.value)}
							value={form.description}
							wrapperClassName="sm:col-span-2"
						/>
						<div className="sm:col-span-2">
							<Button loading={saving} type="submit">
								Save settings
							</Button>
						</div>
					</form>
				</Card>
			) : null}
			<NewBusinessCard />
		</>
	);
}
