import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { Center } from "@astryxdesign/core/Center";
import { Spinner } from "@astryxdesign/core/Spinner";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { createFileRoute } from "@tanstack/react-router";
import { type ComponentType, useCallback, useEffect, useState } from "react";
import { NOINDEX_META, socialMeta } from "#/lib/site";

export const Route = createFileRoute("/view/$id")({
  // Share links are unlisted: anyone with the URL can open one, but it should
  // not turn up in search results.
  head: ({ params }) => ({
    meta: [
      ...socialMeta({
        title: "Shared canvas — Drawy",
        description: "Open a drawing shared with you on Drawy, a collaborative drawing workspace.",
        path: `/view/${params.id}`,
      }),
      NOINDEX_META,
    ],
  }),
  component: PublicCanvasRoute,
});

function LoadingShell() {
  return (
    <AppShell contentPadding={0}>
      <Center height="100%">
        <VStack gap={2} hAlign="center">
          <Spinner size="xl" />
          <Text type="supporting">Loading viewer...</Text>
        </VStack>
      </Center>
    </AppShell>
  );
}

function ViewerLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <AppShell contentPadding={0}>
      <Center height="100%">
        <VStack gap={3} hAlign="center" maxWidth={400}>
          <Text weight="medium">Failed to load the viewer</Text>
          <Text type="supporting" justify="center">
            The viewer bundle could not be downloaded. Check your connection and try again.
          </Text>
          <Button label="Retry" onClick={onRetry} />
        </VStack>
      </Center>
    </AppShell>
  );
}

function PublicCanvasRoute() {
  const { id } = Route.useParams();
  const [Viewer, setViewer] = useState<ComponentType<{ id: string }> | null>(null);
  const [moduleError, setModuleError] = useState(false);

  const loadViewer = useCallback(() => {
    let cancelled = false;
    setModuleError(false);
    void import("../components/canvas-viewer")
      .then((module) => {
        if (!cancelled) setViewer(() => module.CanvasViewer);
      })
      .catch((error) => {
        console.error("Failed to load viewer module:", error);
        if (!cancelled) setModuleError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => loadViewer(), [loadViewer]);

  if (moduleError) return <ViewerLoadError onRetry={loadViewer} />;
  if (!Viewer) return <LoadingShell />;
  return <Viewer id={id} />;
}
