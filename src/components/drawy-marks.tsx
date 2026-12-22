import type { SVGProps } from "react";

type MarkProps = SVGProps<SVGSVGElement>;

/** Fountain-pen nib mark representing Drawy's hand-drawn canvas identity. */
export function DrawyNibMark({ className, ...props }: MarkProps) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.9"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className={className}
			{...props}
		>
			<path d="M12 3l6.5 8.2-3.1 7.8H8.6L5.5 11.2 12 3z" />
			<path d="M12 3v7.5" />
			<circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
			<path d="M8.5 21h7" />
		</svg>
	);
}

/** Hand-drawn curved underline accent for display phrases. */
export function SketchUnderline({ className, ...props }: MarkProps) {
	return (
		<svg
			viewBox="0 0 220 18"
			fill="none"
			aria-hidden="true"
			preserveAspectRatio="none"
			className={className}
			{...props}
		>
			<path
				d="M3 13.5C58 5.2 146 3.8 217 11.2"
				stroke="currentColor"
				strokeWidth="3.2"
				strokeLinecap="round"
				className="drawy-sketch-underline"
			/>
		</svg>
	);
}

/** Rough freehand pen stroke icon for the interactive canvas toolbar. */
export function SketchPenGlyph({ className, ...props }: MarkProps) {
	return (
		<svg
			viewBox="0 0 20 20"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.75"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className={className}
			{...props}
		>
			<path d="M3.5 15.5c2.2-1.8 3.6-5.2 6.5-8.1 1.6-1.6 3.8-3.2 5.4-3.9.4.8-.6 3.3-2.6 5.4-2.7 2.8-6.4 4.8-9.3 6.6z" />
			<path d="M11.6 5.8l2.6 2.6" />
		</svg>
	);
}

/** Hand-drawn wobbly rectangle icon for the interactive canvas toolbar. */
export function SketchRectGlyph({ className, ...props }: MarkProps) {
	return (
		<svg
			viewBox="0 0 20 20"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.75"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className={className}
			{...props}
		>
			<path d="M3.8 5.2c4.1-.4 8.3-.5 12.4-.1.3 3.2.2 6.5-.2 9.8-4.1.3-8.2.4-12.3 0-.3-3.2-.2-6.5.1-9.7z" />
		</svg>
	);
}

/** Hand-drawn curved arrow icon for the interactive canvas toolbar. */
export function SketchArrowGlyph({ className, ...props }: MarkProps) {
	return (
		<svg
			viewBox="0 0 20 20"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.75"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className={className}
			{...props}
		>
			<path d="M3.5 14.5c3.2-4.6 7.5-7.4 12.5-8.6" />
			<path d="M11.7 3.8l4.6 2-2.2 4.3" />
		</svg>
	);
}

/** Hand-drawn eraser / reset mark for the interactive canvas toolbar. */
export function SketchUndoGlyph({ className, ...props }: MarkProps) {
	return (
		<svg
			viewBox="0 0 20 20"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.75"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className={className}
			{...props}
		>
			<path d="M6.2 7.2H12a4.3 4.3 0 0 1 0 8.6H7.4" />
			<path d="M8.5 4.3L5.3 7.2l3.2 2.9" />
		</svg>
	);
}
