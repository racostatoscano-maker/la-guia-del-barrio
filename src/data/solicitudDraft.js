const CLAVE_CONTEXTO = "talentosos:admin-solicitudes:contexto:v1";
const PREFIJO_BORRADOR = "talentosos:admin-solicitudes:borrador:v1:";

function almacenamientoLocalPredeterminado() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

function leerJson(storage, clave) {
  try {
    const texto = storage?.getItem(clave);
    return texto ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
}

export function leerContextoSolicitudes(storage = almacenamientoLocalPredeterminado()) {
  const contexto = leerJson(storage, CLAVE_CONTEXTO);
  return contexto && ["pendiente", "aprobado", "rechazado"].includes(contexto.estadoVista)
    ? contexto
    : { vista: "lista", seccion: null, estadoVista: "pendiente", solicitudId: null };
}

export function guardarContextoSolicitudes(storage = almacenamientoLocalPredeterminado(), contexto) {
  if (!storage) return false;
  try { storage.setItem(CLAVE_CONTEXTO, JSON.stringify(contexto)); return true; } catch { return false; }
}

export function leerBorradorSolicitud(storage = almacenamientoLocalPredeterminado(), solicitudId, estado) {
  if (solicitudId === null || solicitudId === undefined || solicitudId === "") return null;
  const borrador = leerJson(storage, `${PREFIJO_BORRADOR}${encodeURIComponent(String(solicitudId))}`);
  if (!borrador || String(borrador.solicitudId) !== String(solicitudId) || borrador.estado !== estado || !borrador.formulario || typeof borrador.formulario !== "object") return null;
  return borrador;
}

export function guardarBorradorSolicitud(storage = almacenamientoLocalPredeterminado(), solicitudId, estado, formulario, camposModificados = [], negocioVinculadoId = "") {
  if (solicitudId === null || solicitudId === undefined || solicitudId === "") return false;
  const borrador = {
    solicitudId: String(solicitudId),
    estado,
    formulario,
    camposModificados: [...camposModificados],
    negocioVinculadoId: String(negocioVinculadoId || ""),
    actualizadoEn: new Date().toISOString(),
  };
  if (!storage) return false;
  try { storage.setItem(`${PREFIJO_BORRADOR}${encodeURIComponent(String(solicitudId))}`, JSON.stringify(borrador)); return true; } catch { return false; }
}

export function limpiarBorradorSolicitud(storage = almacenamientoLocalPredeterminado(), solicitudId) {
  if (solicitudId === null || solicitudId === undefined || solicitudId === "") return;
  try { storage?.removeItem(`${PREFIJO_BORRADOR}${encodeURIComponent(String(solicitudId))}`); } catch { /* almacenamiento no disponible */ }
}
