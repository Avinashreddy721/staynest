import { Link, Navigate, Route, Routes } from "react-router";
import {
	AppHomeRedirect,
	RedirectIfAuthenticated,
	RequireAuth,
	RequireRole,
} from "./auth/ProtectedRoute.tsx";
import { AdminAccountPage } from "./features/admin/AdminAccountPage.tsx";
import { AdminDashboardPage } from "./features/admin/AdminDashboardPage.tsx";
import { ApplicationsPage } from "./features/admin/ApplicationsPage.tsx";
import { BootstrapPage } from "./features/admin/BootstrapPage.tsx";
import { OrganizationPage } from "./features/admin/OrganizationPage.tsx";
import { PropertiesPage } from "./features/admin/PropertiesPage.tsx";
import { PaymentsPage } from "./features/admin/PaymentsPage.tsx";
import { PropertyDetailPage } from "./features/admin/PropertyDetailPage.tsx";
import { ResidentDetailPage, ResidentsPage } from "./features/admin/ResidentsPage.tsx";
import { StaysPage } from "./features/admin/StaysPage.tsx";
import { ApplicantPage } from "./features/auth/ApplicantPage.tsx";
import { ForgotPasswordPage } from "./features/auth/ForgotPasswordPage.tsx";
import { LoginPage } from "./features/auth/LoginPage.tsx";
import { RegisterPage } from "./features/auth/RegisterPage.tsx";
import { SignupPage } from "./features/auth/SignupPage.tsx";
import { ResetPasswordPage } from "./features/auth/ResetPasswordPage.tsx";
import { VerifyEmailPage } from "./features/auth/VerifyEmailPage.tsx";
import {
	ResidentApplicationPage,
	ResidentDashboardPage,
	ResidentProfilePage,
	ResidentStayPage,
} from "./features/resident/ResidentPages.tsx";
import { ResidentPaymentsPage } from "./features/resident/ResidentPaymentsPage.tsx";
import { AdminLayout } from "./layouts/AdminLayout.tsx";
import { AuthLayout } from "./layouts/AuthLayout.tsx";
import { PublicLayout } from "./layouts/PublicLayout.tsx";
import { ResidentLayout } from "./layouts/ResidentLayout.tsx";
import { LandingPage } from "./pages/LandingPage.tsx";

function NotFoundPage() {
	return (
		<div className="mx-auto max-w-xl px-5 py-32 text-center">
			<p className="text-xs font-bold tracking-[0.2em] text-sage uppercase">404</p>
			<h1 className="mt-3 font-display text-4xl font-semibold">That page isn’t here</h1>
			<p className="mt-3 text-sm text-ink/65">The link may be old, or the address mistyped.</p>
			<Link
				className="mt-8 inline-flex rounded-full bg-sage px-6 py-3 text-sm font-semibold text-white hover:bg-sage-deep"
				to="/"
			>
				Back to home
			</Link>
		</div>
	);
}

export default function App() {
	return (
		<Routes>
			<Route element={<PublicLayout />}>
				<Route element={<LandingPage />} index />
			</Route>

			<Route element={<AuthLayout />}>
				<Route element={<RedirectIfAuthenticated />}>
					<Route element={<LoginPage />} path="/login" />
					<Route element={<RegisterPage />} path="/register" />
					<Route element={<SignupPage />} path="/signup" />
				</Route>
				<Route element={<VerifyEmailPage />} path="/verify-email" />
				<Route element={<ForgotPasswordPage />} path="/forgot-password" />
				<Route element={<ResetPasswordPage />} path="/reset-password" />
				{/* One-time first owner setup. API still requires BOOTSTRAP_SECRET and fails if an org exists. */}
				<Route element={<BootstrapPage />} path="/setup" />
			</Route>

			<Route element={<RequireAuth />}>
				<Route element={<AppHomeRedirect />} path="/app" />
				<Route element={<ApplicantPage />} path="/applicant" />

				<Route element={<RequireRole allow="staff" />}>
					<Route element={<AdminLayout />} path="/admin">
						<Route element={<AdminDashboardPage />} index />
						<Route element={<ApplicationsPage />} path="applications" />
						<Route element={<PropertiesPage />} path="properties" />
						<Route element={<PropertyDetailPage />} path="properties/:propertyId" />
						<Route element={<ResidentsPage />} path="residents" />
						<Route element={<ResidentDetailPage />} path="residents/:residentId" />
						<Route element={<StaysPage />} path="stays" />
						<Route element={<PaymentsPage />} path="payments" />
						<Route element={<AdminAccountPage />} path="account" />
						<Route element={<RequireRole allow="manager" />}>
							<Route element={<OrganizationPage />} path="organization" />
						</Route>
						<Route element={<Navigate replace to="/admin" />} path="*" />
					</Route>
				</Route>

				<Route element={<RequireRole allow="resident" />}>
					<Route element={<ResidentLayout />} path="/resident">
						<Route element={<ResidentDashboardPage />} index />
						<Route element={<ResidentStayPage />} path="stay" />
						<Route element={<ResidentPaymentsPage />} path="payments" />
						<Route element={<ResidentApplicationPage />} path="application" />
						<Route element={<ResidentProfilePage />} path="profile" />
						<Route element={<Navigate replace to="/resident" />} path="*" />
					</Route>
				</Route>
			</Route>

			<Route element={<PublicLayout />}>
				<Route element={<NotFoundPage />} path="*" />
			</Route>
		</Routes>
	);
}

