import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { Link } from "@astryxdesign/core/Link";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { PenTool, ShieldCheck } from "lucide-react";
import { SiteFooter } from "#/components/site-footer";
import { getMcpConsentDetails } from "#/lib/mcp-oauth";
import { NOINDEX_META, socialMeta } from "#/lib/site";

export const Route = createFileRoute("/oauth/consent")({
  head: () => ({
    meta: [
      ...socialMeta({
        title: "Drawy mCP",
        description: "Authorize an app to access Drawy on your behalf.",
        path: "/oauth/consent",
      }),
      NOINDEX_META,
    ],
  }),
  beforeLoad: async ({ location }) => {
    const details = await getMcpConsentDetails({
      data: { search: location.searchStr },
    });
    if (details.kind === "unauthenticated") {
      throw redirect({
        to: "/login",
        search: { next: location.href },
      });
    }
    if (details.kind === "redirect") {
      throw redirect({ href: details.redirectUrl });
    }
    return { details };
  },
  component: McpConsentPage,
});

function McpConsentPage() {
  const { details } = Route.useRouteContext();

  if (details.kind === "error") {
    return (
      <VStack gap={0} height="100dvh">
        <StackItem size="fill">
          <Center height="100%" padding={4} width="100%">
            <Card width="100%" maxWidth={420} padding={6}>
              <VStack gap={4}>
                <Heading level={1}>Authorization request rejected</Heading>
                <Text>{details.message}</Text>
                <Link href="/" isStandalone>
                  Back to Drawy
                </Link>
              </VStack>
            </Card>
          </Center>
        </StackItem>
        <SiteFooter />
      </VStack>
    );
  }

  return (
    <VStack gap={0} height="100dvh">
      <StackItem size="fill">
        <Center height="100%" padding={4} width="100%">
          <Card width="100%" maxWidth={420} padding={6}>
            <form method="post" action="/oauth/authorize">
              {Object.entries(details.params).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <VStack gap={5}>
                <VStack gap={1} hAlign="center">
                  <Icon icon={PenTool} size="lg" />
                  <Heading level={1}>Authorize {details.clientName}</Heading>
                  <Text type="supporting">Signed in as {details.username}</Text>
                </VStack>

                <Card variant="muted" padding={4}>
                  <HStack gap={3} align="start">
                    <Icon icon={ShieldCheck} size="md" />
                    <StackItem size="fill">
                      <VStack gap={2}>
                        <Text>
                          {details.clientName} is requesting access to your Drawy canvases through
                          MCP.
                        </Text>
                        <Text type="supporting">Redirect to: {details.redirectHost}.</Text>
                      </VStack>
                    </StackItem>
                  </HStack>
                </Card>

                <VStack gap={2}>
                  <Button
                    type="submit"
                    name="decision"
                    value="approve"
                    label="Authorize"
                    width="100%"
                  />
                  <Button
                    type="submit"
                    name="decision"
                    value="deny"
                    label="Cancel"
                    variant="ghost"
                    width="100%"
                  />
                </VStack>
              </VStack>
            </form>
          </Card>
        </Center>
      </StackItem>
      <SiteFooter />
    </VStack>
  );
}
