import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { Center } from "@astryxdesign/core/Center";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Compass } from "lucide-react";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/** Shared 404 page used by the root route, the router default and the app shell. */
export function NotFoundPage() {
  return (
    <AppShell height="auto" contentPadding={0} topNav={<SiteHeader />}>
      <Center axis="horizontal" padding={4} width="100%">
        <VStack gap={4} maxWidth={480}>
          <EmptyState
            headingLevel={1}
            title="404 Page not found"
            description="The page you are looking for does not exist, or it has moved somewhere else."
            icon={<Icon icon={Compass} size="lg" />}
            actions={
              <HStack align="center" gap={3} wrap="wrap">
                <Button label="Go to your drawings" href="/" variant="primary" />
                <Button label="Read the help centre" href="/help" variant="secondary" />
              </HStack>
            }
          />
        </VStack>
      </Center>
      <SiteFooter />
    </AppShell>
  );
}
