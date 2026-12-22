import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import {
	SideNav,
	SideNavCollapseButton,
	SideNavHeading,
	SideNavItem,
	SideNavSection,
	useSideNavCollapse,
} from "@astryxdesign/core/SideNav";
import { Spinner } from "@astryxdesign/core/Spinner";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { FileText, Library, PenTool, Plus, Trash2 } from "lucide-react";
import { type MouseEvent, useCallback, useEffect } from "react";
import { useShallow } from "zustand/react/shallow";
import { useSidebarStore } from "#/stores/sidebar";
import {
	canvasesQueryOptions,
	canvasKeys,
	createCanvas,
	deleteCanvas,
	subscribeCanvasListUpdates,
} from "../../services/canvases";
import { requestLibraryBrowse } from "../../services/libraries";
import { ThemeToggle } from "../theme-toggle";
import { groupCanvasesByDate } from "./canvas-grouping";
import { SidebarFooter } from "./sidebar-footer";

function SidebarNewCanvasButton({
	onClick,
	isLoading,
}: {
	onClick: () => void;
	isLoading: boolean;
}) {
	const { isCollapsed } = useSideNavCollapse();
	if (isCollapsed) {
		return (
			<IconButton
				label="New canvas"
				tooltip="New canvas"
				icon={<Icon icon={Plus} size="sm" />}
				onClick={onClick}
				isLoading={isLoading}
				variant="primary"
			/>
		);
	}
	return (
		<Button
			label="New canvas"
			icon={<Icon icon={Plus} size="sm" />}
			onClick={onClick}
			isLoading={isLoading}
			width="100%"
		/>
	);
}

