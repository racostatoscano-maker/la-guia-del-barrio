const BUCKET_FOTOGRAFIAS_NEGOCIOS = "talentosos-negocios-aprobados";

function archivoDesdeDataUrl(dataUrl) {
  const [meta, contenido] = String(dataUrl || "").split(",");
  const mime = meta.match(/^data:([^;]+);base64$/i)?.[1]?.toLowerCase();
  if (!mime || !contenido) throw new Error("La fotografía no tiene un formato válido. Selecciónala nuevamente.");
  const binario = atob(contenido);
  return { mime, blob: new Blob([Uint8Array.from(binario, (caracter) => caracter.charCodeAt(0))], { type: mime }) };
}

export async function subirFotografiaNegocio(supabase, dataUrl) {
  const { mime, blob } = archivoDesdeDataUrl(dataUrl);
  const extension = mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : null;
  if (!extension) throw new Error("El formato de la fotografía no está admitido.");
  const ruta = `aprobados/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(BUCKET_FOTOGRAFIAS_NEGOCIOS).upload(ruta, blob, { contentType: mime, upsert: false });
  if (error) throw error;
  return supabase.storage.from(BUCKET_FOTOGRAFIAS_NEGOCIOS).getPublicUrl(ruta).data.publicUrl;
}
