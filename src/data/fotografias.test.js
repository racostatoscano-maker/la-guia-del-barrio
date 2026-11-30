import assert from "node:assert/strict";
import test from "node:test";
import {
  bytesDesdeDataUrl,
  comprimirFotografia,
  fotografiaAdmitida,
  formatearPesoFotografia,
  LIMITE_FOTOGRAFIA_BYTES,
} from "./fotografias.js";

function dataUrlDeBytes(bytes) {
  const padding = (3 - (bytes % 3)) % 3;
  const cantidad = Math.ceil(bytes / 3) * 4;
  return "data:image/webp;base64," + "A".repeat(cantidad - padding) + "=".repeat(padding);
}

function canvasFalso(encode) {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ clearRect() {}, drawImage() {} }),
    toDataURL: (_mime, quality) => encode(canvas.width, canvas.height, quality),
  };
  return canvas;
}

test("acepta JPG, PNG y WebP, pero no anuncia ni acepta HEIC/HEIF", () => {
  assert.equal(fotografiaAdmitida({ name: "foto.jpg", type: "image/jpeg" }), true);
  assert.equal(fotografiaAdmitida({ name: "foto.png", type: "image/png" }), true);
  assert.equal(fotografiaAdmitida({ name: "foto.webp", type: "image/webp" }), true);
  assert.equal(fotografiaAdmitida({ name: "foto.HEIC", type: "image/heic" }), false);
  assert.equal(fotografiaAdmitida({ name: "foto.heif", type: "application/octet-stream" }), false);
});

test("calcula y presenta el peso final de la imagen comprimida", () => {
  assert.equal(bytesDesdeDataUrl(dataUrlDeBytes(800_000)), 800_000);
  assert.equal(formatearPesoFotografia(LIMITE_FOTOGRAFIA_BYTES), "800 KB");
  assert.equal(bytesDesdeDataUrl("https://example.com/foto.webp"), null);
});

test("reintenta calidades y reduce dimensiones hasta quedar bajo el límite", async () => {
  const intentos = [];
  const bitmap = { width: 4000, height: 3000, close() { this.closed = true; } };
  const resultado = await comprimirFotografia(
    { name: "foto.jpg", type: "image/jpeg", size: 4_000_000 },
    {
      crearBitmap: async () => bitmap,
      canvasFactory: () => canvasFalso((width, height, quality) => {
        intentos.push({ width, height, quality });
        const bytes = width > 1000 ? 850_000 : quality > 0.68 ? 810_000 : 700_000;
        return dataUrlDeBytes(bytes);
      }),
    },
  );

  assert.ok(intentos.length > 4);
  assert.ok(resultado.width < 1600);
  assert.ok(resultado.height < 1200);
  assert.ok(resultado.sizeBytes <= LIMITE_FOTOGRAFIA_BYTES);
  assert.equal(bitmap.closed, true);
});

test("rechaza HEIC con una indicación y sin impedir continuar sin foto", async () => {
  await assert.rejects(
    comprimirFotografia({ name: "iPhone.HEIC", type: "image/heic" }),
    /HEIC\/HEIF no está admitido/,
  );
});
