import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Spinner } from "@astryxdesign/core/Spinner";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Globe, PenTool, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { NOINDEX_META } from "#/lib/site";
import { Sidebar } from "../../components/sidebar";
import {
	type Canvas,
	canvasesQueryOptions,
	canvasKeys,
	createCanvas,
	deleteCanvas,
	subscribeCanvasListUpdates,
} from "../../services/canvases";

export const Route = createFileRoute("/_authenticated/drawings")({
	head: () => ({
		meta: [{ title: "Your drawings — Drawy" }, NOINDEX_META],
	}),
	component: Home,
});

function formatUpdatedAt(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "";
	const now = new Date();
	const sameDay =
		date.getFullYear() === now.getFullYear() &&
		date.getMonth() === now.getMonth() &&
		date.getDate() === now.getDate();
	if (sameDay) {
		return `Today at ${date.toLocaleTimeString(undefined, {
			hour: "2-digit",
			minute: "2-digit",
		})}`;
	}
	return date.toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
	});
}

function Home() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [pendingDelete, setPendingDelete] = useState<Canvas | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);

	const {
		data: canvases = [],
		isPending,
		isFetching: isLoading,
		error: canvasesError,
		refetch: loadCanvases,
	} = useQuery(canvasesQueryOptions());

	const loadError = canvasesError
		? canvasesError instanceof Error
			? canvasesError.message
			: "Failed to load canvases — slow network, please retry"
		: null;

	const invalidateCanvases = useCallback(() => {
		void queryClient.invalidateQueries({ queryKey: canvasKeys.list() });
	}, [queryClient]);

	const createMutation = useMutation({
		mutationFn: (title: string) => createCanvas(title),
		onSuccess: (canvas) => {
			invalidateCanvases();
			void navigate({ to: "/canvas/$id", params: { id: canvas.id } });
		},
		onError: (error) => {
			console.error("Failed to create canvas:", error);
			setActionError("Couldn't create a new canvas. Please try again.");
		},
	});

	const deleteMutation = useMutation({
		mutationFn: (canvasId: string) => deleteCanvas(canvasId),
		onSuccess: () => {
			invalidateCanvases();
			setPendingDelete(null);
		},
		onError: (error) => {
			console.error("Failed to delete canvas:", error);
			setActionError("Couldn't delete that drawing. Please try again.");
		},
	});

	const isCreating = createMutation.isPending;
	const deletingId = deleteMutation.isPending ? deleteMutation.variables : null;

	useEffect(() => {
		return subscribeCanvasListUpdates(invalidateCanvases);
	}, [invalidateCanvases]);

	function handleCreate() {
		const now = new Date();
		const title = now.toLocaleDateString(undefined, {
			month: "short",
			day: "numeric",
			hour: "2-digit",
			minute: "2-digit",
		});
		createMutation.mutate(title);
	}

	function handleDelete(canvasId: string) {
		setActionError(null);
		deleteMutation.mutate(canvasId);
	}

	return (
		<AppShell contentPadding={4} sideNav={<Sidebar />}>
			<VStack gap={5} maxWidth={960}>
				<HStack justify="between" align="center" wrap="wrap" gap={2}>
					<VStack gap={1}>
						<Heading level={1}>Drawings</Heading>
						<Text type="supporting">
							{canvases.length === 0
								? "Create your first drawing to get started."
								: `${canvases.length} ${canvases.length === 1 ? "drawing" : "drawings"} · your canvases and drawings shared with you`}
						</Text>
					</VStack>
					<Button
						label="New canvas"
						icon={<Icon icon={Plus} size="sm" />}
						onClick={handleCreate}
						isLoading={isCreating}
					/>
				</HStack>

				{actionError && (
					<Card variant="muted" padding={3} role="alert">
						<HStack justify="between" align="center" gap={2}>
							<Text type="supporting">{actionError}</Text>
							<Button
								label="Dismiss"
								variant="ghost"
								size="sm"
								onClick={() => setActionError(null)}
							/>
						</HStack>
					</Card>
				)}

				{isPending && canvases.length === 0 ? (
					<Card variant="muted" padding={6}>
						<Center>
							<VStack gap={2} hAlign="center">
								<Spinner size="xl" />
								<Text type="supporting">Loading drawings…</Text>
								<Text type="supporting">Slow network — hang tight</Text>
							</VStack>
						</Center>
					</Card>
				) : loadError ? (
					<Card variant="muted" padding={6}>
						<Center>
							<VStack gap={3} hAlign="center" maxWidth={400}>
								<Text weight="medium">Failed to load drawings</Text>
								<Text type="supporting" justify="center">
									{loadError}
								</Text>
								<Button label="Retry" onClick={() => void loadCanvases()} />
								{canvases.length > 0 && (
									<Text type="supporting">Showing cached drawings below</Text>
								)}
							</VStack>
						</Center>
					</Card>
				) : canvases.length > 0 ? (
					<>
						{isLoading && (
							<HStack gap={2} align="center">
								<Spinner size="sm" />
								<Text type="supporting">Refreshing…</Text>
							</HStack>
						)}
						<Grid columns={{ minWidth: 220, max: 3 }} gap={3}>
							{canvases.map((canvas) => (
								<Card
									key={canvas.id}
									padding={3}
									role="button"
									tabIndex={0}
									aria-label={`Open drawing ${canvas.title}`}
									className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
									onClick={() =>
										navigate({
											to: "/canvas/$id",
											params: { id: canvas.id },
										})
									}
									onKeyDown={(event) => {
										if (event.key === "Enter" || event.key === " ") {
											event.preventDefault();
											void navigate({
												to: "/canvas/$id",
												params: { id: canvas.id },
											});
										}
									}}
								>
									<VStack gap={2}>
										<HStack justify="between" align="center" gap={2}>
											<VStack gap={0} width="100%">
												<HStack align="center" gap={1}>
													<Text weight="medium" maxLines={1}>
														{canvas.title}
													</Text>
													{!canvas.isOwner && (
														<Token label={`Shared by ${canvas.owner}`} />
													)}
													{canvas.isPublic && (
														<Token
															label="Public"
															size="sm"
															icon={<Icon icon={Globe} size="sm" />}
															description="Anyone with the link can view"
														/>
													)}
												</HStack>
												<Text type="supporting">
													{formatUpdatedAt(canvas.updatedAt)}
												</Text>
											</VStack>
											{canvas.isOwner &&
												(deletingId === canvas.id ? (
													<Spinner size="sm" />
												) : (
													<IconButton
														label="Delete drawing"
														variant="ghost"
														size="sm"
														icon={<Icon icon={Trash2} size="sm" />}
														onClick={(event) => {
															event.preventDefault();
															event.stopPropagation();
															setPendingDelete(canvas);
														}}
														tooltip="Delete drawing"
													/>
												))}
										</HStack>
									</VStack>
								</Card>
							))}
						</Grid>
					</>
				) : (
					<Card variant="muted" padding={6}>
						<Center>
							<VStack gap={3} hAlign="center">
								<Icon icon={PenTool} size="lg" />
								<VStack gap={1} hAlign="center">
									<Text weight="medium">No drawings yet</Text>
									<Text type="supporting">
										Start sketching — changes save automatically.
									</Text>
								</VStack>
								<Button
									label="Create your first drawing"
									icon={<Icon icon={Plus} size="sm" />}
									onClick={handleCreate}
									isLoading={isCreating}
								/>
							</VStack>
						</Center>
					</Card>
				)}
			</VStack>
			<AlertDialog
				isOpen={pendingDelete !== null}
				onOpenChange={(open) => {
					if (!open) setPendingDelete(null);
				}}
				title={`Delete "${pendingDelete?.title ?? ""}"?`}
				description="This removes the drawing for you and everyone it was shared with. It cannot be undone."
				actionLabel="Delete"
				actionVariant="destructive"
				isActionLoading={deletingId !== null}
				onAction={() => {
					if (pendingDelete) handleDelete(pendingDelete.id);
				}}
			/>
		</AppShell>
	);
}
