import { useWebMCP } from "use-webmcp-tool";
import { type DrawyWebMCPTool, webmcpTools } from "./tools";

function WebMCPTool({ tool }: { tool: DrawyWebMCPTool }) {
	useWebMCP<Record<string, unknown>, unknown>({
		name: tool.name,
		description: tool.description,
		inputSchema: tool.inputSchema,
		outputSchema: tool.outputSchema,
		annotations: tool.annotations,
		execute: (args, options) => tool.execute(args, options),
	});
	return null;
}

/** Mount once at the app root to expose Drawy's WebMCP tools. */
export function WebMCPTools() {
	return (
		<>
			{webmcpTools.map((tool) => (
				<WebMCPTool key={tool.name} tool={tool} />
			))}
		</>
	);
}
