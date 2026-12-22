import { MousePointer2 } from "lucide-react";
import type { CSSProperties } from "react";

/**
 * Picks black or white label text for a background color using its WCAG
 * relative luminance, so light cursor colors stay readable.
 */
function readableTextColor(background: string): string {
	const match = /^#?([\da-f]{6})$/i.exec(background.trim());
	if (!match) return "#ffffff";
	const value = Number.parseInt(match[1], 16);
	const channel = (shift: number) => {
		const c = ((value >> shift) & 0xff) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};
	const luminance =
		0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
	return luminance > 0.179 ? "#000000" : "#ffffff";
}

export const Cursor = ({
	className,
	style,
	color,
	name,
}: {
	className?: string;
	style?: CSSProperties;
	color: string;
	name: string;
}) => {
	return (
		<div
			className={`pointer-events-none${className ? ` ${className}` : ""}`}
			style={style}
		>
			<MousePointer2 color={color} fill={color} size={30} />

			<div
				className="mt-1 px-2 py-1 rounded-sm text-xs font-bold text-center"
				style={{
					backgroundColor: color,
					color: readableTextColor(color),
				}}
			>
				{name}
			</div>
		</div>
	);
};
