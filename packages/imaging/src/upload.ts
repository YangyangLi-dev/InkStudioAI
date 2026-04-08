import sharp from "sharp";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB in bytes
const ACCEPTED_MIME_TYPES = ["image/jpeg", "image/png", "image/heic"] as const;
type AcceptedMimeType = (typeof ACCEPTED_MIME_TYPES)[number];

export interface UploadFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

/**
 * Custom error class for upload validation failures.
 * Carries a machine-readable code alongside the human-readable message.
 */
export class UploadValidationError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "UploadValidationError";
    this.code = code;
  }
}

/**
 * Validates a file upload.
 * Throws UploadValidationError if:
 *   - size > 10MB
 *   - mimetype not in ['image/jpeg', 'image/png', 'image/heic']
 */
export function validateUpload(file: UploadFile): void {
  if (file.size > MAX_FILE_SIZE) {
    throw new UploadValidationError("File size exceeds 10MB limit", "FILE_TOO_LARGE");
  }

  if (!(ACCEPTED_MIME_TYPES as ReadonlyArray<string>).includes(file.mimetype)) {
    throw new UploadValidationError(
      `Unsupported file type: ${file.mimetype}. Accepted: ${ACCEPTED_MIME_TYPES.join(", ")}`,
      "UNSUPPORTED_TYPE"
    );
  }
}

/**
 * Strips all EXIF/metadata from a JPEG (or other sharp-supported format).
 * Uses sharp().rotate() to preserve orientation from EXIF, then outputs without
 * metadata — ensuring GPS, device serial, and camera model are removed.
 *
 * NOTE: withMetadata() is intentionally NOT called.
 */
export async function stripExif(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer)
    .rotate() // reads EXIF orientation and bakes it in, then drops EXIF
    .toBuffer();
}

export { MAX_FILE_SIZE, ACCEPTED_MIME_TYPES };
export type { AcceptedMimeType };
