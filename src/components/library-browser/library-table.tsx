import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { Spinner } from "@astryxdesign/core/Spinner";
import { VStack } from "@astryxdesign/core/Stack";
import {
    pixel,
    proportional,
    Table,
    type TableColumn,
    type TablePlugin,
} from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { BookmarkCheck, BookmarkPlus, Library } from "lucide-react";
import { useMemo } from "react";
import {
    type ExcalidrawLibrary,
    getLibraryAssetUrl,
    libraryItemCount,
    type SavedLibrary,
} from "../../services/libraries";

interface LibraryTableProps {
    libraries: ExcalidrawLibrary[];
    filteredLibraries: ExcalidrawLibrary[];
    savedLibraries: SavedLibrary[];
    savingId: string | null;
    onLibrarySelect?: (library: ExcalidrawLibrary) => void;
    onToggleSave: (library: ExcalidrawLibrary) => void;
}

interface LibraryRow {
    [key: string]: unknown;
    id: string;
    library: ExcalidrawLibrary;
}

export function LibraryTable({
    libraries,
    filteredLibraries,
    savedLibraries,
    savingId,
    onLibrarySelect,
    onToggleSave,
}: LibraryTableProps) {
    const savedById = useMemo(
        () => new Map(savedLibraries.map((lib) => [lib.id, lib])),
        [savedLibraries],
    );

    const rows = useMemo<LibraryRow[]>(
        () =>
            filteredLibraries.map((library, index) => ({
                id: library.id ?? `${library.source}-${index}`,
                library,
            })),
        [filteredLibraries],
    );

    const columns = useMemo<TableColumn<LibraryRow>[]>(
        () => [
            {
                key: "preview",
                header: "Preview",
                width: pixel(80),
                renderCell: ({ library }) =>
                    library.preview ? (
                        <img
                            src={getLibraryAssetUrl(library.preview)}
                            alt={`${library.name} preview`}
                            className="h-10 w-14 rounded object-cover"
                        />
                    ) : (
                        <Card variant="muted" width={56} height={40} padding={1}>
                            <Center>
                                <Icon icon={Library} size="sm" />
                            </Center>
                        </Card>
                    ),
            },
            {
                key: "library",
                header: "Library",
                width: proportional(1, { minWidth: 200 }),
                renderCell: ({ library }) => (
                    <VStack gap={0.5} width="100%">
                        <Text weight="medium" maxLines={1}>
                            {library.name}
                        </Text>
                        {library.description && (
                            <Text type="supporting" maxLines={2}>
                                {library.description}
                            </Text>
                        )}
                    </VStack>
                ),
            },
            {
                key: "author",
                header: "Author",
                width: pixel(124),
                renderCell: ({ library }) => (
                    <Text type="supporting" maxLines={1}>
                        {library.authors[0]?.name || "Unknown"}
                    </Text>
                ),
            },
            {
                key: "status",
                header: "Status",
                width: pixel(116),
                align: "end",
                renderCell: ({ library }) => {
                    const saved = savedById.get(library.id);
                    const saving = savingId === library.id;
                    return (
                        <div
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => e.stopPropagation()}
                        >
                            <Button
                                label={saved ? `${libraryItemCount(saved)} items` : "Save"}
                                variant="ghost"
                                size="sm"
                                icon={
                                    saving ? (
                                        <Spinner size="sm" />
                                    ) : saved ? (
                                        <Icon icon={BookmarkCheck} size="sm" />
                                    ) : (
                                        <Icon icon={BookmarkPlus} size="sm" />
                                    )
                                }
                                isLoading={saving}
                                onClick={() => onToggleSave(library)}
                                tooltip={saved ? `Remove ${library.name}` : `Save ${library.name}`}
                            />
                        </div>
                    );
                },
            },
        ],
        [onToggleSave, savedById, savingId],
    );

    const plugins = useMemo<Record<string, TablePlugin<LibraryRow>> | undefined>(
        () =>
            onLibrarySelect
                ? {
                      rowActivation: {
                          rowModel: "flat",
                          transformBodyRow: (props, item) => ({
                              ...props,
                              htmlProps: {
                                  ...props.htmlProps,
                                  tabIndex: 0,
                                  className: [
                                      props.htmlProps.className,
                                      "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
                                  ]
                                      .filter(Boolean)
                                      .join(" "),
                                  onClick: (event) => {
                                      props.htmlProps.onClick?.(event);
                                      onLibrarySelect(item.library);
                                  },
                                  onKeyDown: (event) => {
                                      props.htmlProps.onKeyDown?.(event);
                                      if (event.key === "Enter" || event.key === " ") {
                                          event.preventDefault();
                                          onLibrarySelect(item.library);
                                      }
                                  },
                              },
                          }),
                      },
                  }
                : undefined,
        [onLibrarySelect],
    );

    return (
        <VStack gap={3}>
            <Table
                data={rows}
                columns={columns}
                idKey="id"
                density="compact"
                hasHover
                dividers="rows"
                textOverflow="truncate"
                plugins={plugins}
                emptyState={
                    <EmptyState
                        title="No libraries found"
                        description="Try a different search term."
                        isCompact
                    />
                }
            />

            <Text type="supporting">
                {filteredLibraries.length} of {libraries.length} libraries · {savedLibraries.length}{" "}
                saved
            </Text>
        </VStack>
    );
}