declare module "../../.output/server/index.mjs" {
	const handler: {
		fetch: (
			request: Request,
			...args: unknown[]
		) => Response | Promise<Response>;
	};
	export default handler;
}
