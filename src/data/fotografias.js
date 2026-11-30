// La solicitud completa contiene la foto codificada dentro de JSON; 800 KB
// deja espacio para el resto de los campos bajo el límite RLS de 1.2 MB.
export const LIMITE_FOTOGRAFIA_BYTES = 800_000;
export const FORMATOS_FOTOGRAFIA = ["image/jpeg", "image/png", "image/webp"];
export const ETIQUETAS_FORMATO_FOTOGRAFIA = "JPG/JPEG, PNG y WebP";

const EXTENSIONES_ADMITIDAS = new Set(["jpg", "jpeg", "png", "webp"]);
const EXTENSIONES_HEIF = new Set(["heic", "heif"]);

function extensionArchivo(file) {
  return String(file?.name || "").split(".").pop()?.toLowerCase() || "";
}

export function fotografiaAdmitida(file) {
  const mime = String(file?.type || "").toLowerCase();
  const extension = extensionArchivo(file);
  if (mime === "image/heic" || mime === "image/heif" || EXTENSIONES_HEIF.has(extension)) return false;
  return FORMATOS_FOTOGRAFIA.includes(mime) || EXTENSIONES_ADMITIDAS.has(extension);
}

export function bytesDesdeDataUrl(valor) {
  if (typeof valor !== "string" || !valor.startsWith("data:")) return null;
  const base64 = valor.slice(valor.indexOf(",") + 1).replace(/\s/g, "");
  if (!base64) return 0;
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function formatearPesoFotografia(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1_000) return bytes + " bytes";
  return (bytes / 1_000).toFixed(bytes < 100_000 ? 1 : 0) + " KB";
}

function crearCanvas() {
  return document.createElement("canvas");
}

async function cargarImagen(file, crearBitmap = globalThis.createImageBitmap) {
  if (crearBitmap) {
    try {
      return await crearBitmap(file);
    } catch {
      // El decodificador de <img> sirve de respaldo en algunos móviles.
    }
  }

  if (typeof Image === "undefined" || typeof URL === "undefined") {
    throw new Error("Este navegador no pudo abrir la fotografía. Puedes continuar sin foto o elegir otra en JPG, PNG o WebP.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight, image, close() {} });
      image.onerror = () => reject(new Error("No se pudo abrir la fotografía. En iPhone, elige una imagen JPEG en lugar de HEIC/HEIF. También puedes continuar sin foto."));
      image.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function comprimirFotografia(file, {
  limiteBytes = LIMITE_FOTOGRAFIA_BYTES,
  crearBitmap = globalThis.createImageBitmap,
  canvasFactory = crearCanvas,
} = {}) {
  if (!file) return null;
  if (!fotografiaAdmitida(file)) {
    const extension = extensionArchivo(file);
    if (EXTENSIONES_HEIF.has(extension) || /image\/(heic|heif)/i.test(file.type || "")) {
      throw new Error("HEIC/HEIF no está admitido de forma confiable. Elige una versión JPG/JPEG, PNG o WebP, o continúa sin foto.");
    }
    throw new Error("Formato no admitido. Elige una foto JPG/JPEG, PNG o WebP, o continúa sin foto.");
  }

  let imagen;
  try {
    imagen = await cargarImagen(file, crearBitmap);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("No se pudo abrir")) throw error;
    throw new Error("No se pudo abrir la fotografía. Elige JPG/JPEG, PNG o WebP, o continúa sin foto.");
  }

  try {
    if (!imagen.width || !imagen.height) throw new Error("La fotografía no tiene dimensiones válidas. Puedes elegir otra o continuar sin foto.");
    const canvas = canvasFactory();
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la fotografía. Puedes elegir otra o continuar sin foto.");

    const factorInicial = Math.min(1, 1600 / Math.max(imagen.width, imagen.height));
    let ancho = Math.max(1, Math.round(imagen.width * factorInicial));
    let alto = Math.max(1, Math.round(imagen.height * factorInicial));
    const calidades = [0.82, 0.68, 0.54, 0.42];

    while (true) {
      canvas.width = ancho;
      canvas.height = alto;
      context.clearRect(0, 0, ancho, alto);
      context.drawImage(imagen.image || imagen, 0, 0, ancho, alto);

      for (const calidad of calidades) {
        let dataUrl;
        try {
          dataUrl = canvas.toDataURL("image/webp", calidad);
        } catch {
          throw new Error("El navegador no pudo comprimir la fotografía. Elige otra o continúa sin foto.");
        }
        const sizeBytes = bytesDesdeDataUrl(dataUrl);
        if (sizeBytes !== null && sizeBytes <= limiteBytes) {
          return { dataUrl, sizeBytes, width: ancho, height: alto, originalSizeBytes: file.size || 0 };
        }
      }

      const ladoMayor = Math.max(ancho, alto);
      if (ladoMayor <= 480) break;
      const factorReduccion = Math.max(0.5, Math.min(0.82, 480 / ladoMayor));
      ancho = Math.max(1, Math.round(ancho * factorReduccion));
      alto = Math.max(1, Math.round(alto * factorReduccion));
    }

    throw new Error("No se pudo reducir la fotografía al máximo de " + formatearPesoFotografia(limiteBytes) + ". Puedes quitarla, elegir otra o continuar sin foto.");
  } finally {
    imagen?.close?.();
  }
}
