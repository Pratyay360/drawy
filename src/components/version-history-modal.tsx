import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Divider } from "@astryxdesign/core/Divider";
import { Icon } from "@astryxdesign/core/Icon";
import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { useUIStore } from "#/stores/ui";
import {
	canvasKeys,
	canvasVersionsQueryOptions,
	restoreCanvasVersion,
} from "../services/canvases";

function formatVersionDate(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "";
	return date.toLocaleString(undefined, {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

export function VersionHistoryModal() {
	const isOpen = useUIStore((s) => s.versionModal.isOpen);
	const canvasId = useUIStore((s) => s.versionModal.canvasId);
	const closeVersionHistory = useUIStore((s) => s.closeVersionHistory);
	const queryClient = useQueryClient();

	const [errorMsg, setErrorMsg] = useState<string | null>(null);

	const {
		data: versions = [],
		isPending: isLoading,
		error: versionsError,
	} = useQuery({
		...canvasVersionsQueryOptions(canvasId ?? ""),
		enabled: isOpen && !!canvasId,
	});

	const restoreMutation = useMutation({
		mutationFn: (versionId: string) =>
			restoreCanvasVersion(canvasId ?? "", versionId),
		onSuccess: () => {
			if (canvasId) {
				void queryClient.invalidateQueries({
					queryKey: canvasKeys.detail(canvasId),
				});
				void queryClient.invalidateQueries({
					queryKey: canvasKeys.versions(canvasId),
				});
			}
			void queryClient.invalidateQueries({ queryKey: canvasKeys.list() });
			closeVersionHistory();
		},
		onError: (error) => {
			console.error("Failed to restore version:", error);
			setErrorMsg(
				error instanceof Error ? error.message : "Failed to restore version.",
			);
		},
	});

	useEffect(() => {
		if (isOpen) setErrorMsg(null);
	}, [isOpen]);

	if (!canvasId) return null;

	const restoringId = restoreMutation.isPending
		? restoreMutation.variables
		: null;
	const loadError = versionsError
		? versionsError instanceof Error
			? versionsError.message
			: "Failed to load version history."
		: null;
	const shownError = errorMsg ?? loadError;

	function handleRestore(versionId: string) {
		setErrorMsg(null);
		restoreMutation.mutate(versionId);
	}

	return (
		<Dialog
			isOpen={isOpen}
			onOpenChange={(open) => {
				if (!open) closeVersionHistory();
			}}
			width={520}
		>
			<Layout
				header={
					<DialogHeader
						title="Version history"
						startContent={<Icon icon={History} size="sm" />}
						onOpenChange={(open) => {
							if (!open) closeVersionHistory();
						}}
					/>
				}
				content={
					<LayoutContent padding={4}>
						<VStack gap={3}>
							<Text type="supporting">
								Snapshots are recorded automatically every few minutes while you
								edit. Restoring replaces the current canvas.
							</Text>
							<Divider />
							{isLoading ? (
								<HStack gap={2} align="center">
									<Spinner size="sm" />
									<Text type="supporting">Loading versions…</Text>
								</HStack>
							) : versions.length > 0 ? (
								<VStack gap={2}>
									{versions.map((version) => (
										<HStack key={version.id} justify="between" align="center">
											<VStack gap={0}>
												<Text weight="medium" maxLines={1}>
													{version.title || "Untitled"}
												</Text>
												<Text type="supporting">
													{formatVersionDate(version.createdAt)}
													{version.createdBy
														? ` · by ${version.createdBy}`
														: ""}
												</Text>
											</VStack>
											<Button
												label="Restore"
												variant="ghost"
												size="sm"
												icon={<Icon icon={RotateCcw} size="sm" />}
												isLoading={restoringId === version.id}
												isDisabled={restoringId !== null}
												onClick={() => handleRestore(version.id)}
											/>
										</HStack>
									))}
								</VStack>
							) : (
								<Text type="supporting">
									{shownError ??
										"No versions yet — keep editing and snapshots will appear here."}
								</Text>
							)}
							{shownError && versions.length > 0 && (
								<Text type="supporting" role="alert">
									{shownError}
								</Text>
							)}
						</VStack>
					</LayoutContent>
				}
			/>
		</Dialog>
	);
}
