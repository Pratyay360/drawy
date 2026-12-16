import { type ComponentType, Suspense, useEffect, useState } from "react";

export function GlobalDialogs() {
	const [Dialogs, setDialogs] = useState<ComponentType>();

	useEffect(() => {
		let cancelled = false;
		void import("./dialogs")
			.then((module) => {
				if (!cancelled) setDialogs(() => module.Dialogs);
			})
			.catch((error) => {
				// Dialogs are optional chrome; the app stays usable without them.
				console.error("Failed to load dialogs module:", error);
			});
		return () => {
			cancelled = true;
		};
	}, []);

	if (!Dialogs) return null;
	return (
		<Suspense fallback={null}>
			<Dialogs />
		</Suspense>
	);
}
