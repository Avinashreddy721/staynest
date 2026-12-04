import { useCallback, useEffect, useState } from "react";

type ResourceState<T> = {
	data: T | null;
	error: Error | null;
	loading: boolean;
};

/**
 * Loads data when `deps` change and exposes `reload`. `load` is called inside an
 * effect, so it may close over component state; list every value it reads in `deps`.
 */
export function useResource<T>(load: () => Promise<T>, deps: readonly unknown[]) {
	const [state, setState] = useState<ResourceState<T>>({ data: null, error: null, loading: true });
	const [tick, setTick] = useState(0);

	useEffect(() => {
		let ignore = false;
		setState((previous) => ({ ...previous, loading: true, error: null }));
		load()
			.then((data) => {
				if (!ignore) {
					setState({ data, error: null, loading: false });
				}
			})
			.catch((error: unknown) => {
				if (!ignore) {
					setState((previous) => ({
						data: previous.data,
						error: error instanceof Error ? error : new Error("Request failed"),
						loading: false,
					}));
				}
			});
		return () => {
			ignore = true;
		};
		// oxlint-disable-next-line react/exhaustive-deps
	}, [...deps, tick]);

	const reload = useCallback(() => setTick((value) => value + 1), []);

	return { ...state, reload };
}
