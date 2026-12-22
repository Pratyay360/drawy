import type { BinaryFiles } from "@excalidraw/excalidraw/types";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useCanvasStore } from "#/stores/canvas";
import {
  canvasQueryOptions,
  sanitizeExcalidrawAppState,
  saveCanvas,
} from "../../services/canvases";
import { getUserLibrary } from "../../services/libraries";
import { pruneUnusedFiles } from "../../utils/assets";
import { CanvasRealtime, mergeElements, type ScenePayload } from "../../utils/canvas-realtime";
import { getPersistentAppState } from "../library-browser/utils";

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms}ms — slow network`)),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer)) as Promise<T>;
}

interface UseCanvasLifecycleOptions {
  id: string;
}

export function useCanvasLifecycle({ id }: UseCanvasLifecycleOptions) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const {
    canvasData,
    loading,
    loadError,
    isChangingCanvas,
    elements,
    appState,
    excalidrawAPI,
    excalidrawModule,
    moduleError,
    saveStatus,
    collaborators,
    username,
    setCanvasData,
    setLoading,
    setLoadError,
    setIsChangingCanvas,
    setElements,
    setAppState,
    setExcalidrawAPI,
    setExcalidrawModule,
    setModuleError,
    setSaveStatus,
    setCollaborators,
    reset: resetCanvas,
  } = useCanvasStore(
    useShallow((s) => ({
      canvasData: s.canvasData,
      loading: s.loading,
      loadError: s.loadError,
      isChangingCanvas: s.isChangingCanvas,
      elements: s.elements,
      appState: s.appState,
      excalidrawAPI: s.excalidrawAPI,
      excalidrawModule: s.excalidrawModule,
      moduleError: s.moduleError,
      saveStatus: s.saveStatus,
      collaborators: s.collaborators,
      username: s.username,
      setCanvasData: s.setCanvasData,
      setLoading: s.setLoading,
      setLoadError: s.setLoadError,
      setIsChangingCanvas: s.setIsChangingCanvas,
      setElements: s.setElements,
      setAppState: s.setAppState,
      setExcalidrawAPI: s.setExcalidrawAPI,
      setExcalidrawModule: s.setExcalidrawModule,
      setModuleError: s.setModuleError,
      setSaveStatus: s.setSaveStatus,
      setCollaborators: s.setCollaborators,
      reset: s.reset,
    })),
  );

  const filesRef = useRef<BinaryFiles>({});
  const initialLibraryItemsRef = useRef<Promise<
    import("@excalidraw/excalidraw/types").LibraryItems
  > | null>(null);
  if (!initialLibraryItemsRef.current) {
    initialLibraryItemsRef.current = getUserLibrary();
  }
  const isSavingRef = useRef(false);
  const realtimeRef = useRef<CanvasRealtime | null>(null);
  const [awareness, setAwareness] = useState<
    import("y-protocols/awareness").Awareness | undefined
  >();
  const applyingRemoteRef = useRef(false);
  const lastLocalEditRef = useRef(0);
  const lastSavedData = useRef<{
    elements: { id: string; version: number }[];
    appState: Partial<import("@excalidraw/excalidraw/types").AppState>;
  }>({
    elements: [],
    appState: {},
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    void (async () => {
      try {
        setModuleError(null);
        const mod = await withTimeout(import("@excalidraw/excalidraw"), 15000, "Loading editor");
        await import("@excalidraw/excalidraw/index.css");
        if (!cancelled) {
          setExcalidrawModule(mod);
          setModuleError(null);
        }
      } catch (err) {
        console.error("Failed to load Excalidraw:", err);
        if (!cancelled) {
          setModuleError(
            err instanceof Error
              ? err.message
              : "Failed to load editor — slow network, please retry",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setExcalidrawModule, setModuleError]);

  // --- Fetch canvas ---
  const fetchSeqRef = useRef(0);
  const fetchCanvas = useCallback(
    async (canvasId: string, isInitialMount: boolean) => {
      const seq = ++fetchSeqRef.current;
      if (isInitialMount) {
        setLoading(true);
      } else {
        setIsChangingCanvas(true);
      }
      setLoadError(null);

      try {
        const data = await queryClient.fetchQuery(canvasQueryOptions(canvasId));
        if (seq !== fetchSeqRef.current) return;
        if (data) {
          const sanitizedAppState = sanitizeExcalidrawAppState(data.appState);
          const resolvedElements = data.elements || [];
          const resolvedFiles = data.files || {};

          filesRef.current = resolvedFiles;
          setCanvasData({
            ...data,
            appState: sanitizedAppState,
            files: resolvedFiles,
          });
          setElements(resolvedElements);
          setAppState(sanitizedAppState);
          setLoadError(null);

          lastSavedData.current = {
            elements: resolvedElements.map((e) => ({
              id: e.id,
              version: e.version,
            })),
            appState: getPersistentAppState(sanitizedAppState),
          };

          const api = useCanvasStore.getState().excalidrawAPI;
          if (api) {
            if (resolvedFiles && Object.keys(resolvedFiles).length > 0) {
              api.addFiles(Object.values(resolvedFiles));
            }
            // SAFETY: sanitizedAppState is Partial<AppState> produced by sanitizeExcalidrawAppState.
            api.updateScene({
              elements: resolvedElements,
              appState: {
                ...sanitizedAppState,
              } as import("@excalidraw/excalidraw/types").AppState,
            });
          }
        } else {
          void navigate({ to: "/drawings" });
        }
      } catch (error) {
        if (seq !== fetchSeqRef.current) return;
        console.error("Failed to load canvas:", error);
        setLoadError(
          error instanceof Error
            ? error.message
            : "Failed to load canvas — check network and retry",
        );
      } finally {
        // A stale request must not touch the loading state, but a
        // `return` here would swallow the error of the try block.
        if (seq === fetchSeqRef.current) {
          if (isInitialMount) {
            setLoading(false);
          } else {
            setIsChangingCanvas(false);
          }
        }
      }
    },
    [
      navigate,
      queryClient,
      setCanvasData,
      setElements,
      setAppState,
      setLoading,
      setLoadError,
      setIsChangingCanvas,
    ],
  );

  // Excalidraw invokes `excalidrawAPI` inside its constructor (render phase);
  // defer updating Zustand so we never update CanvasEditor mid-render.
  const handleExcalidrawAPI = useCallback(
    (api: import("@excalidraw/excalidraw/types").ExcalidrawImperativeAPI) => {
      if (useCanvasStore.getState().excalidrawAPI === api) return;
      queueMicrotask(() => {
        if (useCanvasStore.getState().excalidrawAPI !== api) {
          setExcalidrawAPI(api);
        }
      });
    },
    [setExcalidrawAPI],
  );

  useEffect(() => {
    if (!id) return;
    setSaveStatus("saved");
    const isInitialMount = !useCanvasStore.getState().excalidrawAPI;
    void fetchCanvas(id, isInitialMount);
  }, [id, fetchCanvas, setSaveStatus]);

  // --- Subscribe to canvas events (cross-tab only, no /parties) ---
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== "drawy-canvas-sync" || !e.newValue) return;
      try {
        const detail = JSON.parse(e.newValue) as {
          kind?: string;
          canvasId?: string;
          title?: string;
          updatedAt?: string;
        };
        if (!id || detail.canvasId !== id) return;
        if (detail.kind === "deleted") {
          void navigate({ to: "/drawings" });
          return;
        }
        if (detail.kind === "renamed" && detail.title !== undefined) {
          const current = useCanvasStore.getState().canvasData;
          if (current && current.id === id) {
            setCanvasData({
              ...current,
              title: detail.title,
              updatedAt: detail.updatedAt ?? current.updatedAt,
            });
          }
          return;
        }
        if (detail.kind === "saved" || detail.kind === "shared" || detail.kind === "restored") {
          void fetchCanvas(id, false);
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [id, fetchCanvas, navigate, setCanvasData]);

  // --- Realtime sync (Durable Object rooms) ---
  useEffect(() => {
    if (!id || !excalidrawAPI) return;
    const rt = new CanvasRealtime(id, username || "Anonymous");
    realtimeRef.current = rt;
    rt.connect();
    setAwareness(rt.getAwareness());

    const offScene = rt.onScene((payload: ScenePayload) => {
      if (payload.files && Object.keys(payload.files).length > 0) {
        filesRef.current = { ...filesRef.current, ...payload.files };
        excalidrawAPI.addFiles(Object.values(payload.files));
      }
      const merged = mergeElements(excalidrawAPI.getSceneElements(), payload.elements);
      applyingRemoteRef.current = true;
      lastSavedData.current = {
        elements: merged.map((e) => ({ id: e.id, version: e.version })),
        appState: lastSavedData.current.appState,
      };
      excalidrawAPI.updateScene({ elements: merged });
      applyingRemoteRef.current = false;
    });

    const offSaved = rt.onSaved(() => {
      // Don't clobber the local user's in-progress edits.
      if (Date.now() - lastLocalEditRef.current < 4000) return;
      void fetchCanvas(id, false);
    });

    const offPresence = rt.onPresence((count) => setCollaborators(count));

    return () => {
      offScene();
      offSaved();
      offPresence();
      rt.disconnect();
      realtimeRef.current = null;
      setAwareness(undefined);
    };
  }, [id, excalidrawAPI, fetchCanvas, setCollaborators, username]);

  // --- Auto-save ---
  useEffect(() => {
    if (loading || isChangingCanvas || !id || saveStatus !== "unsaved") return;

    const timer = setTimeout(async () => {
      setSaveStatus("saving");
      isSavingRef.current = true;
      try {
        const prunedFiles = pruneUnusedFiles(filesRef.current, elements);
        filesRef.current = prunedFiles;
        await saveCanvas(id, elements, appState, prunedFiles);
        setSaveStatus("saved");
        realtimeRef.current?.broadcastSaved();
      } catch (error) {
        console.error("Failed to auto-save canvas:", error);
        setSaveStatus("unsaved");
      } finally {
        isSavingRef.current = false;
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [elements, appState, id, loading, isChangingCanvas, saveStatus, setSaveStatus]);

  // --- Reset store state on unmount ---
  useEffect(() => {
    return () => {
      resetCanvas();
    };
  }, [resetCanvas]);

  return {
    awareness,
    canvasData,
    loading,
    loadError,
    isChangingCanvas,
    elements,
    appState,
    excalidrawAPI,
    excalidrawModule,
    moduleError,
    saveStatus,
    collaborators,
    username,
    filesRef,
    initialLibraryItemsRef,
    isSavingRef,
    realtimeRef,
    applyingRemoteRef,
    lastLocalEditRef,
    lastSavedData,
    setCanvasData,
    setElements,
    setAppState,
    setExcalidrawAPI: handleExcalidrawAPI,
    setSaveStatus,
    setIsEditingTitle: useCanvasStore.getState().setIsEditingTitle,
    setTitleInput: useCanvasStore.getState().setTitleInput,
    setLoadError,
    setModuleError,
    fetchCanvas,
  };
}
