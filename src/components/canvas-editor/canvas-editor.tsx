import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { Center } from "@astryxdesign/core/Center";
import { Divider } from "@astryxdesign/core/Divider";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
	ArrowLeft,
	Download,
	FileCode,
	History,
	Image,
	Layers,
	MessageSquare,
	Pencil,
	PenTool,
	Save,
	Share2,
	Upload,
} from "lucide-react";
import {
	lazy,
	type KeyboardEvent as ReactKeyboardEvent,
	Suspense,
	useCallback,
	useEffect,
	useMemo,
	useRef,
} from "react";
import { useShallow } from "zustand/react/shallow";
import { getCurrentUser } from "#/lib/session";
import { useCanvasStore } from "#/stores/canvas";
import { useUIStore } from "#/stores/ui";
import { useTheme } from "../../hooks/usetheme";
import {
	type CanvasData,
	canvasKeys,
	updateCanvasTitle,
} from "../../services/canvases";
import {
	type ExcalidrawLibraryFile,
	getLibraryAssetUrl,
	installLibraryItems,
	onLibraryItemsInstalled,
	setUserLibrary,
	toLibraryItems,
} from "../../services/libraries";
import { ChatPanel } from "../chat-panel";
import { LibraryPanelTab } from "../library-panel-tab";
import { Sidebar } from "../sidebar";
import { useCanvasHandlers } from "./use-canvas-handlers";
import { useCanvasLifecycle } from "./use-canvas-lifecycle";

const RealtimeCursors = lazy(() =>
	import("../realtime-cursors").then((m) => ({ default: m.RealtimeCursors })),
);

const NOOP_POINTER_UPDATE = () => {};

const UI_OPTIONS = {
	canvasActions: {
		changeViewBackgroundColor: false,
	},
};

interface CanvasEditorProps {
	id: string;
	username?: string;
}

