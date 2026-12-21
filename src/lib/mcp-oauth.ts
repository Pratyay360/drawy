import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import type { ConsentRequestState } from "./mcp-oauth.server";
import { getConsentDetailsForCurrentRequest } from "./mcp-oauth.server";

const consentInput = z.object({
	search: z.string().max(8192),
});

export const getMcpConsentDetails = createServerFn({ method: "GET" })
	.validator(consentInput)
	.handler(async ({ data }): Promise<ConsentRequestState> => {
		return getConsentDetailsForCurrentRequest(data.search);
	});
