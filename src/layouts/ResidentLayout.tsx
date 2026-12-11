import { icons, WorkspaceLayout, type NavItem } from "./WorkspaceLayout.tsx";

const items: NavItem[] = [
	{ to: "/resident", label: "Home", end: true, icon: icons.dashboard },
	{ to: "/resident/stay", label: "My stay", icon: icons.bed },
	{ to: "/resident/payments", label: "Payments", icon: icons.wallet },
	{ to: "/resident/application", label: "Application", icon: icons.doc },
	{ to: "/resident/profile", label: "Profile & security", icon: icons.user },
];

export function ResidentLayout() {
	return <WorkspaceLayout area="Resident" items={items} />;
}
