import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { Center } from "@astryxdesign/core/Center";
import { Spinner } from "@astryxdesign/core/Spinner";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { createFileRoute } from "@tanstack/react-router";
import { type ComponentType, useCallback, useEffect, useState } from "react";
import { getCurrentUser } from "#/lib/session";
import { NOINDEX_META } from "#/lib/site";
import { Sidebar } from "../../../components/sidebar";

export const Route = createFileRoute("/_authenticated/canvas/$id")({
  head: () => ({
    meta: [{ title: "Canvas — Drawy" }, NOINDEX_META],
  }),
  component: CanvasRoute,
});

function LoadingShell() {
  return (
    <AppShell contentPadding={0} sideNav={<Sidebar />}>
      <Center height="100%">
        <VStack gap={2} hAlign="center">
          <Spinner size="xl" />
          <Text type="supporting">Loading editor...</Text>
        </VStack>
      </Center>
    </AppShell>
  );
}

function EditorLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <AppShell contentPadding={0} sideNav={<Sidebar />}>
      <Center height="100%">
        <VStack gap={3} hAlign="center" maxWidth={400}>
          <Text weight="medium">Failed to load the editor</Text>
          <Text type="supporting" justify="center">
            The editor bundle could not be downloaded. Check your connection and try again.
          </Text>
          <Button label="Retry" onClick={onRetry} />
        </VStack>
      </Center>
    </AppShell>
  );
}

function CanvasRoute() {
  const { id } = Route.useParams();
  const [Editor, setEditor] = useState<ComponentType<{
    id: string;
    username?: string;
  }> | null>(null);
  const [moduleError, setModuleError] = useState(false);
  const [username, setUsername] = useState<string>("");

  const loadEditor = useCallback(() => {
    let cancelled = false;
    setModuleError(false);
    void import("../../../components/canvas-editor")
      .then((module) => {
        if (!cancelled) setEditor(() => module.CanvasEditor);
      })
      .catch((error) => {
        console.error("Failed to load editor module:", error);
        if (!cancelled) setModuleError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getCurrentUser().then((currentUser) => {
      if (!cancelled && currentUser?.username) {
        setUsername(currentUser.username);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => loadEditor(), [loadEditor]);

  if (moduleError) return <EditorLoadError onRetry={loadEditor} />;
  if (!Editor) return <LoadingShell />;
  return <Editor id={id} username={username} />;
}
