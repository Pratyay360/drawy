import { Button } from "@astryxdesign/core/Button";
import { NavIcon } from "@astryxdesign/core/NavIcon";
import { HStack } from "@astryxdesign/core/Stack";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import { useRouterState } from "@tanstack/react-router";
import { DrawyNibMark } from "#/components/drawy-marks";
import { ThemeToggle } from "#/components/theme-toggle";

/** Public destinations surfaced in the top navigation. */
const NAV_ITEMS = [
	{ label: "About", href: "/about" },
	{ label: "Help", href: "/help" },
	{ label: "Docs", href: "https://pratyay360.github.io/guides/drawy/" },
] as const;

export function SiteHeader() {
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});

	return (
		<>
			<a className="drawy-skip-link" href="#main-content">
				Skip to content
			</a>
			<TopNav
				label="Main"
				heading={
					<TopNavHeading
						heading="Drawy"
						headingHref="/"
						logo={<NavIcon icon={<DrawyNibMark className="h-5 w-5" />} />}
					/>
				}
				startContent={NAV_ITEMS.map((item) => (
					<TopNavItem
						key={item.href}
						label={item.label}
						href={item.href}
						isSelected={pathname === item.href}
						className="min-h-11"
					/>
				))}
				endContent={
					<HStack align="center" gap={2}>
						<ThemeToggle
							placement="below"
							size="md"
							className="min-h-11 min-w-11"
						/>
						<Button
							label="Contact"
							href="/contact"
							size="md"
							variant="secondary"
							className="hidden min-h-11 sm:inline-flex"
						/>
						<Button
							label="Open Drawy"
							href="/login"
							size="md"
							variant="primary"
							className="min-h-11"
						/>
					</HStack>
				}
			/>
		</>
	);
}
