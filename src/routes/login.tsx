import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Link } from "@astryxdesign/core/Link";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import {
	createFileRoute,
	redirect,
	useNavigate,
	useRouter,
} from "@tanstack/react-router";
import { Eye, EyeOff, LockKeyhole, PenTool, User } from "lucide-react";
import { useState } from "react";
import { SiteFooter } from "#/components/site-footer";
import { getCurrentUser, signIn, signUp } from "#/lib/session";
import { canonicalLink, socialMeta } from "#/lib/site";
import { normalizeUsername, usernameError } from "#/lib/username";

type Mode = "signin" | "signup";

function getSafeNextPath(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	if (value.length === 0 || value.length > 4096) return undefined;
	if (
		!value.startsWith("/") ||
		value.startsWith("//") ||
		value.startsWith("/\\")
	) {
		return undefined;
	}
	for (let index = 0; index < value.length; index++) {
		const code = value.charCodeAt(index);
		if (code < 0x20 || code === 0x7f) return undefined;
	}
	try {
		const url = new URL(value, "https://drawy.invalid");
		if (url.origin !== "https://drawy.invalid") return undefined;
		if (url.pathname === "/login") return undefined;
		return `${url.pathname}${url.search}${url.hash}`;
	} catch {
		return undefined;
	}
}

export const Route = createFileRoute("/login")({
	validateSearch: (search: Record<string, unknown>): { next?: string } => ({
		next: getSafeNextPath(search.next),
	}),
	head: () => ({
		meta: socialMeta({
			title: "Sign in — Drawy",
			description:
				"Sign in to Drawy or create a free account to draw, collaborate in real time and share canvases.",
			path: "/login",
		}),
		links: [canonicalLink("/login")],
	}),
	beforeLoad: async ({ search }) => {
		const user = await getCurrentUser();
		if (user) {
			if (search.next) throw redirect({ href: search.next });
			throw redirect({ to: "/" });
		}
	},
	component: LoginPage,
});

function LoginPage() {
	const router = useRouter();
	const navigate = useNavigate();
	const { next } = Route.useSearch();

	const [mode, setMode] = useState<Mode>("signin");
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [usernameTouched, setUsernameTouched] = useState(false);
	const [submitAttempted, setSubmitAttempted] = useState(false);

	function switchMode(next: Mode) {
		setMode(next);
		setError(null);
		setPassword("");
	}

	const usernameInvalid = usernameError(username);
	const showUsernameError =
		(usernameTouched || submitAttempted) && usernameInvalid;

	async function handleSubmit() {
		setBusy(true);
		setError(null);
		setSubmitAttempted(true);

		const invalidUsername = usernameError(username);
		if (invalidUsername) {
			setError(invalidUsername);
			setBusy(false);
			return;
		}

		try {
			const displayUsername = normalizeUsername(username);
			if (mode === "signup") {
				await signUp({ data: { username: displayUsername, password } });
			} else {
				await signIn({ data: { username: displayUsername, password } });
			}

			await router.invalidate();
			if (next) {
				window.location.assign(next);
			} else {
				await navigate({ to: "/" });
			}
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "Something went wrong. Please try again.",
			);
		} finally {
			setBusy(false);
		}
	}

	return (
		<VStack gap={0} height="100dvh">
			<StackItem size="fill">
				<Center height="100%" padding={4} width="100%">
					<Card width="100%" maxWidth={380} padding={6}>
						<form
							onSubmit={(event) => {
								event.preventDefault();
								void handleSubmit();
							}}
						>
							<VStack gap={5}>
								<VStack gap={1} hAlign="center">
									<Icon icon={PenTool} size="lg" />
									<Heading level={1}>
										{mode === "signin"
											? "Sign in to Drawy"
											: "Create your Drawy account"}
									</Heading>
									<Text type="supporting">
										{mode === "signin"
											? "Access your drawings and shared canvases"
											: "A username and password is all it takes"}
									</Text>
								</VStack>

								{error && (
									<Card variant="muted" padding={3} role="alert">
										<Text type="supporting">{error}</Text>
									</Card>
								)}

								<VStack gap={3}>
									<TextInput
										label="Username"
										htmlName="username"
										autoComplete="username"
										value={username}
										onChange={(value) => {
											setUsername(value);
											setUsernameTouched(true);
										}}
										onBlur={() => setUsernameTouched(true)}
										onEnter={handleSubmit}
										hasAutoFocus
										placeholder="your_username"
										startIcon={<Icon icon={User} size="sm" />}
										isRequired
										status={
											showUsernameError
												? {
														type: "error",
														message: usernameInvalid,
													}
												: undefined
										}
									/>
									<HStack gap={2} align="end">
										<StackItem size="fill">
											<TextInput
												label="Password"
												htmlName="password"
												type={showPassword ? "text" : "password"}
												autoComplete={
													mode === "signup"
														? "new-password"
														: "current-password"
												}
												value={password}
												onChange={setPassword}
												onEnter={handleSubmit}
												placeholder="••••••••"
												startIcon={<Icon icon={LockKeyhole} size="sm" />}
												isRequired
											/>
										</StackItem>
										<IconButton
											label={showPassword ? "Hide password" : "Show password"}
											variant="ghost"
											size="sm"
											icon={
												<Icon icon={showPassword ? EyeOff : Eye} size="sm" />
											}
											onClick={() => setShowPassword((value) => !value)}
										/>
									</HStack>
								</VStack>

								<Button
									type="submit"
									label={mode === "signin" ? "Sign in" : "Create an account"}
									isLoading={busy}
									width="100%"
								/>
								{mode === "signup" && (
									<Text as="p" size="sm" type="supporting">
										By creating an account, You agree to our{" "}
										<Link href="/terms" isStandalone>
											Terms of Service
										</Link>{" "}
										and{" "}
										<Link href="/privacy" isStandalone>
											Privacy Policy
										</Link>
										.
									</Text>
								)}
								<Button
									type="button"
									label={
										mode === "signin"
											? "New here? Create an account"
											: "Already have an account? Sign in"
									}
									variant="ghost"
									onClick={() =>
										switchMode(mode === "signin" ? "signup" : "signin")
									}
									isDisabled={busy}
									width="100%"
								/>
							</VStack>
						</form>
					</Card>
				</Center>
			</StackItem>
			<SiteFooter />
		</VStack>
	);
}
