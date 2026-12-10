export const SELFIE_MAX_PX = 512;
export const SELFIE_MAX_BYTES = 307200;

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface PreparedCanvas {
  canvas: OffscreenCanvas | HTMLCanvasElement;
  ctx: Ctx2D;
}

function create_canvas(width: number, height: number): PreparedCanvas {
  if (typeof OffscreenCanvas !== 'undefined') {
    const off = new OffscreenCanvas(width, height);
    const off_ctx = off.getContext('2d', { alpha: true });
    if (off_ctx === null) {
      throw new Error('that photo could not be read');
    }
    return { canvas: off, ctx: off_ctx };
  }
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const element_ctx = element.getContext('2d', { alpha: true });
  if (element_ctx === null) {
    throw new Error('that photo could not be read');
  }
  return { canvas: element, ctx: element_ctx };
}

function round_rect(
  ctx: Ctx2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function style_pass(ctx: Ctx2D, width: number, height: number): void {
  const shorter = Math.min(width, height);
  const radius = 0.12 * shorter;
  const line = Math.max(4, Math.round(0.03 * shorter));
  const inset = line / 2;

  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  round_rect(ctx, inset, inset, width - line, height - line, radius - inset);
  ctx.fill();
  ctx.restore();
}

async function encode_canvas(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  try {
    if ('convertToBlob' in canvas) {
      return await canvas.convertToBlob({ type, quality });
    }
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    });
  } catch {
    return null;
  }
}

async function encode_selfie(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  width: number,
  height: number,
): Promise<Blob> {
  const probe = await encode_canvas(canvas, 'image/webp', 0.85);
  const webp_ok = probe !== null && probe.type === 'image/webp';
  const type = webp_ok ? 'image/webp' : 'image/jpeg';

  let smallest: Blob | null = null;
  const track = (blob: Blob | null): boolean => {
    if (blob === null) return false;
    if (smallest === null || blob.size < smallest.size) {
      smallest = blob;
    }
    return blob.size <= SELFIE_MAX_BYTES;
  };

  if (webp_ok && track(probe)) {
    return probe;
  }

  for (const quality of webp_ok ? [0.72, 0.58, 0.45] : [0.85, 0.72, 0.58, 0.45]) {
    const blob = await encode_canvas(canvas, type, quality);
    if (track(blob) && blob !== null) {
      return blob;
    }
  }

  for (const factor of [0.75, 0.5]) {
    const scaled_width = Math.max(1, Math.round(width * factor));
    const scaled_height = Math.max(1, Math.round(height * factor));
    const scaled = create_canvas(scaled_width, scaled_height);
    scaled.ctx.imageSmoothingEnabled = true;
    scaled.ctx.imageSmoothingQuality = 'high';
    if (!webp_ok) {
      scaled.ctx.fillStyle = '#0D0D0D';
      scaled.ctx.fillRect(0, 0, scaled_width, scaled_height);
    }
    scaled.ctx.drawImage(canvas, 0, 0, scaled_width, scaled_height);

    for (const quality of [0.8, 0.65, 0.5]) {
      const blob = await encode_canvas(scaled.canvas, type, quality);
      if (track(blob) && blob !== null) {
        return blob;
      }
    }
  }

  if (smallest !== null) {
    return smallest;
  }

  throw new Error('that photo is too detailed, try a simpler one');
}

async function load_image_fallback(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('that photo could not be read'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function process_selfie(file: File): Promise<Blob> {
  let bitmap: ImageBitmap | null = null;
  let fallback_img: HTMLImageElement | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    fallback_img = await load_image_fallback(file);
  }

  try {
    const source_width = bitmap ? bitmap.width : (fallback_img?.naturalWidth ?? 0);
    const source_height = bitmap ? bitmap.height : (fallback_img?.naturalHeight ?? 0);
    if (source_width <= 0 || source_height <= 0) {
      throw new Error('that photo could not be read');
    }

    const longest = Math.max(source_width, source_height);
    const scale = longest > SELFIE_MAX_PX ? SELFIE_MAX_PX / longest : 1;
    const width = Math.max(1, Math.round(source_width * scale));
    const height = Math.max(1, Math.round(source_height * scale));

    const { canvas, ctx } = create_canvas(width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#0D0D0D';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap ?? (fallback_img as HTMLImageElement), 0, 0, width, height);
    style_pass(ctx, width, height);

    return await encode_selfie(canvas, width, height);
  } finally {
    bitmap?.close();
  }
}
