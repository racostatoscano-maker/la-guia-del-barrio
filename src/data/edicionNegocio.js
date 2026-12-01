import { normalizarEspecialidades } from "./categorias.js";

export function telefonoDesdeNegocio(item = {}) {
  const claves = ["telefono", "celular", "whatsapp", "telefono_whatsapp", "telefonoWhatsapp"];
  const valores = claves.map((clave) => item[clave]).filter((valor) => valor !== null && valor !== undefined);
  return String(valores.find((valor) => String(valor).trim() !== "") ?? valores[0] ?? "");
}

export function especialidadesDesdeNegocio(item = {}) {
  const lista = normalizarEspecialidades(item.especialidades ?? item.especialidades_guardadas);
  return lista.length ? lista : normalizarEspecialidades(item.especialidad ?? item.especialidad_principal);
}

export function combinarFormularioConFichaPublicada(formularioSolicitud, formularioPublicado) {
  const combinado = { ...formularioSolicitud };
  for (const [campo, valor] of Object.entries(formularioPublicado || {})) {
    if (Array.isArray(valor) ? valor.length > 0 : String(valor ?? "").trim() !== "") combinado[campo] = valor;
  }
  return combinado;
}

export function resolverTelefonoParaGuardar(telefonoActual, telefonoOriginal = "") {
  // Una corrección de otros campos nunca debe borrar un teléfono existente.
  return String(telefonoActual ?? "").trim() ? String(telefonoActual) : String(telefonoOriginal ?? "");
}

const CAMPOS_DB = {
  nombreNegocio: "nombre_negocio", responsable: "responsable", grupo: "grupo",
  especialidades: "especialidades", otroEspecialidad: "otro_especialidad", descripcion: "descripcion",
  barrio: "barrio", tipoAtencion: "tipo_atencion", direccion: "direccion", telefono: "telefono",
  modalidadHorario: "horario",
  lunesViernes: "lunes_viernes", sabado: "sabado", atiendeSabado: "sabado", domingo: "domingo", atiendeDomingo: "domingo", festivos: "festivos",
  horarioFestivos: "horario_festivos",
  foto: "foto_url",
};

export function construirPatchEdicionNegocio(datosSerializados, camposModificados, horarioOriginal = {}) {
  const patch = {};
  for (const campo of camposModificados) {
    const columna = CAMPOS_DB[campo];
    if (columna && campo !== "modalidadHorario") patch[columna] = datosSerializados[columna];
  }

  const camposHorarioEditados = ["lunesViernes", "descansaSemana", "diasDescanso", "sabado", "atiendeSabado", "domingo", "atiendeDomingo"].some((campo) => camposModificados.has(campo));
  if (camposHorarioEditados || camposModificados.has("modalidadHorario")) {
    const horario = { ...horarioOriginal };
    if (["lunesViernes", "descansaSemana", "diasDescanso"].some((campo) => camposModificados.has(campo))) {
      for (const dia of ["lunes", "martes", "miercoles", "jueves", "viernes"]) horario[dia] = datosSerializados.horario?.[dia] ?? null;
      horario.dias_descanso = datosSerializados.horario?.dias_descanso || [];
    }
    if (camposModificados.has("sabado") || camposModificados.has("atiendeSabado")) horario.sabado = datosSerializados.horario?.sabado ?? null;
    if (camposModificados.has("domingo") || camposModificados.has("atiendeDomingo")) horario.domingo = datosSerializados.horario?.domingo ?? null;
    if (camposHorarioEditados) {
      horario.horarios_originales_admin = datosSerializados.horario?.horarios_originales_admin || horario.horarios_originales_admin || {};
    }
    if (camposModificados.has("modalidadHorario")) {
      horario.modalidad_atencion = datosSerializados.horario?.modalidad_atencion || "Horario fijo";
    }
    patch.horario = horario;
  }
  if (camposModificados.has("festivos") || camposModificados.has("horarioFestivos")) {
    patch.festivos_data = datosSerializados.festivos_data;
  }
  return patch;
}

export function telefonoTieneFormatoValido(valor) {
  const digitos = String(valor || "").replace(/\D/g, "");
  const celular = digitos.startsWith("57") ? digitos.slice(2) : digitos;
  return /^3\d{9}$/.test(celular);
}

export function buscarNegocioDeInscripcion(solicitud, negocios = []) {
  const datos = solicitud?.datos || {};
  const idVinculado = solicitud?.negocio_id ?? datos.negocioId ?? datos.negocio_id;
  if (idVinculado === undefined || idVinculado === null || idVinculado === "") return null;
  return negocios.find((item) => String(item.id) === String(idVinculado)) || null;
}
