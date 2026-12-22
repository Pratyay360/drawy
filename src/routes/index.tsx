import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { Link } from "@astryxdesign/core/Link";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Copy, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DrawyNibMark, SketchUnderline } from "#/components/drawy-marks";
import { LandingSketchpad } from "#/components/landing-sketchpad";
import { GITHUB_URL, SiteFooter } from "#/components/site-footer";
import { SiteHeader } from "#/components/site-header";
import { useTheme } from "#/hooks/usetheme";
import {
  canonicalLink,
  jsonLd,
  SITE_DESCRIPTION,
  SITE_NAME,
  SOFTWARE_APPLICATION_JSON_LD,
  siteUrl,
  socialMeta,
} from "#/lib/site";
import { type ThemeName, themeNames, themeRegistry } from "#/themes/index";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: socialMeta({
      title: `${SITE_NAME}: draw together in real time`,
      description: SITE_DESCRIPTION,
      path: "/",
    }),
    scripts: [jsonLd(SOFTWARE_APPLICATION_JSON_LD)],
    links: [canonicalLink("/")],
  }),
  component: HomePage,
});

const SUPPORTING_CAPABILITIES = [
  {
    detail: "Version history",
    title: "Automatic snapshots and one-click restore",
    body: "Drawy saves changes as you sketch and takes periodic snapshots, so you can roll back an earlier state without digging through local exports.",
  },
  {
    detail: "Flexible sharing",
    title: "Invite a co-editor or publish a view link",
    body: "Keep canvases private by default, add collaborators by Drawy username for shared editing, or share a read-only /view link anyone can open.",
  },
  {
    detail: "Shape libraries",
    title: "Public packs and your own reusable items",
    body: "Save community Excalidraw libraries to your workspace and collect shapes you draw into a personal library for future boards.",
  },
] as const;

const MCP_STATIC_DETAILS = [
  {
    label: "Authorization",
    value: "OAuth 2.0 consent (/oauth/consent)",
    mono: false,
  },
  { label: "Exports", value: ".excalidraw, PNG, SVG", mono: true },
] as const;