export function Sidebar() {
	const { isCollapsed, setIsCollapsed } = useSidebarStore(
		useShallow((s) => ({
			isCollapsed: s.isCollapsed,
			setIsCollapsed: s.setIsCollapsed,
		})),
	);
	const { id: currentCanvasId } = useParams({ strict: false });
	const navigate = useNavigate();
	const queryClient = useQueryClient();

	const {
		data: canvases = [],
		isPending,
		isFetching,
		error: canvasesError,
		refetch: loadCanvases,
	} = useQuery(canvasesQueryOptions());

	const invalidateCanvases = useCallback(() => {
		void queryClient.invalidateQueries({ queryKey: canvasKeys.list() });
	}, [queryClient]);

	const createMutation = useMutation({
		mutationFn: (title: string) => createCanvas(title),
		onSuccess: (newCanvas) => {
			invalidateCanvases();
			void navigate({ to: "/canvas/$id", params: { id: newCanvas.id } });
		},
		onError: (error) => console.error("Failed to create canvas:", error),
	});
	const deleteMutation = useMutation({
		mutationFn: (canvasId: string) => deleteCanvas(canvasId),
		onSuccess: (_data, canvasId) => {
			invalidateCanvases();
			if (canvasId === currentCanvasId) {
				void navigate({ to: "/drawings" });
			}
		},
		onError: (error) => console.error("Failed to delete canvas:", error),
	});
	const isCreating = createMutation.isPending;
	const deletingId = deleteMutation.isPending ? deleteMutation.variables : null;
	const canvasesErrorMessage = canvasesError
		? canvasesError instanceof Error
			? canvasesError.message
			: "Failed to load canvases"
		: null;

	useEffect(() => {
		return subscribeCanvasListUpdates(invalidateCanvases);
	}, [invalidateCanvases]);

	function handleCreateCanvas() {
		const now = new Date();
		const title = now.toLocaleDateString(undefined, {
			month: "short",
			day: "numeric",
			hour: "2-digit",
			minute: "2-digit",
		});
		createMutation.mutate(title);
	}

	function handleDeleteCanvas(canvasId: string, event: MouseEvent) {
		event.preventDefault();
		event.stopPropagation();
		deleteMutation.mutate(canvasId);
	}

	const grouped = groupCanvasesByDate(canvases);

	return (
		<SideNav
			collapsible={{
				isCollapsed,
				onCollapsedChange: setIsCollapsed,
				hasButton: false,
			}}
			resizable={{
				defaultWidth: 240,
				minWidth: 200,
				maxWidth: 320,
				autoSaveId: "drawy-sidebar-width",
			}}
			header={
				<SideNavHeading
					heading="Drawy"
					icon={<Icon icon={PenTool} size="sm" />}
					headingHref="/"
					as={Link}
				/>
			}
			topContent={
				<SidebarNewCanvasButton
					onClick={handleCreateCanvas}
					isLoading={isCreating}
				/>
			}
			footerIcons={
				<>
					<IconButton
						label="Libraries"
						tooltip="Libraries"
						variant="ghost"
						icon={<Icon icon={Library} size="sm" />}
						onClick={() => requestLibraryBrowse(null)}
					/>
					<ThemeToggle />
					<SideNavCollapseButton />
				</>
			}
			footer={<SidebarFooter />}
		>
			{isPending && canvases.length === 0 ? (
				<SideNavSection title="Loading" isHeaderHidden>
					<VStack gap={2} hAlign="center" padding={3}>
						<Spinner size="sm" />
						<Text type="supporting">Loading drawings…</Text>
						<Text type="supporting">Slow network — hang tight</Text>
					</VStack>
				</SideNavSection>
			) : canvasesErrorMessage ? (
				<SideNavSection title="Error" isHeaderHidden>
					<VStack gap={2} hAlign="center" padding={3}>
						<Text type="supporting" maxLines={3}>
							{canvasesErrorMessage}
						</Text>
						<Button
							label="Retry"
							variant="ghost"
							size="sm"
							onClick={() => void loadCanvases()}
						/>
						{canvases.length > 0 && (
							<Text type="supporting">Showing cached drawings</Text>
						)}
					</VStack>
				</SideNavSection>
			) : (
				<>
					{grouped.Today.length > 0 && (
						<SideNavSection title="Today">
							{grouped.Today.map((canvas) => (
								<SideNavItem
									key={canvas.id}
									label={canvas.title}
									icon={FileText}
									href={`/canvas/${canvas.id}`}
									as={Link}
									isSelected={canvas.id === currentCanvasId}
									endContent={
										canvas.isOwner ? (
											deletingId === canvas.id ? (
												<Spinner size="sm" />
											) : (
												<IconButton
													label="Delete canvas"
													variant="ghost"
													size="sm"
													icon={<Icon icon={Trash2} size="sm" />}
													onClick={(e) => handleDeleteCanvas(canvas.id, e)}
												/>
											)
										) : null
									}
								/>
							))}
						</SideNavSection>
					)}

					{grouped.Older.length > 0 && (
						<SideNavSection title="Older">
							{grouped.Older.map((canvas) => (
								<SideNavItem
									key={canvas.id}
									label={canvas.title}
									icon={FileText}
									href={`/canvas/${canvas.id}`}
									as={Link}
									isSelected={canvas.id === currentCanvasId}
									endContent={
										canvas.isOwner ? (
											deletingId === canvas.id ? (
												<Spinner size="sm" />
											) : (
												<IconButton
													label="Delete canvas"
													variant="ghost"
													size="sm"
													icon={<Icon icon={Trash2} size="sm" />}
													onClick={(e) => handleDeleteCanvas(canvas.id, e)}
												/>
											)
										) : null
									}
								/>
							))}
						</SideNavSection>
					)}

					{canvases.length === 0 && (
						<SideNavSection title="Drawings" isHeaderHidden>
							<VStack gap={2} hAlign="center" padding={3}>
								<Text type="supporting">No drawings yet</Text>
								<Button
									label="Create one"
									variant="ghost"
									size="sm"
									onClick={handleCreateCanvas}
								/>
							</VStack>
						</SideNavSection>
					)}
					{isFetching && canvases.length > 0 && (
						<VStack gap={1} hAlign="center" padding={2}>
							<Spinner size="sm" />
							<Text type="supporting">Refreshing…</Text>
						</VStack>
					)}
				</>
			)}
		</SideNav>
	);
}
