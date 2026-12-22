import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { LayoutFooter } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Coffee, Mail, Star } from "lucide-react";
import { ThemeToggle } from "#/components/theme-toggle";

export const CONTACT_URL = "https://app.youform.com/forms/8kgi7jvm";
export const BUY_ME_A_COFFEE_URL = "https://buymeacoffee.com/pratyay360";
export const GITHUB_URL = "https://github.com/pratyay360/drawy";

/** Product and support destinations. */
const PRIMARY_LINKS = [
	{ label: "Docs", href: "https://pratyay360.github.io/guides/drawy/" },
	{ label: "About", href: "/about" },
	{ label: "Help", href: "/help" },
	{ label: "Contact", href: "/contact" },
] as const;

/** Legal destinations. */
const LEGAL_LINKS = [
	{ label: "Terms of Service", href: "/terms" },
	{ label: "Privacy Policy", href: "/privacy" },
	{ label: "Cookie Policy", href: "/cookies" },
] as const;

export function SiteFooter() {
	return (
		<LayoutFooter hasDivider padding={4}>
			<VStack gap={3}>
				<HStack align="center" gap={3} justify="between" wrap="wrap">
					<HStack align="center" gap={2}>
						<Text size="sm" type="supporting">
							Drawy
						</Text>
						<ThemeToggle
							placement="above"
							size="md"
							className="min-h-11 min-w-11"
						/>
					</HStack>
					<HStack align="center" gap={2} wrap="wrap">
						{PRIMARY_LINKS.map((link) => (
							<Link
								key={link.href}
								href={link.href}
								isStandalone
								size="sm"
								className="inline-flex min-h-11 items-center px-2"
							>
								{link.label}
							</Link>
						))}
						<Button
							href={CONTACT_URL}
							icon={<Icon icon={Mail} size="sm" />}
							label="Contact us"
							rel="noopener noreferrer"
							size="md"
							target="_blank"
							variant="secondary"
							className="min-h-11"
						/>
						<Button
							href={BUY_ME_A_COFFEE_URL}
							icon={<Icon icon={Coffee} size="sm" />}
							label="Buy me a coffee"
							rel="noopener noreferrer"
							size="md"
							target="_blank"
							variant="secondary"
							className="min-h-11"
						/>
						<Button
							href={GITHUB_URL}
							icon={<Icon icon={Star} size="sm" />}
							label="Star on GitHub"
							rel="noopener noreferrer"
							size="md"
							target="_blank"
							variant="secondary"
							className="min-h-11"
						/>
					</HStack>
				</HStack>
				<HStack align="center" gap={2} wrap="wrap">
					{LEGAL_LINKS.map((link) => (
						<Link
							key={link.href}
							href={link.href}
							isStandalone
							size="sm"
							className="inline-flex min-h-11 items-center px-2"
						>
							{link.label}
						</Link>
					))}
				</HStack>
			</VStack>
		</LayoutFooter>
	);
}
