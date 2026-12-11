import { useAuth } from "../auth/useAuth.ts";
import { icons, WorkspaceLayout, type NavItem } from "./WorkspaceLayout.tsx";

export function AdminLayout() {
	const { isManager } = useAuth();

	const items: NavItem[] = [
		{ to: "/admin", label: "Overview", end: true, icon: icons.dashboard },
		{ to: "/admin/applications", label: "Applications", icon: icons.inbox },
		{ to: "/admin/properties", label: "Properties", icon: icons.building },
		{ to: "/admin/residents", label: "Residents", icon: icons.users },
		{ to: "/admin/stays", label: "Stays", icon: icons.bed },
		{ to: "/admin/payments", label: "Payments", icon: icons.wallet },
		...(isManager
			? [{ to: "/admin/organization", label: "Organization", icon: icons.settings } satisfies NavItem]
			: []),
		{ to: "/admin/account", label: "Account", icon: icons.key },
	];

	return <WorkspaceLayout area="Operations" items={items} />;
}
