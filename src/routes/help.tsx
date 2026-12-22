import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { Collapsible, CollapsibleGroup } from "@astryxdesign/core/Collapsible";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { createFileRoute } from "@tanstack/react-router";
import { DrawyNibMark, SketchUnderline } from "#/components/drawy-marks";
import { GITHUB_URL, SiteFooter } from "#/components/site-footer";
import { SiteHeader } from "#/components/site-header";
import { canonicalLink, jsonLd, socialMeta } from "#/lib/site";

interface FaqItem {
	id: string;
	question: string;
	answer: string;
}

interface HelpGroup {
	id: string;
	title: string;
	summary: string;
	items: readonly FaqItem[];
}

const FIRST_BOARD_STEPS = [
	{
		step: "01",
		title: "Create a username",
		body: "Pick a username and password at /login. No email address or confirmation link is needed.",
	},
	{
		step: "02",
		title: "Open a board",
		body: "Select New canvas in the sidebar. Changes autosave while you sketch and group by last-edited date on /drawings.",
	},
	{
		step: "03",
		title: "Share or export",
		body: "Use Share in the editor header for a read-only /view link or co-editor invite, or export .excalidraw, PNG, or SVG anytime.",
	},
] as const;

const HELP_GROUPS: readonly HelpGroup[] = [
	{
		id: "accounts",
		title: "Accounts and privacy",
		summary: "Usernames, visibility defaults, and account removal.",
		items: [
			{
				id: "email-required",
				question: "Do I need an email address?",
				answer:
					"No. An account is just a username and a password. Because there is no confirmation email or password reset email, keep your credentials somewhere safe.",
			},
			{
				id: "canvas-visibility",
				question: "Who can see my drawings?",
				answer:
					"Only you, unless you share them. Canvases stay private by default, and the Privacy Policy explains what Drawy stores and how long it keeps data.",
			},
			{
				id: "delete-account",
				question: "What happens if I want to delete my account?",
				answer:
					"Self-serve account deletion is not built yet. Send a request through the contact page and we will delete your account and the canvases attached to it.",
			},
		],
	},
	{
		id: "canvas",
		title: "Canvas, history, and mobile",
		summary: "Autosave, snapshot restores, deletion, and smaller screens.",
		items: [
			{
				id: "autosave",
				question: "Is my drawing saved automatically?",
				answer:
					"Yes. Drawy autosaves your canvas as you work and groups your drawings by last-edited date on /drawings and in the sidebar. Closing the tab does not lose unsaved strokes.",
			},
			{
				id: "version-history",
				question: "How do I undo or restore an earlier version?",
				answer:
					"The editor keeps an undo stack for recent strokes. For anything older, open Version history in the editor header: Drawy records periodic snapshots while you work and lets you restore one with a single click.",
			},
			{
				id: "delete-drawing",
				question: "How do I delete a drawing?",
				answer:
					"Use the delete action on the drawing from /drawings or from the sidebar. Deleting a drawing removes it for you and for everyone it was shared with.",
			},
			{
				id: "mobile-support",
				question: "Does Drawy work on a phone or tablet?",
				answer:
					"Yes. The workspace adapts to narrow viewports, with the sidebar collapsing into a drawer on phones and a collapsible icon rail on larger screens. Touch drawing works, though a mouse or stylus is more comfortable for detailed work.",
			},
		],
	},
	{
		id: "sharing",
		title: "Sharing, chat, and libraries",
		summary: "Collaborator access, ephemeral room chat, and portable formats.",
		items: [
			{
				id: "sharing-modes",
				question: "How do I share a drawing, and can link viewers edit?",
				answer:
					"Open Share in the editor header. Public /view links are strictly read-only. To let someone edit alongside you, invite them by their Drawy username instead (they will need their own account).",
			},
			{
				id: "room-chat",
				question: "Are room chat messages saved?",
				answer:
					"No. The Chat tab in the canvas sidebar is ephemeral only: messages are relayed while collaborators are connected and are never written to disk.",
			},
			{
				id: "libraries-and-exports",
				question: "Can I use shape libraries and export my work?",
				answer:
					"Yes. Browse public Excalidraw libraries or save your own shapes in the Drawy libraries panel, import .excalidraw files into a board, and export any canvas as .excalidraw, PNG, or SVG from the editor menu.",
			},
		],
	},
	{
		id: "agents",
		title: "Agents and /mcp",
		summary: "Connecting LLM clients and reading technical documentation.",
		items: [
			{
				id: "connect-mcp",
				question: "How do I connect an LLM client to Drawy?",
				answer:
					"Point compatible MCP clients at /mcp and authorize access through Drawy's OAuth 2.0 consent flow (/oauth/consent). Connected agents can inspect diagrams and collaborate in the same workspace.",
			},
			{
				id: "docs-and-source",
				question: "Where can I find setup guides and self-hosting notes?",
				answer:
					"Read the Drawy documentation at pratyay360.github.io/guides/drawy or inspect the open-source repository on GitHub.",
			},
		],
	},
] as const;

/** Built from the same FAQ items the page renders, so markup never drifts from content. */
const FAQ_JSON_LD = {
	"@context": "https://schema.org",
	"@type": "FAQPage",
	mainEntity: HELP_GROUPS.flatMap((group) =>
		group.items.map((item) => ({
			"@type": "Question",
			name: item.question,
			acceptedAnswer: {
				"@type": "Answer",
				text: item.answer,
			},
		})),
	),
};

export const Route = createFileRoute("/help")({
	head: () => ({
		meta: [
			...socialMeta({
				title: "Help centre: Drawy",
				description:
					"Answers to common Drawy questions: accounts, autosave, sharing, ephemeral chat, version history, libraries, exports, and /mcp.",
				path: "/help",
			}),
		],
		scripts: [jsonLd(FAQ_JSON_LD)],
		links: [canonicalLink("/help")],
	}),
	component: HelpPage,
});

