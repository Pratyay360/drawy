import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { Link } from "@astryxdesign/core/Link";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { createFileRoute } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { PublicPage } from "#/components/public-page";
import { CONTACT_URL } from "#/components/site-footer";
import { canonicalLink, socialMeta } from "#/lib/site";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: socialMeta({
      title: "Contact — Drawy",
      description: "Report a bug, request a feature or ask a question about Drawy.",
      path: "/contact",
    }),
    links: [canonicalLink("/contact")],
  }),
  component: ContactPage,
});

function ContactPage() {
  return (
    <PublicPage>
      <VStack gap={3}>
        <Heading level={1}>Contact us</Heading>
        <Text as="p" type="large">
          Found a bug, spotted something odd, or want a feature that is not there yet? Tell us about
          it and we will get back to you.
        </Text>
      </VStack>

      <Card padding={5}>
        <VStack gap={4}>
          <VStack gap={1}>
            <Heading level={2}>Send a message</Heading>
            <Text type="supporting">
              The form below collects the details we need to answer you. It opens in a new tab, and
              you can attach a screenshot of the canvas there.
            </Text>
          </VStack>

          <HStack align="center" gap={3} wrap="wrap">
            <Button
              label="Open the contact form"
              href={CONTACT_URL}
              icon={<Icon icon={MessageCircle} size="sm" />}
              rel="noopener noreferrer"
              target="_blank"
              variant="primary"
            />
          </HStack>
        </VStack>
      </Card>

      <VStack gap={3}>
        <Heading level={2}>Before you write</Heading>
        <Text as="p" type="supporting">
          The{" "}
          <Link href="/help" isStandalone>
            help centre
          </Link>{" "}
          answers the questions we get most often, and the{" "}
          <Link
            href="https://github.com/pratyay360/drawy#readme"
            target="_blank"
            rel="noopener noreferrer"
            isStandalone
          >
            documentation
          </Link>{" "}
          covers setup, sharing and self-hosting.
        </Text>
      </VStack>
    </PublicPage>
  );
}
