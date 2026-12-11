import {
	useEffect,
	useId,
	useRef,
	type ButtonHTMLAttributes,
	type InputHTMLAttributes,
	type ReactNode,
	type SelectHTMLAttributes,
	type TextareaHTMLAttributes,
} from "react";
import { Link, type LinkProps } from "react-router";
import { errorMessage } from "../../lib/api-errors.ts";

export function cx(...parts: Array<string | false | null | undefined>): string {
	return parts.filter(Boolean).join(" ");
}

/* ---------- Buttons ---------- */

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost" | "light";
type ButtonSize = "sm" | "md" | "lg";

const buttonBase =
	"inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-55";

const buttonVariants: Record<ButtonVariant, string> = {
	primary: "bg-sage text-white hover:bg-sage-deep",
	secondary: "border border-line bg-card text-ink hover:border-ink/40 hover:bg-white",
	danger: "bg-clay text-white hover:bg-[#962f21]",
	ghost: "text-ink/75 hover:bg-ink/5 hover:text-ink",
	light: "bg-white text-ink hover:bg-mist",
};

const buttonSizes: Record<ButtonSize, string> = {
	sm: "px-3.5 py-1.5 text-sm",
	md: "px-5 py-2.5 text-sm",
	lg: "px-7 py-3.5 text-base",
};

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md"): string {
	return cx(buttonBase, buttonVariants[variant], buttonSizes[size]);
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: ButtonVariant;
	size?: ButtonSize;
	loading?: boolean;
};

export function Button({
	variant = "primary",
	size = "md",
	loading = false,
	disabled,
	className,
	children,
	type = "button",
	...rest
}: ButtonProps) {
	return (
		<button
			className={cx(buttonClass(variant, size), className)}
			disabled={disabled || loading}
			type={type}
			{...rest}
		>
			{loading ? <Spinner className="size-4" /> : null}
			{children}
		</button>
	);
}

export function ButtonLink({
	variant = "primary",
	size = "md",
	className,
	...rest
}: LinkProps & { variant?: ButtonVariant; size?: ButtonSize }) {
	return <Link className={cx(buttonClass(variant, size), className)} {...rest} />;
}

/* ---------- Feedback ---------- */

export function Spinner({ className }: { className?: string }) {
	return (
		<svg
			aria-hidden="true"
			className={cx("animate-spin", className ?? "size-5")}
			fill="none"
			viewBox="0 0 24 24"
		>
			<circle cx="12" cy="12" opacity="0.25" r="9" stroke="currentColor" strokeWidth="3" />
			<path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeLinecap="round" strokeWidth="3" />
		</svg>
	);
}

export function FullPageSpinner({ label = "Loading" }: { label?: string }) {
	return (
		<div
			aria-live="polite"
			className="grid min-h-svh place-items-center bg-paper text-sage"
			role="status"
		>
			<div className="flex items-center gap-3 text-sm font-medium text-ink/70">
				<Spinner />
				{label}…
			</div>
		</div>
	);
}

export function LoadingBlock({ label = "Loading" }: { label?: string }) {
	return (
		<div
			aria-live="polite"
			className="flex items-center justify-center gap-3 rounded-2xl border border-dashed border-line py-14 text-sm text-ink/60"
			role="status"
		>
			<Spinner className="size-4 text-sage" />
			{label}…
		</div>
	);
}

type AlertTone = "error" | "success" | "info" | "warning";

const alertTones: Record<AlertTone, string> = {
	error: "border-clay/30 bg-clay/8 text-[#7d2a1e]",
	success: "border-sage/30 bg-sage/8 text-sage-deep",
	info: "border-ink/15 bg-mist/70 text-ink/85",
	warning: "border-sun/50 bg-sun/15 text-[#5c4208]",
};

export function Alert({
	tone = "info",
	title,
	children,
	className,
}: {
	tone?: AlertTone;
	title?: string;
	children?: ReactNode;
	className?: string;
}) {
	return (
		<div
			className={cx("rounded-xl border px-4 py-3 text-sm leading-6", alertTones[tone], className)}
			role={tone === "error" ? "alert" : "status"}
		>
			{title ? <p className="font-semibold">{title}</p> : null}
			{children}
		</div>
	);
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
	return (
		<div className="rounded-2xl border border-clay/30 bg-clay/6 p-6" role="alert">
			<p className="font-display text-lg font-semibold text-[#7d2a1e]">We couldn’t load this</p>
			<p className="mt-1 text-sm text-ink/75">{errorMessage(error)}</p>
			{onRetry ? (
				<Button className="mt-4" onClick={onRetry} size="sm" variant="secondary">
					Try again
				</Button>
			) : null}
		</div>
	);
}

