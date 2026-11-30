export function negocioPublicado(negocio = {}) {
  const estado = String(negocio.estado_publicacion ?? negocio.estadoPublicacion ?? "").trim().toLowerCase();
  // Las fichas aprobadas anteriores a la migración siguen públicas.
  // También conserva compatibilidad con datos de catálogo que aún no cargan estado.
  return (!estado || estado === "aprobado") && negocio.visible_publicamente !== false && negocio.visiblePublicamente !== false;
}

export function etiquetaEstadoNegocio(negocio = {}) {
  const estado = String(negocio.estado_publicacion ?? negocio.estadoPublicacion ?? "").trim().toLowerCase();
  if (estado === "retirado") return "Retirado";
  if (estado === "pendiente") return "Pendiente";
  if (estado === "rechazado") return "Rechazado";
  if (estado === "aprobado" && (negocio.visible_publicamente === false || negocio.visiblePublicamente === false)) return "Aprobado · pendiente de publicar";
  if (negocioPublicado(negocio)) return "Publicado";
  return estado ? estado[0].toLocaleUpperCase("es") + estado.slice(1) : "Estado desconocido";
}

export function cambioPublicacion(accion) {
  if (accion === "aprobar") return { estado_publicacion: "aprobado", visible_publicamente: false };
  if (accion === "publicar" || accion === "reactivar") return { estado_publicacion: "aprobado", visible_publicamente: true };
  if (accion === "retirar") return { estado_publicacion: "retirado", visible_publicamente: false };
  throw new Error("Acción de publicación no reconocida.");
}

export async function guardarEstadoPublicacion(supabase, negocioId, accion) {
  if (negocioId === null || negocioId === undefined || negocioId === "") throw new Error("La ficha no tiene un identificador válido.");
  const cambios = cambioPublicacion(accion);
  const { error, count } = await supabase.from("negocios").update(cambios, { count: "exact" }).eq("id", negocioId);
  if (error) throw error;
  if (count === 0) throw new Error("No se encontró la ficha para actualizar.");
  return cambios;
}

export async function eliminarFichaPorId(supabase, negocioId) {
  if (negocioId === null || negocioId === undefined || negocioId === "") throw new Error("La ficha no tiene un identificador válido.");
  const { error, count } = await supabase.from("negocios").delete({ count: "exact" }).eq("id", negocioId);
  if (error) throw error;
  if (count === 0) throw new Error("No se encontró la ficha para eliminar.");
}
