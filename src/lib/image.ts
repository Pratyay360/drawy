const MAGICK_WASM_VERSION = "0.0.47";
const MAGICK_WASM_BASE = `https://cdn.jsdelivr.net/npm/@imagemagick/magick-wasm@${MAGICK_WASM_VERSION}/dist`;

interface WasmImage {
	quality: number;
	autoOrient(): void;
	strip(): void;
	write(
		format: (typeof MagickFormat)[keyof typeof MagickFormat],
		callback: (data: Uint8Array) => void,
	): void;
}

const MagickFormat = {
	WebP: "WEBP",
} as const;

interface MagickModule {
	ImageMagick: {
		read(data: Uint8Array, callback: (image: WasmImage) => void): void;
	};
	MagickFormat: typeof MagickFormat;
	initializeImageMagick(wasmBinary: ArrayBuffer | Uint8Array): Promise<unknown>;
}

// ── Configuration ─────────────────────────────────────────────────────────

const CONVERTIBLE_MIME_TYPES = new Set([
	"image/jpeg",
	"image/jpg",
	"image/png",
]);
const CONVERTIBLE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png"]);
const DEFAULT_WEBP_QUALITY = 85;

let magickPromise: Promise<MagickModule> | undefined;

async function getMagick(): Promise<MagickModule> {
	if (!magickPromise) {
		magickPromise = (async (): Promise<MagickModule> => {
			const [module, wasmResponse] = await Promise.all([
				import(/* @vite-ignore */ `${MAGICK_WASM_BASE}/index.min.js`),
				fetch(`${MAGICK_WASM_BASE}/x86/magick.wasm`),
			]);

			if (!wasmResponse.ok) {
				throw new Error(
					`Failed to load ImageMagick WASM (HTTP ${wasmResponse.status}).`,
				);
			}

			await module.initializeImageMagick(await wasmResponse.arrayBuffer());

			return module as MagickModule;
		})().catch((error: unknown) => {
			// Reset so the next call retries instead of replaying a poisoned promise.
			magickPromise = undefined;
			throw error;
		});
	}

	return magickPromise;
}

function normalizeMimeType(mimeType: string): string {
	return mimeType.split(";")[0].trim().toLowerCase();
}

function getLowerExtension(filename: string): string {
	const baseName = filename.split(/[/\\]/).pop() ?? "";
	const dotIndex = baseName.lastIndexOf(".");
	return dotIndex > 0 ? baseName.slice(dotIndex).toLowerCase() : "";
}

function clampQuality(quality: number): number {
	if (!Number.isFinite(quality)) return DEFAULT_WEBP_QUALITY;
	return Math.max(0, Math.min(100, Math.round(quality)));
}

/**
 * Checks whether a file is a JPG, JPEG, or PNG image eligible for WebP conversion.
 */
export function isConvertibleToWebp(
	file: Pick<File, "name" | "type">,
): boolean {
	const mime = normalizeMimeType(file.type);

	if (CONVERTIBLE_MIME_TYPES.has(mime)) return true;

	// Only trust the extension when the MIME type is absent or generic.
	if (mime.length > 0 && mime !== "application/octet-stream") {
		return false;
	}

	return CONVERTIBLE_EXTENSIONS.has(getLowerExtension(file.name));
}

/**
 * Replaces a trailing .jpg, .jpeg, or .png extension with .webp, or appends .webp if missing.
 */
export function toWebpFilename(filename: string): string {
	const trimmed = filename.trim();

	if (!trimmed) return "image.webp";

	const baseName = trimmed.split(/[/\\]/).pop() ?? trimmed;
	const dotIndex = baseName.lastIndexOf(".");

	if (dotIndex > 0) {
		const extension = baseName.slice(dotIndex).toLowerCase();

		if (CONVERTIBLE_EXTENSIONS.has(extension)) {
			return `${baseName.slice(0, dotIndex)}.webp`;
		}
	}

	return `${baseName}.webp`;
}

// ── Conversion ────────────────────────────────────────────────────────────

/**
 * Converts a .jpg, .jpeg, or .png File to .webp in the browser via ImageMagick WASM.
 * Returns the original file unchanged for other types, or if anything fails.
 */
export async function convertImageToWebp(
	file: File,
	quality: number = DEFAULT_WEBP_QUALITY,
): Promise<File> {
	if (!isConvertibleToWebp(file)) return file;

	try {
		const magick = await getMagick();
		const input = new Uint8Array(await file.arrayBuffer());

		// NOTE: magick-wasm `image.write` invokes its callback synchronously,
		// so capturing via closure assignment is safe — do not "async-ify" this.
		let output: Uint8Array<ArrayBuffer> | undefined;

		magick.ImageMagick.read(input, (image) => {
			image.autoOrient(); // honor EXIF orientation (fixes sideways phone photos)
			image.strip(); // remove EXIF/GPS metadata from the output
			image.quality = clampQuality(quality);
			image.write(magick.MagickFormat.WebP, (data) => {
				output = new Uint8Array(data);
			});
		});

		if (!output || output.length === 0) return file;

		return new File([output], toWebpFilename(file.name), {
			type: "image/webp",
			lastModified: file.lastModified,
		});
	} catch (error) {
		console.error("WebP conversion failed:", error);
		return file;
	}
}