export function EmptyState({
	title,
	children,
	action,
}: {
	title: string;
	children?: ReactNode;
	action?: ReactNode;
}) {
	return (
		<div className="rounded-2xl border border-dashed border-line bg-card/60 px-6 py-12 text-center">
			<p className="font-display text-lg font-semibold">{title}</p>
			{children ? <p className="mx-auto mt-1 max-w-md text-sm text-ink/65">{children}</p> : null}
			{action ? <div className="mt-5 flex justify-center">{action}</div> : null}
		</div>
	);
}

type BadgeTone = "neutral" | "good" | "warn" | "bad" | "info";

const badgeTones: Record<BadgeTone, string> = {
	neutral: "bg-ink/7 text-ink/70",
	good: "bg-sage/12 text-sage-deep",
	warn: "bg-sun/25 text-[#5c4208]",
	bad: "bg-clay/12 text-[#7d2a1e]",
	info: "bg-[#2a6f97]/12 text-[#1d4d6b]",
};

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
	return (
		<span
			className={cx(
				"inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
				badgeTones[tone],
			)}
		>
			{children}
		</span>
	);
}

const STATUS_TONES: Record<string, BadgeTone> = {
	active: "good",
	available: "good",
	approved: "good",
	completed: "neutral",
	inactive: "neutral",
	planned: "info",
	pending: "warn",
	reserved: "warn",
	maintenance: "warn",
	occupied: "info",
	rejected: "bad",
	cancelled: "bad",
	withdrawn: "neutral",
	out_of_service: "bad",
	suspended: "bad",
	paid: "good",
	submitted: "info",
	void: "neutral",
	trialing: "info",
	past_due: "warn",
	expired: "bad",
};

export function StatusBadge({ status }: { status: string }) {
	const label = status.replace(/_/g, " ");
	return <Badge tone={STATUS_TONES[status] ?? "neutral"}>{label.charAt(0).toUpperCase() + label.slice(1)}</Badge>;
}

/* ---------- Layout bits ---------- */

