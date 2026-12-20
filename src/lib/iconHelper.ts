const ALLOWED_ICON_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_RAW_ICON_BYTES = 5 * 1024 * 1024;
const TARGET_ICON_SIZE = 256;

export async function processAppIconFile(file: File): Promise<string> {
  if (!ALLOWED_ICON_TYPES.includes(file.type)) {
    throw new Error('Please choose a PNG, JPG, WebP, or GIF image for the app icon.');
  }
  if (file.size <= 0 || file.size > MAX_RAW_ICON_BYTES) {
    throw new Error('Icon image must be smaller than 5 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read icon image.'));
    };
    reader.onerror = () => reject(new Error('Could not read icon image.'));
    reader.readAsDataURL(file);
  });

  // Resize/crop center square to crisp 256x256 PNG so catalog.json & localStorage stay fast
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = TARGET_ICON_SIZE;
        canvas.height = TARGET_ICON_SIZE;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.clearRect(0, 0, TARGET_ICON_SIZE, TARGET_ICON_SIZE);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, TARGET_ICON_SIZE, TARGET_ICON_SIZE);
        resolve(canvas.toDataURL('image/png', 0.92));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export function deriveAutoVersionCode(
  versionName: string,
  manifestCode: number | undefined,
  existingCodes: number[]
): number {
  const parts = (versionName || '')
    .trim()
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => parseInt(n, 10) || 0);

  let candidate = manifestCode && manifestCode > 0 ? manifestCode : 1;
  if (parts.length > 0) {
    const computed =
      (parts[0] ?? 0) * 10000 + (parts[1] ?? 0) * 100 + (parts[2] ?? 0);
    if (computed > 0 && computed <= 2147483647) {
      candidate = Math.max(candidate, computed);
    }
  }
  const maxExisting = existingCodes.length > 0 ? Math.max(...existingCodes) : 0;
  if (existingCodes.includes(candidate) || candidate <= maxExisting) {
    candidate = Math.max(1, maxExisting + 1);
  }
  return Math.min(candidate, 2147483647);
}
