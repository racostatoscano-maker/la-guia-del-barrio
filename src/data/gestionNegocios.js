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

export async function crearFichaPendienteDesdeInscripcion(supabase, inscripcionId, datosNegocio) {
  if (!inscripcionId) throw new Error("La inscripción no tiene un identificador válido.");
  const { data, error } = await supabase.rpc("admin_crear_ficha_desde_inscripcion_aprobada", {
    p_inscripcion_id: inscripcionId,
    p_datos_negocio: datosNegocio,
  });
  if (error) throw error;
  if (!data?.id) throw new Error("Supabase no confirmó la creación de la ficha pendiente.");
  return data;
}

export async function eliminarFichaPorId(supabase, negocioId, fotoUrl = "") {
  if (negocioId === null || negocioId === undefined || negocioId === "") throw new Error("La ficha no tiene un identificador válido.");
  const { data, error } = await supabase.rpc("admin_eliminar_negocio", { p_negocio_id: String(negocioId) });
  if (error) throw error;
  if (!data) throw new Error("No se recibió confirmación de eliminación desde Supabase.");

  let errorFotografia = null;
  const bucket = "talentosos-negocios-aprobados";
  const base = `${String(supabase.supabaseUrl || "").replace(/\/$/, "")}/storage/v1/object/public/${bucket}/`;
  if (fotoUrl && base !== "/storage/v1/object/public/talentosos-negocios-aprobados/" && String(fotoUrl).startsWith(base)) {
    const ruta = String(fotoUrl).slice(base.length).split(/[?#]/, 1)[0].split("/").map((segmento) => decodeURIComponent(segmento)).join("/");
    if (ruta) {
      const { error: errorAlQuitar } = await supabase.storage.from(bucket).remove([ruta]);
      errorFotografia = errorAlQuitar || null;
    }
  }
  return { data, errorFotografia };
}