export function PageHeader({
	title,
	subtitle,
	actions,
}: {
	title: string;
	subtitle?: ReactNode;
	actions?: ReactNode;
}) {
	return (
		<div className="mb-7 flex flex-wrap items-end justify-between gap-4">
			<div className="min-w-0">
				<h1 className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
					{title}
				</h1>
				{subtitle ? <p className="mt-1.5 max-w-2xl text-sm leading-6 text-ink/65">{subtitle}</p> : null}
			</div>
			{actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
		</div>
	);
}

export function Card({
	children,
	className,
	as: Tag = "section",
}: {
	children: ReactNode;
	className?: string;
	as?: "section" | "div" | "article";
}) {
	return (
		<Tag className={cx("rounded-2xl border border-line bg-card p-5 sm:p-6", className)}>{children}</Tag>
	);
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
	return (
		<div className="mb-4 flex items-center justify-between gap-3">
			<h2 className="font-display text-xl font-semibold">{children}</h2>
			{action}
		</div>
	);
}

export function DefinitionList({ items }: { items: Array<[string, ReactNode]> }) {
	return (
		<dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
			{items.map(([label, value]) => (
				<div key={label}>
					<dt className="text-xs font-semibold tracking-wide text-ink/50 uppercase">{label}</dt>
					<dd className="mt-0.5 font-medium break-words">{value ?? "—"}</dd>
				</div>
			))}
		</dl>
	);
}

/* ---------- Forms ---------- */

const controlClass =
	"block w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-ink shadow-xs placeholder:text-ink/35 focus:border-sage focus:outline-none focus:ring-2 focus:ring-sage/25 disabled:bg-mist/60 disabled:text-ink/55";

function controlBorder(error?: string): string {
	return error ? "border-clay" : "border-line";
}

type FieldShellProps = {
	id: string;
	label: string;
	error?: string;
	hint?: ReactNode;
	required?: boolean;
	children: ReactNode;
	className?: string;
};

function FieldShell({ id, label, error, hint, required, children, className }: FieldShellProps) {
	return (
		<div className={className}>
			<label className="mb-1.5 block text-sm font-semibold" htmlFor={id}>
				{label}
				{required ? <span aria-hidden="true" className="text-clay"> *</span> : null}
			</label>
			{children}
			{hint && !error ? <p className="mt-1.5 text-xs text-ink/55">{hint}</p> : null}
			{error ? (
				<p className="mt-1.5 text-xs font-medium text-clay" id={`${id}-error`} role="alert">
					{error}
				</p>
			) : null}
		</div>
	);
}

type SharedFieldProps = {
	label: string;
	error?: string;
	hint?: ReactNode;
	wrapperClassName?: string;
};

export function TextField({
	label,
	error,
	hint,
	wrapperClassName,
	className,
	required,
	...rest
}: SharedFieldProps & InputHTMLAttributes<HTMLInputElement>) {
	const id = useId();
	return (
		<FieldShell className={wrapperClassName} error={error} hint={hint} id={id} label={label} required={required}>
			<input
				aria-describedby={error ? `${id}-error` : undefined}
				aria-invalid={error ? true : undefined}
				className={cx(controlClass, controlBorder(error), className)}
				id={id}
				required={required}
				{...rest}
			/>
		</FieldShell>
	);
}

export function SelectField({
	label,
	error,
	hint,
	wrapperClassName,
	className,
	required,
	children,
	...rest
}: SharedFieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
	const id = useId();
	return (
		<FieldShell className={wrapperClassName} error={error} hint={hint} id={id} label={label} required={required}>
			<select
				aria-describedby={error ? `${id}-error` : undefined}
				aria-invalid={error ? true : undefined}
				className={cx(controlClass, controlBorder(error), className)}
				id={id}
				required={required}
				{...rest}
			>
				{children}
			</select>
		</FieldShell>
	);
}

export function TextAreaField({
	label,
	error,
	hint,
	wrapperClassName,
	className,
	required,
	...rest
}: SharedFieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
	const id = useId();
	return (
		<FieldShell className={wrapperClassName} error={error} hint={hint} id={id} label={label} required={required}>
			<textarea
				aria-describedby={error ? `${id}-error` : undefined}
				aria-invalid={error ? true : undefined}
				className={cx(controlClass, controlBorder(error), "min-h-24", className)}
				id={id}
				required={required}
				{...rest}
			/>
		</FieldShell>
	);
}

export function CheckboxField({
	label,
	hint,
	...rest
}: { label: string; hint?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
	const id = useId();
	return (
		<div className="flex items-start gap-3">
			<input
				className="mt-0.5 size-4 rounded border-line accent-[#11705f]"
				id={id}
				type="checkbox"
				{...rest}
			/>
			<label className="text-sm" htmlFor={id}>
				<span className="font-semibold">{label}</span>
				{hint ? <span className="block text-xs text-ink/55">{hint}</span> : null}
			</label>
		</div>
	);
}

/* ---------- Dialogs ---------- */

type ModalProps = {
	open: boolean;
	title: string;
	description?: ReactNode;
	onClose: () => void;
	children: ReactNode;
	footer?: ReactNode;
	wide?: boolean;
};

export function Modal({ open, title, description, onClose, children, footer, wide }: ModalProps) {
	const ref = useRef<HTMLDialogElement>(null);
	const titleId = useId();

	useEffect(() => {
		const dialog = ref.current;
		if (!dialog) {
			return;
		}
		if (open && !dialog.open) {
			dialog.showModal();
		} else if (!open && dialog.open) {
			dialog.close();
		}
	}, [open]);

	return (
		<dialog
			aria-labelledby={titleId}
			className={cx(
				"m-auto max-h-[90svh] w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-line bg-card p-0 text-ink shadow-2xl",
				wide ? "max-w-2xl" : "max-w-md",
			)}
			onCancel={(event) => {
				event.preventDefault();
				onClose();
			}}
			onClick={(event) => {
				if (event.target === ref.current) {
					onClose();
				}
			}}
			ref={ref}
		>
			{open ? (
				<div className="flex max-h-[90svh] flex-col">
					<div className="border-b border-line px-6 py-4">
						<h2 className="font-display text-xl font-semibold" id={titleId}>
							{title}
						</h2>
						{description ? <p className="mt-1 text-sm text-ink/65">{description}</p> : null}
					</div>
					<div className="overflow-y-auto px-6 py-5">{children}</div>
					{footer ? (
						<div className="flex flex-wrap justify-end gap-2 border-t border-line bg-paper/60 px-6 py-4">
							{footer}
						</div>
					) : null}
				</div>
			) : null}
		</dialog>
	);
}

export function ConfirmDialog({
	open,
	title,
	children,
	confirmLabel,
	tone = "danger",
	busy,
	error,
	onConfirm,
	onCancel,
}: {
	open: boolean;
	title: string;
	children: ReactNode;
	confirmLabel: string;
	tone?: "danger" | "primary";
	busy?: boolean;
	error?: string | null;
	onConfirm: () => void;
	onCancel: () => void;
}) {
	return (
		<Modal
			footer={
				<>
					<Button disabled={busy} onClick={onCancel} variant="secondary">
						Cancel
					</Button>
					<Button loading={busy} onClick={onConfirm} variant={tone}>
						{confirmLabel}
					</Button>
				</>
			}
			onClose={busy ? () => undefined : onCancel}
			open={open}
			title={title}
		>
			<div className="space-y-3 text-sm leading-6 text-ink/80">{children}</div>
			{error ? <Alert className="mt-4" tone="error">{error}</Alert> : null}
		</Modal>
	);
}
