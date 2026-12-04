import { Outlet } from "react-router";
import { Brand } from "../components/Brand.tsx";

export function AuthLayout() {
	return (
		<div className="grid min-h-svh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
			<aside className="auth-atmosphere relative hidden flex-col justify-between p-10 text-white lg:flex">
				<Brand tone="light" />
				<div className="max-w-md">
					<p className="font-display text-4xl leading-tight font-semibold text-balance">
						Every bed accounted for. Every resident known by name.
					</p>
					<p className="mt-4 text-sm leading-6 text-white/75">
						Apply for a place, get approved by the hostel team, and manage your stay from one account.
					</p>
				</div>
				<p className="text-xs text-white/50">StayNest · hostel and PG operations</p>
			</aside>
			<div className="flex flex-col px-5 py-8 sm:px-10">
				<div className="mb-8 lg:hidden">
					<Brand />
				</div>
				<div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-6">
					<Outlet />
				</div>
			</div>
		</div>
	);
}