export function CanvasEditor({
	id,
	username: propUsername,
}: CanvasEditorProps) {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const { mode } = useTheme();

	// --- Lifecycle hook (loading, saving, realtime) ---
	const lifecycle = useCanvasLifecycle({ id });

	// --- Handlers hook (export, import, save, change) ---
	const handlers = useCanvasHandlers({
		id,
		filesRef: lifecycle.filesRef,
		excalidrawAPI: lifecycle.excalidrawAPI,
		isSavingRef: lifecycle.isSavingRef,
		realtimeRef: lifecycle.realtimeRef,
		applyingRemoteRef: lifecycle.applyingRemoteRef,
		lastLocalEditRef: lifecycle.lastLocalEditRef,
		lastSavedData: lifecycle.lastSavedData,
	});

	const { openShareCanvas, openVersionHistory } = useUIStore(
		useShallow((s) => ({
			openShareCanvas: s.openShareCanvas,
			openVersionHistory: s.openVersionHistory,
		})),
	);

	// --- Username initialization ---
	const setUsername = useCanvasStore((s) => s.setUsername);
	useEffect(() => {
		if (propUsername) {
			setUsername(propUsername);
			return;
		}
		let cancelled = false;
		void getCurrentUser().then((currentUser) => {
			if (!cancelled && currentUser?.username) {
				setUsername(currentUser.username);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [propUsername, setUsername]);

	// --- Library change handler ---
	const librarySaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
		null,
	);
	const pendingLibraryRef = useRef<
		import("@excalidraw/excalidraw/types").LibraryItem[] | null
	>(null);

	const handleLibraryChange = useCallback(
		(items: readonly import("@excalidraw/excalidraw/types").LibraryItem[]) => {
			pendingLibraryRef.current = [...items];
			if (librarySaveTimerRef.current !== null) {
				globalThis.clearTimeout(librarySaveTimerRef.current);
			}
			librarySaveTimerRef.current = globalThis.setTimeout(() => {
				const toSave = pendingLibraryRef.current;
				pendingLibraryRef.current = null;
				if (toSave) void setUserLibrary(toSave);
			}, 300);
		},
		[],
	);

	useEffect(() => {
		return () => {
			if (librarySaveTimerRef.current !== null) {
				clearTimeout(librarySaveTimerRef.current);
				librarySaveTimerRef.current = null;
			}
			const toSave = pendingLibraryRef.current;
			pendingLibraryRef.current = null;
			if (toSave) void setUserLibrary(toSave);
		};
	}, []);

	useEffect(() => {
		if (!lifecycle.excalidrawAPI) return;
		return onLibraryItemsInstalled((items) => {
			void lifecycle.excalidrawAPI?.updateLibrary({
				libraryItems: items,
				merge: true,
			});
		});
	}, [lifecycle.excalidrawAPI]);

	useEffect(() => {
		if (!lifecycle.excalidrawAPI) return;

		const rawHash = globalThis.location.hash.replace(/^#/, "");
		if (!rawHash.includes("addLibrary")) return;

		const params = new URLSearchParams(rawHash);
		const rawLibraryUrl = params.get("addLibrary");
		if (!rawLibraryUrl) return;

		// Clear the hash immediately so a refresh doesn't re-import.
		globalThis.history.replaceState(
			null,
			"",
			globalThis.location.pathname + globalThis.location.search,
		);

		void (async () => {
			try {
				const contentUrl = getLibraryAssetUrl(rawLibraryUrl);
				const response = await fetch(contentUrl);
				if (!response.ok)
					throw new Error(`HTTP error! status: ${response.status}`);
				const content = (await response.json()) as ExcalidrawLibraryFile;
				const libraryId =
					contentUrl
						.split("?")[0]
						.split("/")
						.pop()
						?.replace(/\.excalidrawlib$/i, "") || "imported";
				const items = await toLibraryItems(content, libraryId);
				if (items.length === 0) {
					console.warn("addLibrary callback: no items found in", contentUrl);
					return;
				}
				await installLibraryItems(items);
			} catch (error) {
				console.error(
					"Failed to import library from addLibrary callback:",
					error,
				);
			}
		})();
	}, [lifecycle.excalidrawAPI]);

	// --- Title editing ---
	const { isEditingTitle, titleInput, setIsEditingTitle, setTitleInput } =
		useCanvasStore(
			useShallow((s) => ({
				isEditingTitle: s.isEditingTitle,
				titleInput: s.titleInput,
				setIsEditingTitle: s.setIsEditingTitle,
				setTitleInput: s.setTitleInput,
			})),
		);

	const handleTitleSave = useCallback(async () => {
		if (!id || !titleInput.trim()) return;
		try {
			const title = titleInput.trim();
			await updateCanvasTitle(id, title);
			queryClient.setQueryData<CanvasData | null>(
				canvasKeys.detail(id),
				(prev) =>
					prev ? { ...prev, title, updatedAt: new Date().toISOString() } : prev,
			);
			void queryClient.invalidateQueries({ queryKey: canvasKeys.list() });
			if (lifecycle.canvasData) {
				lifecycle.setCanvasData({
					...lifecycle.canvasData,
					title,
				});
			}
			setIsEditingTitle(false);
		} catch (error) {
			console.error("Failed to update title:", error);
		}
	}, [
		id,
		queryClient,
		titleInput,
		lifecycle.canvasData,
		lifecycle.setCanvasData,
		setIsEditingTitle,
	]);

	const handleTitleKeyDown = useCallback(
		(e: ReactKeyboardEvent) => {
			if (e.key === "Enter") {
				void handleTitleSave();
			} else if (e.key === "Escape") {
				setTitleInput(lifecycle.canvasData?.title || "");
				setIsEditingTitle(false);
			}
		},
		[
			handleTitleSave,
			lifecycle.canvasData?.title,
			setTitleInput,
			setIsEditingTitle,
		],
	);

	const excalidrawChildren = useMemo(() => {
		const mod = lifecycle.excalidrawModule;
		if (!mod) return null;
		return (
			<>
				<mod.MainMenu>
					<mod.MainMenu.DefaultItems.ClearCanvas />
					<mod.MainMenu.Separator />
					<mod.MainMenu.Item
						onSelect={handlers.handleExportToJSON}
						icon={<Icon icon={Download} size="sm" />}
					>
						Export File (.excalidraw)
					</mod.MainMenu.Item>
					<mod.MainMenu.Item
						onSelect={handlers.handleImportFromJSON}
						icon={<Icon icon={Upload} size="sm" />}
					>
						Import File (.excalidraw)
					</mod.MainMenu.Item>
					<mod.MainMenu.Separator />
					<mod.MainMenu.Item
						onSelect={handlers.handleExportToPNG}
						icon={<Icon icon={Image} size="sm" />}
					>
						Export as PNG
					</mod.MainMenu.Item>
					<mod.MainMenu.Item
						onSelect={handlers.handleExportToSVG}
						icon={<Icon icon={FileCode} size="sm" />}
					>
						Export as SVG
					</mod.MainMenu.Item>
					<mod.MainMenu.Separator />
					<mod.MainMenu.DefaultItems.Help />
				</mod.MainMenu>
				<mod.WelcomeScreen>
					<mod.WelcomeScreen.Center>
						<mod.WelcomeScreen.Center.Logo>
							<Icon icon={PenTool} size="lg" />
						</mod.WelcomeScreen.Center.Logo>
						<mod.WelcomeScreen.Center.Heading>
							Drawy
						</mod.WelcomeScreen.Center.Heading>
						<mod.WelcomeScreen.Center.MenuItemHelp />
						<Text type="supporting" justify="center">
							Sketch, add shapes, or use templates. Changes save automatically.
						</Text>
					</mod.WelcomeScreen.Center>
				</mod.WelcomeScreen>

				<mod.DefaultSidebar>
					<mod.DefaultSidebar.TabTriggers>
						<mod.Sidebar.TabTrigger
							tab="drawy-libraries"
							title="Drawy libraries"
							aria-label="Drawy libraries"
						>
							<Icon icon={Layers} size="sm" />
						</mod.Sidebar.TabTrigger>
						<mod.Sidebar.TabTrigger
							tab="drawy-chat"
							title="Chat"
							aria-label="Chat"
						>
							<Icon icon={MessageSquare} size="sm" />
						</mod.Sidebar.TabTrigger>
					</mod.DefaultSidebar.TabTriggers>
					<mod.Sidebar.Tab tab="drawy-libraries">
						<LibraryPanelTab />
					</mod.Sidebar.Tab>
					<mod.Sidebar.Tab tab="drawy-chat">
						<ChatPanel
							canvasId={id}
							username={lifecycle.username || "Anonymous"}
						/>
					</mod.Sidebar.Tab>
				</mod.DefaultSidebar>
			</>
		);
	}, [
		lifecycle.excalidrawModule,
		handlers.handleExportToJSON,
		handlers.handleImportFromJSON,
		handlers.handleExportToPNG,
		handlers.handleExportToSVG,
		id,
		lifecycle.username,
	]);

	// --- Loading / error states (slow-network aware) ---
	if (lifecycle.loading) {
		return (
			<AppShell contentPadding={0} sideNav={<Sidebar />}>
				<Center height="100%">
					<VStack gap={2} hAlign="center">
						<Spinner size="xl" />
						<Text type="supporting">Loading canvas…</Text>
						<Text type="supporting">Slow network — hang tight</Text>
					</VStack>
				</Center>
			</AppShell>
		);
	}

	if (lifecycle.loadError) {
		return (
			<AppShell contentPadding={0} sideNav={<Sidebar />}>
				<Center height="100%">
					<VStack gap={3} hAlign="center" maxWidth={400}>
						<Text weight="medium">Failed to load canvas</Text>
						<Text type="supporting" justify="center">
							{lifecycle.loadError}
						</Text>
						<HStack gap={2}>
							<Button
								label="Retry"
								onClick={() => void lifecycle.fetchCanvas(id, true)}
							/>
							<Button
								label="Back to workspace"
								variant="ghost"
								icon={<Icon icon={ArrowLeft} size="sm" />}
								onClick={() => navigate({ to: "/drawings" })}
							/>
						</HStack>
					</VStack>
				</Center>
			</AppShell>
		);
	}

	if (lifecycle.moduleError) {
		return (
			<AppShell contentPadding={0} sideNav={<Sidebar />}>
				<Center height="100%">
					<VStack gap={3} hAlign="center" maxWidth={400}>
						<Text weight="medium">Failed to load editor</Text>
						<Text type="supporting" justify="center">
							{lifecycle.moduleError}
						</Text>
						<Button
							label="Retry"
							onClick={() => globalThis.location.reload()}
						/>
					</VStack>
				</Center>
			</AppShell>
		);
	}

	return (
		<AppShell contentPadding={0} sideNav={<Sidebar />}>
			<Layout
				height="fill"
				header={
					<LayoutHeader hasDivider padding={2}>
						<HStack justify="between" align="center" wrap="wrap" gap={2}>
							<HStack gap={2} align="center">
								<IconButton
									label="Back to workspace"
									variant="ghost"
									icon={<Icon icon={ArrowLeft} size="sm" />}
									onClick={() => navigate({ to: "/drawings" })}
									tooltip="Back to workspace"
								/>
								<Divider orientation="vertical" />
								{isEditingTitle ? (
									<TextInput
										label="Canvas title"
										isLabelHidden
										value={titleInput}
										onChange={setTitleInput}
										onKeyDown={handleTitleKeyDown}
										hasAutoFocus
										size="sm"
										width={280}
									/>
								) : (
									<Button
										label={lifecycle.canvasData?.title || "Untitled"}
										variant="ghost"
										size="sm"
										icon={<Icon icon={Pencil} size="sm" />}
										onClick={() => setIsEditingTitle(true)}
										tooltip="Click to rename"
									/>
								)}
							</HStack>

							<HStack gap={2} align="center" wrap="wrap">
								{lifecycle.collaborators >= 1 && (
									<Text type="supporting">
										{lifecycle.collaborators} active{" "}
										{lifecycle.collaborators === 1 ? "user" : "users"}
									</Text>
								)}
								<Text type="supporting" aria-live="polite">
									{lifecycle.saveStatus === "saving"
										? "Saving..."
										: lifecycle.saveStatus === "saved"
											? "Saved"
											: "Unsaved"}
								</Text>
								<IconButton
									label="Save"
									variant="ghost"
									icon={<Icon icon={Save} size="sm" />}
									tooltip="Save"
									isLoading={lifecycle.saveStatus === "saving"}
									isDisabled={lifecycle.saveStatus === "saved"}
									onClick={handlers.handleManualSave}
								/>
								<Button
									label="History"
									variant="ghost"
									size="sm"
									icon={<Icon icon={History} size="sm" />}
									onClick={() => openVersionHistory(id)}
									tooltip="Version history"
								/>
								<Button
									label="Share"
									variant="secondary"
									size="sm"
									icon={<Icon icon={Share2} size="sm" />}
									onClick={() =>
										lifecycle.canvasData &&
										openShareCanvas({
											canvasId: id,
											owner: lifecycle.canvasData.owner,
											isOwner: lifecycle.canvasData.isOwner,
											sharedWith: lifecycle.canvasData.sharedWith,
											isPublic: lifecycle.canvasData.isPublic,
										})
									}
								/>
							</HStack>
						</HStack>
					</LayoutHeader>
				}
				content={
					<LayoutContent isScrollable={false} padding={0}>
						<div className="relative h-full w-full overflow-hidden">
							<div className="absolute inset-0">
								<Suspense fallback={null}>
									<RealtimeCursors
										username={lifecycle.username || "Anonymous"}
										awareness={lifecycle.awareness}
									/>
								</Suspense>
								{lifecycle.excalidrawModule ? (
									<lifecycle.excalidrawModule.Excalidraw
										excalidrawAPI={lifecycle.setExcalidrawAPI}
										theme={mode}
										isCollaborating
										onPointerUpdate={NOOP_POINTER_UPDATE}
										UIOptions={UI_OPTIONS}
										initialData={{
											elements: lifecycle.elements,
											appState: {
												...lifecycle.appState,
												viewBackgroundColor: "transparent",
											},
											files: lifecycle.filesRef.current,
											libraryItems:
												lifecycle.initialLibraryItemsRef.current ?? undefined,
										}}
										onChange={handlers.handleExcalidrawChange}
										onLibraryChange={handleLibraryChange}
									>
										{excalidrawChildren}
									</lifecycle.excalidrawModule.Excalidraw>
								) : lifecycle.moduleError ? (
									<Center height="100%">
										<VStack gap={2} hAlign="center" maxWidth={360}>
											<Text weight="medium">Editor failed to load</Text>
											<Text type="supporting" justify="center">
												{lifecycle.moduleError}
											</Text>
											<Button
												label="Retry"
												onClick={() => globalThis.location.reload()}
											/>
										</VStack>
									</Center>
								) : (
									<Center height="100%">
										<VStack gap={2} hAlign="center">
											<Spinner size="xl" />
											<Text type="supporting">Loading editor...</Text>
											<Text type="supporting">
												Slow network — this can take a moment
											</Text>
										</VStack>
									</Center>
								)}

								{lifecycle.isChangingCanvas && (
									<Center height="100%">
										<Spinner size="xl" />
									</Center>
								)}
							</div>
						</div>
					</LayoutContent>
				}
			/>
		</AppShell>
	);
}