function McpConnectionPanel() {
  const [mcpUrl, setMcpUrl] = useState(() => siteUrl("/mcp"));
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">(
    "idle",
  );
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMcpUrl(`${window.location.origin}/mcp`);
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopyMcpLink() {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
    }
    try {
      await navigator.clipboard.writeText(mcpUrl);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
    timerRef.current = setTimeout(() => {
      setCopyStatus("idle");
    }, 2000);
  }

  return (
    <VStack gap={3} align="start">
      <Heading level={2}>
        Connect an agent at <code className="font-mono">/mcp</code>
      </Heading>
      <Text as="p" type="supporting">
        Authorize compatible LLM clients through Drawy&apos;s OAuth consent flow
        at <code className="font-mono text-sm">/mcp</code> so coding agents can
        inspect diagrams and collaborate in the same workspace alongside your
        team.
      </Text>
      <dl className="w-full divide-y divide-(--color-border) rounded-(--radius-container) border border-(--color-border-emphasized) bg-card px-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm">
          <dt className="text-(--color-text-secondary)">Endpoint</dt>
          <dd className="break-all font-mono text-(--color-text-primary)">
            {mcpUrl}
          </dd>
        </div>
        {MCP_STATIC_DETAILS.map((row) => (
          <div
            key={row.label}
            className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-sm"
          >
            <dt className="text-(--color-text-secondary)">{row.label}</dt>
            <dd
              className={
                row.mono
                  ? "font-mono text-(--color-text-primary)"
                  : "font-medium text-(--color-text-primary)"
              }
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      <HStack gap={3} align="center" wrap="wrap">
        <Button
          label={
            copyStatus === "copied"
              ? "Copied MCP link"
              : copyStatus === "error"
                ? "Could not copy link"
                : "Copy MCP link"
          }
          variant="secondary"
          size="md"
          icon={<Icon icon={copyStatus === "copied" ? Check : Copy} size="sm" />}
          onClick={() => void handleCopyMcpLink()}
          className="min-h-11"
        />
        <Link
          href="/help"
          isStandalone
          className="inline-flex min-h-11 items-center font-medium"
        >
          Browse the help centre
        </Link>
      </HStack>
    </VStack>
  );
}

function ThemeRibbon() {
  const { themeName, mode, setThemeName, toggleMode } = useTheme();
  const currentTheme = themeRegistry[themeName];

  return (
    <section
      aria-label="Workspace theme switcher"
      className="border-y border-(--color-border) bg-sidebar"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-0.5 lg:max-w-sm">
          <Text size="sm" weight="semibold">
            Studio palette
          </Text>
          <Text size="sm" type="supporting">
            Boards and tools adapt to the active Astryx theme ({currentTheme.label}, {mode} mode).
          </Text>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 lg:shrink-0">
          {themeNames.map((name: ThemeName) => {
            const entry = themeRegistry[name];
            const selected = name === themeName;
            const paperColor = entry.theme.tokens["--color-background-body"] as string;
            const inkColor = entry.theme.tokens["--color-accent"] as string;
            return (
              <button
                key={name}
                type="button"
                aria-pressed={selected}
                onClick={() => setThemeName(name)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-(--radius-element) border px-3 text-sm font-medium transition-colors"
                style={{
                  backgroundColor: selected
                    ? "var(--color-accent)"
                    : "var(--color-background-card)",
                  color: selected ? "var(--color-on-accent)" : "var(--color-text-primary)",
                  borderColor: selected ? "var(--color-accent)" : "var(--color-border-emphasized)",
                }}
              >
                <span
                  aria-hidden="true"
                  className="inline-flex h-4 w-4 shrink-0 overflow-hidden rounded-full border"
                  style={{
                    borderColor: selected
                      ? "color-mix(in oklab, var(--color-on-accent) 45%, transparent)"
                      : "var(--color-border-emphasized)",
                  }}
                >
                  <span className="h-full w-1/2" style={{ backgroundColor: paperColor }} />
                  <span className="h-full w-1/2" style={{ backgroundColor: inkColor }} />
                </span>
                <span>{entry.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            disabled={currentTheme.darkOnly}
            onClick={toggleMode}
            aria-label={
              currentTheme.darkOnly
                ? `${currentTheme.label} supports dark mode only`
                : `Switch to ${mode === "dark" ? "light" : "dark"} mode`
            }
            className="inline-flex min-h-11 items-center gap-1.5 rounded-(--radius-element) border border-(--color-border-emphasized) bg-(--color-background-muted) px-3 text-sm font-medium text-(--color-text-primary) transition-colors hover:bg-card disabled:opacity-50"
          >
            {mode === "dark" ? (
              <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {currentTheme.darkOnly ? "Dark only" : mode === "dark" ? "Light mode" : "Dark mode"}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}

function MultiplayerDiagram() {
  return (
    <svg
      viewBox="0 0 420 184"
      fill="none"
      aria-hidden="true"
      className="mt-5 w-full rounded-(--radius-container) border border-(--color-border) bg-background p-3"
    >
      {/* Shared board frame */}
      <rect
        x="16"
        y="20"
        width="164"
        height="94"
        rx="10"
        fill="var(--color-background-card)"
        stroke="var(--color-text-primary)"
        strokeWidth="2"
      />
      <text x="32" y="50" fill="var(--color-text-primary)" fontSize="14" fontWeight="600">
        Shared canvas
      </text>
      <path
        d="M 32 72 Q 86 66 156 74"
        stroke="var(--color-text-accent)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M 32 90 Q 74 85 128 91"
        stroke="var(--color-text-secondary)"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* Cursor A */}
      <path d="M 196 38 L 208 64 L 213 54 L 224 50 Z" fill="var(--color-accent)" />
      <rect
        x="228"
        y="38"
        width="78"
        height="26"
        rx="6"
        fill="var(--color-background-card)"
        stroke="var(--color-border-emphasized)"
        strokeWidth="1.5"
      />
      <text x="241" y="55" fill="var(--color-text-primary)" fontSize="12" fontWeight="500">
        Cursor A
      </text>

      {/* Cursor B */}
      <path d="M 146 128 L 158 154 L 163 144 L 174 140 Z" fill="var(--color-text-primary)" />
      <rect
        x="178"
        y="128"
        width="78"
        height="26"
        rx="6"
        fill="var(--color-background-card)"
        stroke="var(--color-border-emphasized)"
        strokeWidth="1.5"
      />
      <text x="191" y="145" fill="var(--color-text-primary)" fontSize="12" fontWeight="500">
        Cursor B
      </text>

      {/* Ephemeral room chat schematic */}
      <rect
        x="276"
        y="86"
        width="128"
        height="78"
        rx="10"
        fill="var(--color-background-card)"
        stroke="var(--color-border-emphasized)"
        strokeWidth="1.8"
        strokeDasharray="5 4"
      />
      <text x="292" y="114" fill="var(--color-text-accent)" fontSize="12" fontWeight="600">
        Room chat
      </text>
      <text x="292" y="136" fill="var(--color-text-secondary)" fontSize="12">
        Ephemeral only,
      </text>
      <text x="292" y="152" fill="var(--color-text-secondary)" fontSize="12">
        cleared on exit
      </text>
    </svg>
  );
}

function HomePage() {
  return (
    <AppShell height="auto" contentPadding={0} topNav={<SiteHeader />} variant="wash">
      <div id="main-content" className="w-full">
        {/* Section 1: Asymmetric Studio Hero */}
        <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 md:py-12 lg:py-14">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="flex flex-col items-start gap-5 lg:col-span-5">
              <Heading level={1} className="drawy-hero-title">
                Draw{" "}
                <span className="whitespace-nowrap">
                  <span
                    className="drawy-display-script relative inline-block pe-1"
                    style={{ color: "var(--color-text-accent)" }}
                  >
                    together
                    <SketchUnderline
                      className="pointer-events-none absolute -bottom-1 left-0 h-3 w-full"
                      style={{ color: "var(--color-text-accent)" }}
                    />
                  </span>
                  ,
                </span>{" "}
                on one shared canvas.
              </Heading>

              <Text as="p" type="large">
                Drawy pairs Excalidraw with real-time multiplayer rooms, ephemeral side chat, and
                automatic version snapshots. Pick a username and open a board.
              </Text>

              <HStack gap={3} align="center" wrap="wrap">
                <Button
                  label="Start drawing"
                  href="/login"
                  icon={<DrawyNibMark className="h-4 w-4" />}
                  size="lg"
                  variant="primary"
                  className="min-h-11 px-5"
                />
                <Button
                  label="Read about Drawy"
                  href="/about"
                  size="lg"
                  variant="secondary"
                  className="min-h-11 px-5"
                />
              </HStack>

              <Text size="sm" type="supporting">
                No email address required. Canvases stay private until you share them.
              </Text>
            </div>

            <div className="min-w-0 lg:col-span-7">
              <LandingSketchpad />
            </div>
          </div>
        </section>

        {/* Section 2: Interactive Astryx Theme & Mode Switcher */}
        <ThemeRibbon />

        {/* Section 3: Asymmetric 1 + 3 Capabilities Composition */}
        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-14 lg:py-16">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
            <div className="flex flex-col justify-between rounded-(--radius-container) border border-(--color-border-emphasized) bg-card p-6 lg:col-span-6 lg:p-8">
              <VStack gap={3}>
                <Text size="sm" weight="semibold" style={{ color: "var(--color-text-accent)" }}>
                  Live multiplayer workspace
                </Text>
                <Heading level={2} className="drawy-section-title">
                  Sketch in the same room without losing the thread.
                </Heading>
                <Text as="p" type="supporting">
                  See other collaborators&apos; cursors, active selections, and hand-drawn strokes
                  as they happen on Cloudflare Durable Objects. Use the sidebar chat to coordinate
                  while you draw; messages stay ephemeral and are never written to disk.
                </Text>
              </VStack>
              <MultiplayerDiagram />
            </div>

            <div className="grid grid-cols-1 divide-y divide-(--color-border) sm:grid-cols-3 sm:gap-6 sm:divide-y-0 lg:col-span-6 lg:grid-cols-1 lg:gap-0 lg:divide-y">
              {SUPPORTING_CAPABILITIES.map((item) => (
                <div
                  key={item.title}
                  className="py-5 first:pt-0 last:pb-0 sm:py-0 lg:py-5 lg:first:pt-0 lg:last:pb-0"
                >
                  <Text size="sm" weight="semibold" style={{ color: "var(--color-text-accent)" }}>
                    {item.detail}
                  </Text>
                  <Heading level={3} className="mt-1">
                    {item.title}
                  </Heading>
                  <Text as="p" type="supporting" className="mt-1.5">
                    {item.body}
                  </Text>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Section 4: Open Architecture & MCP Collaboration Band */}
        <section className="border-t border-(--color-border) bg-(--color-background-muted)">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-10 sm:px-6 md:grid-cols-2 md:gap-12 md:py-14">
            <VStack gap={3} align="start">
              <Heading level={2}>Open formats, zero lock-in</Heading>
              <Text as="p" type="supporting">
                Drawy saves boards in Cloudflare D1 and uploaded images in R2 while keeping every
                canvas exportable as standard <code className="font-mono text-sm">.excalidraw</code>
                , PNG, and SVG files. Import existing{" "}
                <code className="font-mono text-sm">.excalidraw</code> drawings anytime, or inspect
                the open-source codebase.
              </Text>
              <HStack gap={4} wrap="wrap" align="center">
                <Link
                  href="/about"
                  isStandalone
                  className="inline-flex min-h-11 items-center font-medium"
                >
                  How Drawy is built
                </Link>
                <Link
                  href={GITHUB_URL}
                  isStandalone
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center font-medium"
                >
                  Source on GitHub
                </Link>
              </HStack>
            </VStack>

            <McpConnectionPanel />
          </div>
        </section>

        {/* Section 5: Full-Width Closing Band */}
        <section className="border-t border-(--color-border) bg-sidebar">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-10 sm:px-6 md:py-14 lg:flex-row lg:items-center">
            <VStack gap={2} maxWidth={560}>
              <Heading level={2} className="drawy-section-title">
                Start a board now.
              </Heading>
              <Text as="p" type="supporting">
                Choose a username and password (anything above length 2)
              </Text>
            </VStack>
            <HStack gap={3} wrap="wrap" align="center">
              <Button
                label="Create a free account"
                href="/login"
                icon={<DrawyNibMark className="h-4 w-4" />}
                size="lg"
                variant="primary"
                className="min-h-11 px-5"
              />
              <Button
                label="View documentation"
                href="https://pratyay360.github.io/guides/drawy/"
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
