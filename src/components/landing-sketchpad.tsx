import { useId, useRef, useState } from "react";
import {
	SketchArrowGlyph,
	SketchPenGlyph,
	SketchRectGlyph,
	SketchUndoGlyph,
} from "#/components/drawy-marks";

type Tool = "pen" | "rect" | "arrow";

interface Point {
	x: number;
	y: number;
}

type UserShape =
	| { id: string; kind: "pen"; points: Point[] }
	| { id: string; kind: "rect"; start: Point; end: Point }
	| { id: string; kind: "arrow"; start: Point; end: Point };

const VIEWBOX_W = 640;
const VIEWBOX_H = 400;

function pointsToSmoothPath(points: Point[]): string {
	if (points.length === 0) return "";
	if (points.length === 1) {
		const p = points[0];
		return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} l 0.1 0.1`;
	}
	let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
	for (let i = 1; i < points.length - 1; i++) {
		const midX = (points[i].x + points[i + 1].x) / 2;
		const midY = (points[i].y + points[i + 1].y) / 2;
		d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
	}
	const last = points[points.length - 1];
	d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
	return d;
}

function buildRoughRectPaths(start: Point, end: Point): [string, string] {
	const x = Math.min(start.x, end.x);
	const y = Math.min(start.y, end.y);
	const w = Math.max(8, Math.abs(end.x - start.x));
	const h = Math.max(8, Math.abs(end.y - start.y));

	const primary = `M ${x + 2} ${y + 1.5} Q ${x + w * 0.5} ${y - 1.5} ${x + w - 1} ${y + 1} Q ${x + w + 1.5} ${y + h * 0.5} ${x + w - 1.5} ${y + h - 1} Q ${x + w * 0.5} ${y + h + 1.5} ${x + 1.5} ${y + h - 1.5} Q ${x - 1.5} ${y + h * 0.5} ${x + 2} ${y + 1.5}`;
	const echo = `M ${x + 4} ${y + 3.5} L ${x + w - 3} ${y + 2.5} L ${x + w - 2.5} ${y + h - 3} L ${x + 3} ${y + h - 2} Z`;
	return [primary, echo];
}

function buildArrowPaths(start: Point, end: Point): [string, string] {
	const dx = end.x - start.x;
	const dy = end.y - start.y;
	const angle = Math.atan2(dy, dx);
	const headLen = 14;

	const cx = (start.x + end.x) / 2 - dy * 0.12;
	const cy = (start.y + end.y) / 2 + dx * 0.12;
	const shaft = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;

	const p1x = end.x - headLen * Math.cos(angle - Math.PI / 6);
	const p1y = end.y - headLen * Math.sin(angle - Math.PI / 6);
	const p2x = end.x - headLen * Math.cos(angle + Math.PI / 6);
	const p2y = end.y - headLen * Math.sin(angle + Math.PI / 6);
	const head = `M ${p1x.toFixed(1)} ${p1y.toFixed(1)} L ${end.x.toFixed(1)} ${end.y.toFixed(1)} L ${p2x.toFixed(1)} ${p2y.toFixed(1)}`;

	return [shaft, head];
}

function renderShape(shape: UserShape) {
	if (shape.kind === "pen") {
		return (
			<path
				key={shape.id}
				d={pointsToSmoothPath(shape.points)}
				fill="none"
				stroke="var(--color-text-primary)"
				strokeWidth="2.8"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		);
	}
	if (shape.kind === "rect") {
		const [primary, echo] = buildRoughRectPaths(shape.start, shape.end);
		return (
			<g key={shape.id}>
				<path
					d={echo}
					fill="color-mix(in oklab, var(--color-accent) 10%, transparent)"
					stroke="none"
				/>
				<path
					d={primary}
					fill="none"
					stroke="var(--color-text-accent)"
					strokeWidth="2.4"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</g>
		);
	}
	const [shaft, head] = buildArrowPaths(shape.start, shape.end);
	return (
		<g key={shape.id}>
			<path
				d={shaft}
				fill="none"
				stroke="var(--color-text-accent)"
				strokeWidth="2.4"
				strokeLinecap="round"
			/>
			<path
				d={head}
				fill="none"
				stroke="var(--color-text-accent)"
				strokeWidth="2.4"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</g>
	);
}

/**
 * Authentic interactive mini-sketchpad for the Drawy hero stage.
 * Adapts to every Astryx theme token and supports mouse, touch, and keyboard controls.
 */
export function LandingSketchpad() {
	const svgRef = useRef<SVGSVGElement | null>(null);
	const statusId = useId();
	const [tool, setTool] = useState<Tool>("pen");
	const [shapes, setShapes] = useState<UserShape[]>([]);
	const [draft, setDraft] = useState<UserShape | null>(null);
	const [showStarter, setShowStarter] = useState(true);

	function toSvgPoint(clientX: number, clientY: number): Point {
		const svg = svgRef.current;
		if (!svg) return { x: 0, y: 0 };
		const rect = svg.getBoundingClientRect();
		const x = ((clientX - rect.left) / Math.max(1, rect.width)) * VIEWBOX_W;
		const y = ((clientY - rect.top) / Math.max(1, rect.height)) * VIEWBOX_H;
		return {
			x: Math.max(4, Math.min(VIEWBOX_W - 4, x)),
			y: Math.max(4, Math.min(VIEWBOX_H - 4, y)),
		};
	}

	function handlePointerDown(event: React.PointerEvent<SVGSVGElement>) {
		if (event.button !== 0 && event.pointerType === "mouse") return;
		event.currentTarget.setPointerCapture(event.pointerId);
		const pt = toSvgPoint(event.clientX, event.clientY);
		const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

		if (tool === "pen") {
			setDraft({ id, kind: "pen", points: [pt] });
		} else if (tool === "rect") {
			setDraft({ id, kind: "rect", start: pt, end: pt });
		} else {
			setDraft({ id, kind: "arrow", start: pt, end: pt });
		}
	}

	function handlePointerMove(event: React.PointerEvent<SVGSVGElement>) {
		if (!draft) return;
		const pt = toSvgPoint(event.clientX, event.clientY);

		if (draft.kind === "pen") {
			const prev = draft.points[draft.points.length - 1];
			const dist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
			if (dist < 2.5) return;
			setDraft({ ...draft, points: [...draft.points, pt] });
		} else {
			setDraft({ ...draft, end: pt });
		}
	}

	function finishDraft() {
		if (!draft) return;
		if (draft.kind === "rect" || draft.kind === "arrow") {
			const span = Math.hypot(
				draft.end.x - draft.start.x,
				draft.end.y - draft.start.y,
			);
			if (span < 6) {
				setDraft(null);
				return;
			}
		}
		setShapes((prev) => [...prev, draft]);
		setDraft(null);
	}

	function handleUndo() {
		setShapes((prev) => prev.slice(0, -1));
	}

	function handleClearOrReset() {
		setShapes([]);
		setShowStarter(false);
	}

	function handleRestoreStarter() {
		setShapes([]);
		setShowStarter(true);
	}

	function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
		if (event.key === "1") setTool("pen");
		else if (event.key === "2") setTool("rect");
		else if (event.key === "3") setTool("arrow");
		else if (
			(event.key === "z" || event.key === "Z") &&
			(event.metaKey || event.ctrlKey)
		) {
			event.preventDefault();
			handleUndo();
		}
	}

	const totalItems = (showStarter ? 3 : 0) + shapes.length;

	return (
		<section
			aria-label="Interactive canvas preview"
			onKeyDown={handleKeyDown}
			className="relative flex w-full flex-col overflow-hidden rounded-(--radius-page) border border-(--color-border-emphasized) bg-card"
			style={{ boxShadow: "var(--shadow-high)" }}
		>
			{/* Toolbar grounded in tactile drafting controls */}
			<div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--color-border) bg-sidebar px-3 py-2.5 sm:px-4">
				<div
					role="toolbar"
					aria-label="Drawing tools"
					className="flex flex-wrap items-center gap-1.5"
				>
					{(
						[
							{
								id: "pen",
								label: "Pen",
								shortcut: "1",
								icon: <SketchPenGlyph className="h-4 w-4" />,
							},
							{
								id: "rect",
								label: "Box",
								shortcut: "2",
								icon: <SketchRectGlyph className="h-4 w-4" />,
							},
							{
								id: "arrow",
								label: "Arrow",
								shortcut: "3",
								icon: <SketchArrowGlyph className="h-4 w-4" />,
							},
						] as const
					).map((item) => {
						const active = tool === item.id;
						return (
							<button
								key={item.id}
								type="button"
								aria-pressed={active}
								aria-label={`${item.label} tool (shortcut ${item.shortcut})`}
								onClick={() => setTool(item.id)}
								className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-(--radius-element) border px-3 text-sm font-medium transition-colors"
								style={{
									backgroundColor: active
										? "var(--color-accent)"
										: "var(--color-background-card)",
									color: active
										? "var(--color-on-accent)"
										: "var(--color-text-primary)",
									borderColor: active
										? "var(--color-accent)"
										: "var(--color-border-emphasized)",
								}}
							>
								{item.icon}
								<span className="hidden sm:inline">{item.label}</span>
							</button>
						);
					})}
				</div>

				<div className="flex items-center gap-1.5">
					<button
						type="button"
						onClick={handleUndo}
						disabled={shapes.length === 0}
						aria-label="Undo last stroke"
						className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-(--radius-element) border border-(--color-border-emphasized) bg-card px-3 text-sm font-medium text-(--color-text-primary) transition-opacity disabled:opacity-45"
					>
						<SketchUndoGlyph className="h-4 w-4" />
						<span className="hidden sm:inline">Undo</span>
					</button>
					{!showStarter && shapes.length === 0 ? (
						<button
							type="button"
							onClick={handleRestoreStarter}
							className="inline-flex min-h-11 items-center justify-center rounded-(--radius-element) border border-(--color-border-emphasized) bg-card px-3 text-sm font-medium text-(--color-text-primary)"
						>
							Reset sample
						</button>
					) : (
						<button
							type="button"
							onClick={handleClearOrReset}
							disabled={!showStarter && shapes.length === 0}
							className="inline-flex min-h-11 items-center justify-center rounded-(--radius-element) border border-(--color-border-emphasized) bg-card px-3 text-sm font-medium text-(--color-text-primary) disabled:opacity-45"
						>
							Clear
						</button>
					)}
				</div>
			</div>

			{/* Drafting surface: subtle dot rhythm aligns shapes like an Excalidraw board */}
			<div
				className="relative w-full select-none bg-background"
				style={{
					backgroundImage:
						"radial-gradient(color-mix(in oklab, var(--color-border-emphasized) 55%, transparent) 1px, transparent 1px)",
					backgroundSize: "24px 24px",
				}}
			>
				<svg
					ref={svgRef}
					viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
					role="img"
					aria-describedby={statusId}
					aria-label="Interactive Drawy whiteboard canvas. Drag with pointer to sketch."
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={finishDraft}
					onPointerCancel={finishDraft}
					className="block aspect-16/10 w-full touch-none cursor-crosshair"
				>
					{showStarter ? (
						<g>
							{/* Starter node 1: Architecture / Diagram frame */}
							<path
								d="M 52 78 Q 156 72 266 77 Q 271 130 265 186 Q 157 192 53 185 Q 47 132 52 78"
								fill="var(--color-background-card)"
								stroke="var(--color-text-primary)"
								strokeWidth="2.4"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
							<text
								x="72"
								y="112"
								fill="var(--color-text-accent)"
								fontSize="13"
								fontWeight="600"
							>
								Step 1: Sketch
							</text>
							<text
								x="72"
								y="142"
								fill="var(--color-text-primary)"
								fontSize="19"
								fontWeight="600"
							>
								Rough out an idea
							</text>
							<path
								d="M 72 158 Q 134 152 204 159"
								fill="none"
								stroke="var(--color-text-accent)"
								strokeWidth="2.2"
								strokeLinecap="round"
							/>

							{/* Connecting hand-drawn arrow */}
							<path
								d="M 278 132 C 320 112, 352 114, 388 146"
								fill="none"
								stroke="var(--color-text-accent)"
								strokeWidth="2.6"
								strokeLinecap="round"
								strokeDasharray="7 6"
							/>
							<path
								d="M 376 130 L 392 148 L 370 152"
								fill="none"
								stroke="var(--color-text-accent)"
								strokeWidth="2.6"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>

							{/* Starter node 2: Multiplayer / Share */}
							<path
								d="M 396 112 Q 490 107 586 113 Q 591 168 584 226 Q 488 231 398 225 Q 391 168 396 112"
								fill="var(--color-background-card)"
								stroke="var(--color-text-primary)"
								strokeWidth="2.4"
								strokeLinecap="round"
								strokeLinejoin="round"
							/>
							<text
								x="418"
								y="146"
								fill="var(--color-text-accent)"
								fontSize="13"
								fontWeight="600"
							>
								Step 2: Share
							</text>
							<text
								x="418"
								y="176"
								fill="var(--color-text-primary)"
								fontSize="20"
								fontWeight="600"
							>
								Publish link
							</text>
							<text
								x="418"
								y="202"
								fill="var(--color-text-secondary)"
								fontSize="14"
							>
								Read-only or co-edit
							</text>

							{/* Lower collaborative note & live cursor sketch */}
							<path
								d="M 56 264 Q 192 258 326 264 Q 331 302 325 336 Q 192 342 57 335 Q 51 300 56 264"
								fill="color-mix(in oklab, var(--color-accent) 7%, var(--color-background-card))"
								stroke="var(--color-border-emphasized)"
								strokeWidth="2"
								strokeDasharray="6 4"
								strokeLinecap="round"
							/>
							<text
								x="76"
								y="294"
								fill="var(--color-text-primary)"
								fontSize="14"
								fontWeight="600"
							>
								Saved snapshots + ephemeral chat
							</text>
							<text
								x="76"
								y="316"
								fill="var(--color-text-secondary)"
								fontSize="13"
							>
								Export .excalidraw, PNG, or SVG anytime
							</text>

							{/* Hand-drawn collaborator cursor */}
							<path
								d="M 362 278 L 375 306 L 381 295 L 393 291 Z"
								fill="var(--color-accent)"
							/>
							<rect
								x="396"
								y="282"
								width="80"
								height="26"
								rx="6"
								fill="var(--color-background-card)"
								stroke="var(--color-border-emphasized)"
								strokeWidth="1.6"
							/>
							<text
								x="410"
								y="299"
								fill="var(--color-text-primary)"
								fontSize="12"
								fontWeight="600"
							>
								Co-editor
							</text>
						</g>
					) : null}

					{shapes.map(renderShape)}
					{draft ? renderShape(draft) : null}
				</svg>
			</div>

			{/* Honest footer bar showing real local canvas state and keyboard hints */}
			<div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--color-border) bg-sidebar px-4 py-2.5 text-xs text-(--color-text-secondary)">
				<span className="truncate">
					Drag on the board to sketch · <span className="font-mono">1</span> Pen
					· <span className="font-mono">2</span> Box ·{" "}
					<span className="font-mono">3</span> Arrow
				</span>
				<span id={statusId} aria-live="polite" className="font-mono shrink-0">
					{totalItems} {totalItems === 1 ? "element" : "elements"}
				</span>
			</div>
		</section>
	);
}
