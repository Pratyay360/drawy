// Sentry initialization should be imported first!
import "./instrument.client";

import { TanStackDevtools } from "@tanstack/react-devtools";
import { StartClient } from "@tanstack/react-start/client";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { AppEventsPanel } from "./integrations/devtools/app-events-panel";
import queryDevtoolsPanel from "./integrations/tanstack-query/devtools";
import { registerWebMCPTools } from "./integrations/webmcp";

// Expose app capabilities to browser AI agents once at startup.
registerWebMCPTools();

startTransition(() => {
	hydrateRoot(
		document,
		<StrictMode>
			<StartClient />
			{/* Single framework adapter; library + product panels via the plugin API. */}
			<TanStackDevtools
				eventBusConfig={{ debug: true }}
				plugins={[
					queryDevtoolsPanel,
					{
						name: "App Events",
						render: <AppEventsPanel />,
					},
				]}
			/>
		</StrictMode>,
	);
});
