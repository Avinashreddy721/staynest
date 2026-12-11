import type { PublicOrganization } from "../../shared/types/organization.ts";
import { emptyToNull, genderLabel } from "../lib/format.ts";
import type { ApplicationDetailsInput } from "../lib/services.ts";
import { validateMax, type Errors } from "../lib/validation.ts";
import { SelectField, TextAreaField, TextField } from "./ui/index.tsx";

export type ApplicationDetailsForm = {
	phone: string;
	desiredMoveInDate: string;
	preferredSharing: string;
	occupation: string;
	emergencyContactName: string;
	emergencyContactPhone: string;
	notes: string;
};

export const emptyApplicationDetails: ApplicationDetailsForm = {
	phone: "",
	desiredMoveInDate: "",
	preferredSharing: "",
	occupation: "",
	emergencyContactName: "",
	emergencyContactPhone: "",
	notes: "",
};

export function detailsToInput(form: ApplicationDetailsForm): ApplicationDetailsInput {
	return {
		phone: emptyToNull(form.phone),
		desiredMoveInDate: emptyToNull(form.desiredMoveInDate),
		preferredSharing: form.preferredSharing ? Number(form.preferredSharing) : null,
		occupation: emptyToNull(form.occupation),
		emergencyContactName: emptyToNull(form.emergencyContactName),
		emergencyContactPhone: emptyToNull(form.emergencyContactPhone),
		notes: emptyToNull(form.notes),
	};
}

export function validateApplicationDetails(
	form: ApplicationDetailsForm,
): Errors<keyof ApplicationDetailsForm> {
	const errors: Errors<keyof ApplicationDetailsForm> = {};
	const checks: Array<[keyof ApplicationDetailsForm, string | undefined]> = [
		["phone", validateMax(form.phone, "Phone", 30)],
		["occupation", validateMax(form.occupation, "Occupation", 120)],
		["emergencyContactName", validateMax(form.emergencyContactName, "Emergency contact", 120)],
		["emergencyContactPhone", validateMax(form.emergencyContactPhone, "Emergency phone", 30)],
		["notes", validateMax(form.notes, "Notes", 1000)],
	];
	for (const [key, message] of checks) {
		if (message) {
			errors[key] = message;
		}
	}
	return errors;
}

/** Choose the hostel business, then optionally a specific property. */
export function HostelPicker({
	organizations,
	organizationId,
	propertyId,
	onOrganizationChange,
	onPropertyChange,
}: {
	organizations: PublicOrganization[];
	organizationId: string;
	propertyId: string;
	onOrganizationChange: (organizationId: string) => void;
	onPropertyChange: (propertyId: string) => void;
}) {
	const organization = organizations.find((item) => item.id === organizationId);
	return (
		<div className="space-y-4">
			{organizations.length > 1 ? (
				<SelectField
					label="Hostel business"
					onChange={(event) => {
						onOrganizationChange(event.target.value);
						onPropertyChange("");
					}}
					required
					value={organizationId}
				>
					{organizations.map((item) => (
						<option key={item.id} value={item.id}>
							{item.name}
							{item.city ? ` · ${item.city}` : ""}
						</option>
					))}
				</SelectField>
			) : organization ? (
				<p className="rounded-2xl border border-line bg-mist/60 px-4 py-3 text-sm text-ink/75">
					Applying to <span className="font-semibold text-ink">{organization.name}</span>
				</p>
			) : null}
			{organization && organization.properties.length > 0 ? (
				<SelectField
					hint="Pick a hostel, or leave it open and let the team suggest one."
					label="Preferred hostel"
					onChange={(event) => onPropertyChange(event.target.value)}
					value={propertyId}
				>
					<option value="">No preference</option>
					{organization.properties.map((property) => (
						<option key={property.id} value={property.id}>
							{property.name} · {genderLabel(property.accommodationGender)}
							{property.city ? ` · ${property.city}` : ""}
						</option>
					))}
				</SelectField>
			) : null}
		</div>
	);
}

export function ApplicationDetailsFields({
	value,
	onChange,
	errors,
}: {
	value: ApplicationDetailsForm;
	onChange: (next: ApplicationDetailsForm) => void;
	errors: Errors<keyof ApplicationDetailsForm>;
}) {
	function set<K extends keyof ApplicationDetailsForm>(key: K, next: ApplicationDetailsForm[K]) {
		onChange({ ...value, [key]: next });
	}

	return (
		<div className="space-y-4">
			<div className="grid gap-4 sm:grid-cols-2">
				<TextField
					autoComplete="tel"
					error={errors.phone}
					inputMode="tel"
					label="Phone"
					maxLength={30}
					onChange={(event) => set("phone", event.target.value)}
					value={value.phone}
				/>
				<TextField
					label="Preferred move-in date"
					onChange={(event) => set("desiredMoveInDate", event.target.value)}
					type="date"
					value={value.desiredMoveInDate}
				/>
				<SelectField
					label="Room sharing"
					onChange={(event) => set("preferredSharing", event.target.value)}
					value={value.preferredSharing}
				>
					<option value="">No preference</option>
					<option value="1">Single room</option>
					<option value="2">Sharing with 1 other</option>
					<option value="3">Sharing with 2 others</option>
					<option value="4">Sharing with 3 others</option>
				</SelectField>
				<TextField
					error={errors.occupation}
					label="Student / working at"
					maxLength={120}
					onChange={(event) => set("occupation", event.target.value)}
					value={value.occupation}
				/>
				<TextField
					error={errors.emergencyContactName}
					label="Emergency contact name"
					maxLength={120}
					onChange={(event) => set("emergencyContactName", event.target.value)}
					value={value.emergencyContactName}
				/>
				<TextField
					error={errors.emergencyContactPhone}
					inputMode="tel"
					label="Emergency contact phone"
					maxLength={30}
					onChange={(event) => set("emergencyContactPhone", event.target.value)}
					value={value.emergencyContactPhone}
				/>
			</div>
			<TextAreaField
				error={errors.notes}
				hint="Anything the team should know: food preference, accessibility, arrival time…"
				label="Notes"
				maxLength={1000}
				onChange={(event) => set("notes", event.target.value)}
				value={value.notes}
			/>
		</div>
	);
}
