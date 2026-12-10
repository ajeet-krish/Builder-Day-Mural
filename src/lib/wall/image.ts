export const SELFIE_MAX_PX = 512;
export const SELFIE_MAX_BYTES = 81920;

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
  const type = webp_ok ? 'image/webp' : 'image/png';
  const initial: Blob | null = webp_ok
    ? probe
    : await encode_canvas(canvas, 'image/png', 1);
  if (initial !== null && initial.size <= SELFIE_MAX_BYTES) {
    return initial;
  }

  if (webp_ok) {
    for (const quality of [0.7, 0.55]) {
      const blob = await encode_canvas(canvas, 'image/webp', quality);
      if (blob !== null && blob.size <= SELFIE_MAX_BYTES) {
        return blob;
      }
    }
  }

  const scaled_width = Math.max(1, Math.round(width * 0.75));
  const scaled_height = Math.max(1, Math.round(height * 0.75));
  const scaled = create_canvas(scaled_width, scaled_height);
  scaled.ctx.imageSmoothingEnabled = true;
  scaled.ctx.imageSmoothingQuality = 'high';
  scaled.ctx.drawImage(canvas, 0, 0, scaled_width, scaled_height);

  for (const quality of [0.85, 0.7, 0.55]) {
    const blob = await encode_canvas(scaled.canvas, type, quality);
    if (blob !== null && blob.size <= SELFIE_MAX_BYTES) {
      return blob;
    }
  }

  throw new Error('that photo is too detailed, try a simpler one');
}

export async function process_selfie(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('that photo could not be read');
  }

  try {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = longest > SELFIE_MAX_PX ? SELFIE_MAX_PX / longest : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const { canvas, ctx } = create_canvas(width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    style_pass(ctx, width, height);

    return await encode_selfie(canvas, width, height);
  } finally {
    bitmap.close();
  }
}
