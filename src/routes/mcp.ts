import { createFileRoute } from '@tanstack/react-router'
import { mcpHandler } from './api.mcp'

export const Route = createFileRoute('/mcp')({
	server: {
		handlers: {
			GET: async ({ request }) => mcpHandler(request),
			POST: async ({ request }) => mcpHandler(request),
		},
	},
})