function HelpPage() {
	return (
		<AppShell
			height="auto"
			contentPadding={0}
			topNav={<SiteHeader />}
			variant="wash"
		>
			<div id="main-content" className="w-full">
				{/* Band 1: Editorial Intro + First-Board Workflow */}
				<section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 md:py-12 lg:py-14">
					<div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
						<div className="flex flex-col items-start gap-4 lg:col-span-5">
							<Heading level={1} className="drawy-hero-title">
								Help{" "}
								<span className="whitespace-nowrap">
									<span
										className="drawy-display-script relative inline-block px-1"
										style={{ color: "var(--color-text-accent)" }}
									>
										centre
										<SketchUnderline
											className="pointer-events-none absolute -bottom-1 left-0 h-3 w-full"
											style={{ color: "var(--color-text-accent)" }}
										/>
									</span>
									.
								</span>
							</Heading>

							<Text as="p" type="large">
								Practical answers on accounts, autosave, sharing, ephemeral room
								chat, exports, and{" "}
								<code className="font-mono text-base">/mcp</code> agent access.
							</Text>

							<nav
								aria-label="Help topics"
								className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1"
							>
								{HELP_GROUPS.map((group) => (
									<Link
										key={group.id}
										href={`#${group.id}`}
										isStandalone
										className="inline-flex min-h-11 items-center font-medium"
									>
										{group.title}
									</Link>
								))}
							</nav>
						</div>

						<div className="rounded-(--radius-container) border border-(--color-border-emphasized) bg-card p-6 lg:col-span-7 lg:p-7">
							<Text
								size="sm"
								weight="semibold"
								style={{ color: "var(--color-text-accent)" }}
							>
								First board
							</Text>
							<Heading level={2} className="mt-1">
								From sign-up to your first shared canvas
							</Heading>
							<ol className="mt-4 divide-y divide-(--color-border)">
								{FIRST_BOARD_STEPS.map((item) => (
									<li
										key={item.step}
										className="grid grid-cols-1 gap-1.5 py-4 first:pt-2 last:pb-0 sm:grid-cols-[3rem_1fr] sm:gap-4"
									>
										<span
											className="font-mono text-sm font-semibold"
											style={{ color: "var(--color-text-accent)" }}
										>
											{item.step}
										</span>
										<div>
											<Heading level={3}>{item.title}</Heading>
											<Text as="p" type="supporting" className="mt-1">
												{item.body}
											</Text>
										</div>
									</li>
								))}
							</ol>
						</div>
					</div>
				</section>

				{/* Band 2: Grouped Knowledge Base */}
				<section className="border-t border-(--color-border) bg-(--color-background-muted)">
					<div className="mx-auto max-w-6xl divide-y divide-(--color-border) px-4 py-6 sm:px-6 md:py-10">
						{HELP_GROUPS.map((group) => (
							<div
								key={group.id}
								id={group.id}
								className="grid scroll-mt-20 grid-cols-1 gap-6 py-8 first:pt-4 last:pb-4 lg:grid-cols-12 lg:gap-10"
							>
								<div className="lg:col-span-4">
									<Heading level={2}>{group.title}</Heading>
									<Text as="p" type="supporting" className="mt-1.5">
										{group.summary}
									</Text>
								</div>

								<div className="rounded-(--radius-container) border border-(--color-border-emphasized) bg-card px-4 sm:px-5 lg:col-span-8">
									<CollapsibleGroup
										type="single"
										hasDividers
										density="spacious"
									>
										{group.items.map((item) => (
											<Collapsible
												key={item.id}
												value={item.id}
												className="[&>button]:min-h-11"
												trigger={<Text weight="semibold">{item.question}</Text>}
											>
												<Text as="p" type="supporting">
													{item.answer}
												</Text>
											</Collapsible>
										))}
									</CollapsibleGroup>
								</div>
							</div>
						))}
					</div>
				</section>

				{/* Band 3: Full-Width Support & Documentation Footer Band */}
				<section className="border-t border-(--color-border) bg-sidebar">
					<div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-10 sm:px-6 md:py-14 lg:flex-row lg:items-center">
						<VStack gap={2} maxWidth={560}>
							<Heading level={2} className="drawy-section-title">
								Still need help?
							</Heading>
							<Text as="p" type="supporting">
								Send a bug report or question through our contact page, or
								browse the documentation and source repository. A screenshot of
								the canvas helps us reproduce issues faster.
							</Text>
							<HStack gap={4} wrap="wrap" align="center" className="pt-1">
								<Link
									href="/privacy"
									isStandalone
									className="inline-flex min-h-11 items-center font-medium"
								>
									Privacy Policy
								</Link>
								<Link
									href={GITHUB_URL}
									isStandalone
									target="_blank"
									rel="noopener noreferrer"
									className="inline-flex min-h-11 items-center font-medium"
								>
									GitHub repository
								</Link>
							</HStack>
						</VStack>
						<HStack align="center" gap={3} wrap="wrap">
							<Button
								label="Contact support"
								href="/contact"
								icon={<DrawyNibMark className="h-4 w-4" />}
								size="lg"
								variant="primary"
								className="min-h-11 px-5"
							/>
							<Button
								label="View documentation"
								href="https://pratyay360.github.io/guides/drawy/"
								target="_blank"
								rel="noopener noreferrer"
								size="lg"
								variant="secondary"
								className="min-h-11 px-5"
							/>
						</HStack>
					</div>
				</section>
			</div>
			<SiteFooter />
		</AppShell>
	);
}
