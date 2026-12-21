import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Divider } from "@astryxdesign/core/Divider";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Token } from "@astryxdesign/core/Token";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Share2, UserPlus, UserX } from "lucide-react";
import { useEffect } from "react";
import { useUIStore } from "#/stores/ui";
import {
	availableUsersQueryOptions,
	canvasKeys,
	setCanvasPublic,
	shareCanvas,
	unshareCanvas,
} from "../services/canvases";

export function ShareCanvasModal() {
	const isOpen = useUIStore((s) => s.shareModal.isOpen);
	const canvasId = useUIStore((s) => s.shareModal.canvasId);
	const owner = useUIStore((s) => s.shareModal.owner);
	const isOwner = useUIStore((s) => s.shareModal.isOwner);
	const sharedWith = useUIStore((s) => s.shareModal.sharedWith);
	const isPublic = useUIStore((s) => s.shareModal.isPublic);
	const targetUser = useUIStore((s) => s.shareModal.targetUser);
	const errorMsg = useUIStore((s) => s.shareModal.errorMsg);
	const copied = useUIStore((s) => s.shareModal.copied);
	const publicCopied = useUIStore((s) => s.shareModal.publicCopied);
	const closeShareCanvas = useUIStore((s) => s.closeShareCanvas);
	const setShareTargetUser = useUIStore((s) => s.setShareTargetUser);
	const setShareIsPublic = useUIStore((s) => s.setShareIsPublic);
	const setShareErrorMsg = useUIStore((s) => s.setShareErrorMsg);
	const setShareCopied = useUIStore((s) => s.setShareCopied);
	const setSharePublicCopied = useUIStore((s) => s.setSharePublicCopied);
	const queryClient = useQueryClient();

	const { data: availableUsers = [] } = useQuery({
		...availableUsersQueryOptions(),
		enabled: isOpen,
	});

	const invalidateCanvas = () => {
		if (canvasId) {
			void queryClient.invalidateQueries({
				queryKey: canvasKeys.detail(canvasId),
			});
		}
		void queryClient.invalidateQueries({ queryKey: canvasKeys.list() });
	};

	const shareMutation = useMutation({
		mutationFn: (username: string) => shareCanvas(canvasId ?? "", username),
		onSuccess: () => {
			setShareTargetUser("");
			invalidateCanvas();
		},
		onError: (error: unknown) => {
			setShareErrorMsg(
				error instanceof Error ? error.message : "Failed to share canvas.",
			);
		},
	});

	const unshareMutation = useMutation({
		mutationFn: (username: string) => unshareCanvas(canvasId ?? "", username),
		onSuccess: () => {
			invalidateCanvas();
		},
		onError: (error: unknown) => {
			setShareErrorMsg(
				`Failed to remove share: ${error instanceof Error ? error.message : String(error)}`,
			);
		},
	});

	const publicMutation = useMutation({
		mutationFn: (next: boolean) => setCanvasPublic(canvasId ?? "", next),
		onSuccess: (_data, next) => {
			setShareIsPublic(next);
			invalidateCanvas();
		},
		onError: (error: unknown) => {
			setShareErrorMsg(
				error instanceof Error
					? error.message
					: "Failed to update link sharing.",
			);
		},
	});

	const isSharing = shareMutation.isPending;
	const isTogglingPublic = publicMutation.isPending;
	const unsharingUser = unshareMutation.isPending
		? unshareMutation.variables
		: null;

	useEffect(() => {
		if (isOpen) {
			void queryClient.invalidateQueries({
				queryKey: canvasKeys.availableUsers(),
			});
			setShareErrorMsg(null);
			setShareTargetUser("");
			setShareCopied(false);
		}
	}, [
		isOpen,
		queryClient,
		setShareErrorMsg,
		setShareTargetUser,
		setShareCopied,
	]);

	if (!canvasId) return null;

	const onOpenChange = (open: boolean) => {
		if (!open) closeShareCanvas();
	};

	function handleAddShare(usernameToShare: string) {
		if (!canvasId) return;
		const username = usernameToShare.trim();
		if (!username) return;
		setShareErrorMsg(null);
		shareMutation.mutate(username);
	}

	function handleRemoveShare(usernameToRemove: string) {
		if (!canvasId) return;
		setShareErrorMsg(null);
		unshareMutation.mutate(usernameToRemove);
	}

	function handleCopyLink() {
		const url = `${window.location.origin}/canvas/${canvasId}`;
		void navigator.clipboard.writeText(url);
		setShareCopied(true);
		setTimeout(() => setShareCopied(false), 2000);
	}

	function handleCopyPublicLink() {
		const url = `${window.location.origin}/view/${canvasId}`;
		void navigator.clipboard.writeText(url);
		setSharePublicCopied(true);
		setTimeout(() => setSharePublicCopied(false), 2000);
	}

	function handleTogglePublic(next: boolean) {
		if (!canvasId || !isOwner) return;
		setShareErrorMsg(null);
		publicMutation.mutate(next);
	}

	const unsharedAvailableUsers = availableUsers.filter(
		(u) => u !== owner && !sharedWith.includes(u),
	);

	return (
		<Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={520}>
			<Layout
				header={
					<DialogHeader
						title="Share canvas"
						startContent={<Icon icon={Share2} size="sm" />}
						onOpenChange={onOpenChange}
					/>
				}
				content={
					<LayoutContent padding={4}>
						<VStack gap={4}>
							{/* Link section */}
							<VStack gap={2}>
								<Text weight="medium">Canvas Link</Text>
								<HStack gap={2} align="center">
									<TextInput
										label="Canvas link"
										isLabelHidden
										value={`${window.location.origin}/canvas/${canvasId}`}
										isReadOnly
										width="100%"
										size="sm"
									/>
									<Button
										label={copied ? "Copied" : "Copy link"}
										variant="secondary"
										size="sm"
										icon={<Icon icon={copied ? Check : Copy} size="sm" />}
										onClick={handleCopyLink}
									/>
								</HStack>
							</VStack>

							<Divider />

							{/* Public link section — read-only, no account needed */}
							<VStack gap={2}>
								<Switch
									label="Anyone with the link can view"
									description="read-only share."
									value={isPublic}
									onChange={(checked) => void handleTogglePublic(checked)}
									isLoading={isTogglingPublic}
									isDisabled={!isOwner}
									disabledMessage={
										!isOwner
											? "Only the owner can manage link sharing."
											: undefined
									}
								/>
								{isPublic && (
									<HStack gap={2} align="center">
										<TextInput
											label="Public view link"
											isLabelHidden
											value={`${window.location.origin}/view/${canvasId}`}
											isReadOnly
											width="100%"
											size="sm"
										/>
										<Button
											label={publicCopied ? "Copied" : "Copy link"}
											variant="secondary"
											size="sm"
											icon={
												<Icon icon={publicCopied ? Check : Copy} size="sm" />
											}
											onClick={handleCopyPublicLink}
										/>
									</HStack>
								)}
							</VStack>

							<Divider />

							{/* Add User Section */}
							{isOwner && (
								<VStack gap={2}>
									<Text weight="medium">Share with people</Text>
									<HStack gap={2} align="center">
										<TextInput
											label="Target username"
											isLabelHidden
											placeholder="Enter username..."
											value={targetUser}
											onChange={(val) => setShareTargetUser(val)}
											onKeyDown={(e) => {
												if (e.key === "Enter" && targetUser.trim()) {
													void handleAddShare(targetUser);
												}
											}}
											size="sm"
											width="100%"
										/>
										<Button
											label="Share"
											size="sm"
											icon={<Icon icon={UserPlus} size="sm" />}
											isLoading={isSharing}
											isDisabled={!targetUser.trim()}
											onClick={() => handleAddShare(targetUser)}
										/>
									</HStack>

									{unsharedAvailableUsers.length > 0 && (
										<VStack gap={1}>
											<Text type="supporting">Registered users:</Text>
											<HStack gap={1} wrap="wrap">
												{unsharedAvailableUsers.map((user) => (
													<Button
														key={user}
														label={`+ ${user}`}
														variant="ghost"
														size="sm"
														onClick={() => {
															setShareTargetUser(user);
															void handleAddShare(user);
														}}
													/>
												))}
											</HStack>
										</VStack>
									)}

									{errorMsg && (
										<Text type="supporting" role="alert">
											{errorMsg}
										</Text>
									)}
								</VStack>
							)}

							{isOwner && <Divider />}

							{/* People with access list */}
							<VStack gap={2}>
								<Text weight="medium">People with access</Text>
								<VStack gap={2}>
									{/* Owner item */}
									<HStack justify="between" align="center">
										<VStack gap={0}>
											<Text weight="medium">{owner}</Text>
											<Text type="supporting">Canvas Owner</Text>
										</VStack>
										<Token label="Owner" />
									</HStack>

									{/* Shared users */}
									{sharedWith.map((user) => (
										<HStack key={user} justify="between" align="center">
											<VStack gap={0}>
												<Text weight="medium">{user}</Text>
												<Text type="supporting">Can view and edit</Text>
											</VStack>
											{isOwner &&
												(unsharingUser === user ? (
													<Spinner size="sm" />
												) : (
													<IconButton
														label={`Remove ${user}`}
														variant="ghost"
														size="sm"
														icon={<Icon icon={UserX} size="sm" />}
														onClick={() => handleRemoveShare(user)}
														tooltip="Remove access"
													/>
												))}
										</HStack>
									))}

									{sharedWith.length === 0 && (
										<Text type="supporting">Not shared with anyone yet.</Text>
									)}
								</VStack>
							</VStack>
						</VStack>
					</LayoutContent>
				}
			/>
		</Dialog>
	);
}
