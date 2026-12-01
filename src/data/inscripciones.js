import { esEspecialidadOtros, normalizarEspecialidades, SUBCATEGORIAS } from "./categorias.js";
import { telefonoDesdeNegocio } from "./edicionNegocio.js";

export const CATEGORIA_PERSONALIZADA = "No encuentro mi categoría";

export function atencionSoloWhatsApp(tipoAtencion) {
  return tipoAtencion === "Solo WhatsApp";
}

export const MODALIDADES_HORARIO = ["Horario fijo", "Atención con cita previa", "Horario flexible"];

export function modalidadHorario(formulario = {}) {
  return MODALIDADES_HORARIO.includes(formulario.modalidadHorario)
    ? formulario.modalidadHorario
    : "Horario fijo";
}

export function textoModalidadHorario(modalidad) {
  if (modalidad === "Atención con cita previa") return "Atención con cita previa. Consulta disponibilidad";
  if (modalidad === "Horario flexible") return "Horario flexible. Consulta disponibilidad";
  return "";
}

function horarioFijo(formulario = {}) {
  return modalidadHorario(formulario) === "Horario fijo";
}
export function requiereDireccionLocal(tipoAtencion) {
  return /\blocal\b/i.test(String(tipoAtencion || ""));
}

function parsearHora(entrada) {
  const compacto = String(entrada || "").trim().toLowerCase().replace(/[.\s]/g, "");
  let periodo = null;
  let horaTexto = compacto;

  if (compacto.endsWith("am")) {
    periodo = "am";
    horaTexto = compacto.slice(0, -2);
  } else if (compacto.endsWith("pm")) {
    periodo = "pm";
    horaTexto = compacto.slice(0, -2);
  }

  const coincidencia = horaTexto.match(/^(\d{1,2})(?::([0-5]\d))?$/);
  if (!coincidencia) return null;

  const hora = Number(coincidencia[1]);
  const minuto = Number(coincidencia[2] || 0);
  if (periodo && (hora < 1 || hora > 12)) return null;
  if (!periodo && (hora < 0 || hora > 23)) return null;

  return { hora, minuto, periodo, tieneMinutos: horaTexto.includes(":") };
}

function aMinutos(hora, periodoInferido = null) {
  if (!hora) return null;
  let horas = hora.hora;
  const periodo = hora.periodo || periodoInferido;

  if (periodo === "am") horas = horas === 12 ? 0 : horas;
  else if (periodo === "pm") horas = horas === 12 ? 12 : horas + 12;
  else if (horas === 12) horas = 12;

  return horas * 60 + hora.minuto;
}

function parsearRango(segmento) {
  const texto = segmento.trim().replace(/^(?:de|desde)\s+(?=\d)/i, "");
  let partes = texto.match(/^(.+?)\s*(?:-|–|—)\s*(.+)$/);
  if (!partes) partes = texto.match(/^(.+?)\s+a\s+(.+)$/i);
  if (!partes) return null;

  const inicioRaw = parsearHora(partes[1]);
  const finRaw = parsearHora(partes[2]);
  if (!inicioRaw || !finRaw) return null;

  // Si aparece una hora mayor que 12, el rango se interpreta como 24 horas.
  const formato24Horas = !inicioRaw.periodo && !finRaw.periodo && (inicioRaw.hora > 12 || finRaw.hora > 12);
  let periodoInicio = inicioRaw.periodo;
  if (!periodoInicio && !formato24Horas) {
    if (inicioRaw.hora >= 1 && inicioRaw.hora <= 6) periodoInicio = "pm";
    else if (inicioRaw.hora >= 7 && inicioRaw.hora <= 11) periodoInicio = "am";
    else if (inicioRaw.hora === 12) periodoInicio = "pm";
  }

  let periodoFin = finRaw.periodo || (formato24Horas ? null : periodoInicio);
  if (!inicioRaw.periodo && !finRaw.periodo && !formato24Horas && inicioRaw.hora >= 1 && inicioRaw.hora <= 6 && finRaw.hora < inicioRaw.hora) {
    periodoInicio = "am";
    periodoFin = "pm";
  }
  if (!finRaw.periodo && periodoInicio === "am" && finRaw.hora === 12) periodoFin = "pm";
  if (!finRaw.periodo && periodoInicio === "am" && finRaw.hora >= 1 && finRaw.hora <= 6) {
    const inicioMinutos = aMinutos(inicioRaw, periodoInicio);
    const finComoManana = aMinutos(finRaw, "am");
    if (finComoManana <= inicioMinutos) periodoFin = "pm";
  }

  const inicio = aMinutos(inicioRaw, periodoInicio);
  const fin = aMinutos(finRaw, periodoFin);
  if (inicio === null || fin === null || fin <= inicio || fin > 24 * 60) return null;

  const formato = (minutos) => {
    const hh = Math.floor(minutos / 60);
    const mm = minutos % 60;
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  };

  return [formato(inicio), formato(fin)];
}

export function esHorarioNoAtiende(texto) {
  return /^(no\s+atiende|cerrado|no\s+abre)$/i.test(String(texto || "").trim());
}

export function convertirRangosHorario(texto) {
  const valor = String(texto || "").trim();
  if (!valor || esHorarioNoAtiende(valor)) return null;

  const segmentos = normalizarHorarioVerbal(valor)
    .replace(/[–—]/g, "-")
    .split(/\s*,\s*|\s*;\s*|\s+y\s+/i)
    .map((segmento) => segmento.trim())
    .filter(Boolean);
  if (!segmentos.length) return null;

  const rangos = segmentos.map(parsearRango);
  return rangos.every(Boolean) ? rangos : null;
}

function normalizarHorarioVerbal(texto) {
  return String(texto || "")
    .replace(/\bde la mañana\b/gi, "am")
    .replace(/\bde la tarde\b/gi, "pm")
    .replace(/\bde la noche\b/gi, "pm");
}

export function horarioTieneError(texto) {
  const valor = String(texto || "").trim();
  return Boolean(valor && !esHorarioNoAtiende(valor) && !convertirRangosHorario(valor));
}

function formatoDiaSiguienteExplicito(texto) {
  const limpio = String(texto || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /^\s*\d{1,2}(?::\d{2})?\s*(?:a\.?\s*m\.?|p\.?\s*m\.?|am|pm)\s*(?:a|-)\s*\d{1,2}(?::\d{2})?\s*(?:a\.?\s*m\.?|p\.?\s*m\.?|am|pm)\s*\(?(?:del\s+)?dia\s+siguiente\)?\s*$/i.test(limpio);
}

function horarioDescriptivoInterpretable(texto) {
  const limpio = String(texto || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.!?]+$/g, "").trim();
  if (/^(?:todo el dia|24 horas|con cita previa|previa cita|con cita)$/i.test(limpio)) return true;
  const horaVerbal = String.raw`\d{1,2}(?::[0-5]\d)?\s*(?:de la manana|de la tarde|de la noche)`;
  return new RegExp(`^(?:de\\s+)?${horaVerbal}\\s+(?:a|hasta)\\s+${horaVerbal}$`, "i").test(limpio);
}

function formatoRangoDecimal(texto) {
  const valor = String(texto || "").trim();
  const coincidencia = valor.match(/^(?:de\s+)?(\d{1,2})[.,](\d{2})\s*(?:-|a)\s*(\d{1,2})[.,](\d{2})$/i);
  if (coincidencia) {
    const [, h1, m1, h2, m2] = coincidencia;
    const candidato = `${h1}:${m1} a ${h2}:${m2}`;
    if (convertirRangosHorario(candidato)) return [{ etiqueta: candidato, valor: candidato }];
  }
  const hasta = valor.match(/^(?:de\s+)?(\d{1,2}(?::\d{2})?)\s+hasta\s+(\d{1,2}(?::\d{2})?)$/i);
  if (hasta) {
    const candidato = `${hasta[1]} a ${hasta[2]}`;
    if (convertirRangosHorario(candidato)) return [{ etiqueta: candidato, valor: candidato }];
  }
  return [];
}

function sugerenciaRangoNocturno(texto) {
  const normalizado = normalizarHorarioVerbal(String(texto || "").trim());
  const partes = normalizado.match(/^(?:de\s+)?(\d{1,2}(?::[0-5]\d)?\s*(?:am|pm|a\.?\s*m\.?|p\.?\s*m\.?))\s*(?:a|-)\s*(\d{1,2}(?::[0-5]\d)?\s*(?:am|pm|a\.?\s*m\.?|p\.?\s*m\.?))$/i);
  if (!partes) return [];
  const inicio = parsearHora(partes[1]);
  const fin = parsearHora(partes[2]);
  if (!inicio?.periodo || !fin?.periodo) return [];
  const inicioMinutos = aMinutos(inicio);
  const finMinutos = aMinutos(fin);
  if (finMinutos > inicioMinutos) return [];
  const sugerencia = `${formatearHora12(inicioMinutos)} a ${formatearHora12(finMinutos)} del día siguiente`;
  return [{ etiqueta: sugerencia, valor: sugerencia }];
}

function formatearHora12(minutos) {
  const hora24 = Math.floor(minutos / 60) % 24;
  const minuto = minutos % 60;
  const sufijo = hora24 >= 12 ? "p. m." : "a. m.";
  return `${hora24 % 12 || 12}:${String(minuto).padStart(2, "0")} ${sufijo}`;
}

const EJEMPLOS_HORARIO_ADMIN = [
  "8:00 a. m. a 12:00 p. m.",
  "8:00 a. m. a 12:00 p. m. y 2:00 p. m. a 6:00 p. m.",
  "10:00 p. m. a 6:00 a. m. del día siguiente",
  "Todo el día o con cita previa, si corresponde",
];

function sugerenciaProbableRango(rangos) {
  const valor = rangos.map(([inicio, fin]) => {
    const aMinutosTotal = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));
    return `${formatearHora12(aMinutosTotal(inicio))} a ${formatearHora12(aMinutosTotal(fin))}`;
  }).join(" y ");
  return [{ etiqueta: valor, valor }];
}

function alternativasRangoAmbiguo(texto, rangoInterpretado) {
  const partes = String(texto || "").trim().match(/^(\d{1,2})(?::\d{2})?\s*(?:-|a)\s*(\d{1,2})(?::\d{2})?$/i);
  if (!partes) return [];
  const horaInicio = Number(partes[1]);
  const horaFin = Number(partes[2]);
  const [inicio, fin] = rangoInterpretado || [
    `${String(horaInicio % 12 || 12).padStart(2, "0")}:00`,
    `${String((horaFin % 12 || 12) + 12).padStart(2, "0")}:00`,
  ];
  const formatear = (hora) => {
    const [horas, minutos] = hora.split(":").map(Number);
    const sufijo = horas >= 12 ? "p. m." : "a. m.";
    return `${horas % 12 || 12}:${String(minutos).padStart(2, "0")} ${sufijo}`;
  };
  const primera = { etiqueta: `${formatear(inicio)} a ${formatear(fin)}`, valor: `${formatear(inicio)} a ${formatear(fin)}` };
  const segundaInicio = horaInicio === horaFin ? horaInicio % 12 || 12 : (horaInicio === 12 ? 12 : (horaInicio % 12) + 12);
  const segundaPeriodo = horaInicio === horaFin ? "a. m." : "p. m.";
  const finMadrugada = horaFin % 12 || 12;
  const segunda = {
    etiqueta: `${segundaInicio}:00 ${segundaPeriodo} a ${finMadrugada}:00 a. m. del día siguiente`,
    valor: `${segundaInicio}:00 ${segundaPeriodo} a ${finMadrugada}:00 a. m. del día siguiente`,
  };
  return [primera, segunda];
}

export function analizarHorario(texto) {
  const valor = String(texto || "").trim();
  if (!valor || esHorarioNoAtiende(valor)) return { tipo: "correcto", sugerencias: [] };
  if (formatoDiaSiguienteExplicito(valor)) return { tipo: "correcto", sugerencias: [] };

  const rangos = convertirRangosHorario(valor);
  const segmentos = normalizarHorarioVerbal(valor)
    .replace(/[–—]/g, "-")
    .split(/\s*,\s*|\s*;\s*|\s+y\s+/i)
    .map((segmento) => segmento.trim().replace(/^(?:de|desde)\s+(?=\d)/i, ""));
  const partesSinPeriodo = segmentos.length === 1
    ? segmentos[0].match(/^\s*(\d{1,2})(?::\d{2})?\s*(?:-|a)\s*(\d{1,2})(?::\d{2})?\s*$/i)
    : null;
  const ambiguo = partesSinPeriodo
    && !/\b(?:am|pm|a\.?\s*m\.?|p\.?\s*m\.?)\b/i.test(valor)
    && Number(partesSinPeriodo[1]) <= 12
    && Number(partesSinPeriodo[2]) <= 12
    && Number(partesSinPeriodo[2]) <= Number(partesSinPeriodo[1]);
  if (ambiguo) return { tipo: "ambiguo", sugerencias: alternativasRangoAmbiguo(valor, rangos?.[0]) };
  if (rangos) {
    const horasTexto = segmentos.flatMap((segmento) => [...segmento.matchAll(/\b(\d{1,2})(?::\d{2})?\b/g)].map(([, hora]) => Number(hora)));
    const soloHorasDoce = horasTexto.length > 0 && horasTexto.every((hora) => hora <= 12);
    const tieneHoraSinPeriodo = segmentos.some((segmento) => {
      let partes = segmento.match(/^(.+?)\s*(?:-|–|—)\s*(.+)$/i);
      if (!partes) partes = segmento.match(/^(.+?)\s+a\s+(.+)$/i);
      if (!partes) return false;
      return partes.slice(1).some((parte) => {
        const hora = parsearHora(parte);
        return Boolean(hora && !hora.periodo && hora.hora <= 12);
      });
    });
    if (soloHorasDoce && tieneHoraSinPeriodo) return { tipo: "sugerencia", sugerencias: sugerenciaProbableRango(rangos) };
    return { tipo: "correcto", sugerencias: [] };
  }
  const sugerenciasNocturnas = sugerenciaRangoNocturno(valor);
  if (sugerenciasNocturnas.length) return { tipo: "ambiguo", sugerencias: sugerenciasNocturnas };
  if (horarioDescriptivoInterpretable(valor)) return { tipo: "correcto", sugerencias: [] };
  return { tipo: "no_interpretable", sugerencias: formatoRangoDecimal(valor), ejemplos: EJEMPLOS_HORARIO_ADMIN };
}

export function horarioEsAmbiguo(texto) {
  return analizarHorario(texto).tipo === "ambiguo";
}

export function formatearHorarioVisible(texto) {
  const original = String(texto || "").trim();
  if (!original || analizarHorario(original).tipo === "ambiguo") return original;
  const rangos = convertirRangosHorario(original);
  if (!rangos) return original;
  return rangos.map(([inicio, fin]) => `${formatearHora12(Number(inicio.slice(0, 2)) * 60 + Number(inicio.slice(3)))} a ${formatearHora12(Number(fin.slice(0, 2)) * 60 + Number(fin.slice(3)))}`).join(" y ");
}

export function normalizarTextoHorario(texto) {
  const valor = String(texto || "").trim();
  if (!valor) return "";
  if (esHorarioNoAtiende(valor)) return "No atiende";
  return valor;
}

export function advertenciasHorario(formulario = {}) {
  if (atencionSoloWhatsApp(formulario.tipoAtencion) || !horarioFijo(formulario)) return [];
  const campos = [];
  const diasDescanso = normalizarEspecialidades(formulario.diasDescanso);
  const trabajaEntreSemana = formulario.descansaSemana !== "Descansa determinados días" || diasDescanso.length < 5;
  if (trabajaEntreSemana && String(formulario.lunesViernes || "").trim()) campos.push(["lunesViernes", "lunes a viernes"]);
  for (const [estado, campo, etiqueta] of [["atiendeSabado", "sabado", "sábado"], ["atiendeDomingo", "domingo", "domingo"], ["festivos", "horarioFestivos", "festivos"]]) {
    if (formulario[estado] === "Atiende" && String(formulario[campo] || "").trim()) campos.push([campo, etiqueta]);
  }
  return campos.flatMap(([campo, etiqueta]) => {
    const actual = String(formulario[campo] || "").trim();
    const analisis = analizarHorario(actual);
    const pendienteConfirmacion = formulario.horariosCorreccionPendienteAdmin?.[campo] === true;
    if (analisis.tipo === "correcto" && !pendienteConfirmacion) return [];
    const original = String(formulario.horariosOriginalesAdmin?.[campo]
      ?? formulario.horariosReferenciaAdmin?.[campo]
      ?? actual).trim();
    const tipo = pendienteConfirmacion ? "confirmar" : analisis.tipo;
    return [{
      campo,
      etiqueta,
      original,
      actual,
      tipo,
      sugerencias: analisis.sugerencias,
      ejemplos: analisis.ejemplos || [],
      mensaje: pendienteConfirmacion
        ? `Has escrito una modificación para ${etiqueta}. Revisa el texto propuesto y confirma que corresponde al horario real.`
        : analisis.tipo === "ambiguo"
          ? `El horario de ${etiqueta} admite más de una interpretación. La administración debe elegir la que corresponda a la realidad.`
          : analisis.tipo === "sugerencia"
            ? `Lectura probable para ${etiqueta}. Comprueba que coincida con el horario real; la sugerencia no se aplicará sin confirmación.`
          : `No se puede interpretar el horario de ${etiqueta}. El formato o las horas no permiten deducir un rango con seguridad.`,
    }];
  });
}

export function erroresHorarioParaAprobar(formulario = {}) {
  if (!horarioFijo(formulario)) return {};
  return Object.fromEntries(advertenciasHorario(formulario).filter((aviso) => ["ambiguo", "no_interpretable"].includes(aviso.tipo)).map((aviso) => [
    aviso.campo,
    aviso.tipo === "ambiguo"
      ? `El horario de ${aviso.etiqueta} admite más de una interpretación. Corrígelo antes de aprobar.`
      : `No se puede interpretar el horario de ${aviso.etiqueta}. Corrígelo antes de aprobar; el texto original se conserva hasta que lo edites.`,
  ]));
}

export function marcarCorreccionHorarioAdmin(formulario = {}, campo, texto) {
  const referencias = { ...(formulario.horariosReferenciaAdmin || {}) };
  if (!Object.hasOwn(referencias, campo)) referencias[campo] = String(formulario[campo] || "");
  const original = referencias[campo];
  const originalRequiereRevision = analizarHorario(original).tipo !== "correcto";
  const cambioRequiereConfirmacion = originalRequiereRevision && String(texto ?? "") !== original;
  return {
    ...formulario,
    [campo]: texto,
    horariosReferenciaAdmin: referencias,
    horariosCorreccionPendienteAdmin: { ...(formulario.horariosCorreccionPendienteAdmin || {}), [campo]: cambioRequiereConfirmacion },
  };
}

export function confirmarCorreccionHorarioAdmin(formulario = {}, campo, texto) {
  const originales = { ...(formulario.horariosOriginalesAdmin || {}) };
  if (!Object.hasOwn(originales, campo)) {
    originales[campo] = String(formulario.horariosReferenciaAdmin?.[campo] ?? formulario[campo] ?? "");
  }
  return {
    ...formulario,
    [campo]: texto,
    horariosOriginalesAdmin: originales,
    horariosCorreccionPendienteAdmin: { ...(formulario.horariosCorreccionPendienteAdmin || {}), [campo]: false },
  };
}

export function correccionesHorarioPendientesConfirmacion(formulario = {}) {
  if (!horarioFijo(formulario)) return [];
  return Object.entries(formulario.horariosCorreccionPendienteAdmin || {})
    .filter(([, pendiente]) => pendiente === true)
    .map(([campo]) => campo);
}

export function validarFormularioNegocio(formulario = {}, catalogo = SUBCATEGORIAS, opciones = {}) {
  const errores = {};
  const requerido = (campo, mensaje) => {
    if (!String(formulario[campo] || "").trim()) errores[campo] = mensaje;
  };

  requerido("responsable", "Escribe el nombre del propietario o responsable.");
  requerido("descripcion", "Describe los productos o servicios ofrecidos.");
  requerido("barrio", "Escribe el barrio.");
  const categoriaPersonalizada = formulario.grupo === CATEGORIA_PERSONALIZADA;
  if (categoriaPersonalizada && opciones.permitirCategoriaPersonalizada) {
    requerido("actividadPersonalizada", "Escribe cuál es tu oficio o actividad.");
  } else {
    if (!Object.hasOwn(catalogo, formulario.grupo)) {
      errores.grupo = "Selecciona una categoría válida del catálogo para aprobar la inscripción.";
    }

    const especialidades = normalizarEspecialidades(formulario.especialidades);
    const especialidadesValidas = catalogo[formulario.grupo] || [];
    if (!especialidades.length) {
      errores.especialidades = "Selecciona al menos una especialidad.";
    } else if (especialidades.some((item) => !especialidadesValidas.includes(item))) {
      errores.especialidades = "Hay una especialidad que no corresponde a esta categoría. Selecciónala nuevamente.";
    }
    if (especialidades.some(esEspecialidadOtros) && !String(formulario.otroEspecialidad || "").trim()) {
      errores.otroEspecialidad = "Describe el oficio o servicio que ofreces en «Otros».";
    }
  }

  const digitos = String(formulario.telefono || "").replace(/\D/g, "");
  const celular = digitos.startsWith("57") ? digitos.slice(2) : digitos;
  if (!/^3\d{9}$/.test(celular)) {
    errores.telefono = "Ingresa un celular válido de 10 dígitos (o +57 seguido de los 10 dígitos).";
  }

  if (!["Domicilio", "Local", "Local y domicilio", "Solo WhatsApp", "Domicilio y WhatsApp", "Local y WhatsApp", "Local, domicilio y WhatsApp"].includes(formulario.tipoAtencion)) {
    errores.tipoAtencion = "Selecciona un tipo de atención válido.";
  }
  if (requiereDireccionLocal(formulario.tipoAtencion) && !String(formulario.direccion || "").trim()) {
    errores.direccion = "La dirección es obligatoria para atención en local.";
  }

  if (!atencionSoloWhatsApp(formulario.tipoAtencion) && horarioFijo(formulario)) {
  const diasDescanso = normalizarEspecialidades(formulario.diasDescanso);
  const descansa = formulario.descansaSemana || "No descansa";
  if (!["No descansa", "Descansa determinados días"].includes(descansa)) {
    errores.descansaSemana = "Selecciona una opción de días de descanso.";
  }
  if (descansa === "Descansa determinados días" && diasDescanso.length === 0) {
    errores.diasDescanso = "Selecciona uno o varios días de descanso.";
  }
  if (diasDescanso.some((dia) => !["lunes", "martes", "miercoles", "jueves", "viernes"].includes(dia))) {
    errores.diasDescanso = "Hay un día de descanso que no corresponde a lunes a viernes.";
  }
  const trabajaEntreSemana = descansa !== "Descansa determinados días" || diasDescanso.length < 5;
  if (trabajaEntreSemana && (!String(formulario.lunesViernes || "").trim() || esHorarioNoAtiende(formulario.lunesViernes))) {
    errores.lunesViernes = "Escribe el horario de los días laborables de lunes a viernes.";
  }

  [["atiendeSabado", "sabado", "sábado"], ["atiendeDomingo", "domingo", "domingo"], ["festivos", "horarioFestivos", "festivos"]]
    .forEach(([campoEstado, campoHorario, etiqueta]) => {
      const atiende = formulario[campoEstado] === "Atiende";
      if (!["Atiende", "No atiende"].includes(formulario[campoEstado] || "No atiende")) {
        errores[campoEstado] = `Selecciona si atiende ${etiqueta}.`;
      }
      if (atiende && (!String(formulario[campoHorario] || "").trim() || esHorarioNoAtiende(formulario[campoHorario]))) {
        errores[campoHorario] = `Escribe el horario de ${etiqueta}.`;
      }
    });
  }

  return errores;
}

function horarioNormalizado(texto) {
  const valor = String(texto || "").trim();
  if (!valor) return "";
  if (esHorarioNoAtiende(valor)) return "No atiende";
  return valor;
}

export function datosNegocioDesdeFormulario(formulario, fotoUrl = "") {
  const lunesViernes = convertirRangosHorario(formulario.lunesViernes);
  const diasDescanso = formulario.descansaSemana === "Descansa determinados días"
    ? normalizarEspecialidades(formulario.diasDescanso)
    : [];
  const trabajaEntreSemana = diasDescanso.length < 5;
  const atiendeSabado = formulario.atiendeSabado === "Atiende";
  const atiendeDomingo = formulario.atiendeDomingo === "Atiende";
  const atiendeFestivos = formulario.festivos === "Atiende";
  const sabado = atiendeSabado ? convertirRangosHorario(formulario.sabado) : null;
  const domingo = atiendeDomingo ? convertirRangosHorario(formulario.domingo) : null;
  const horarioFestivos = atiendeFestivos ? convertirRangosHorario(formulario.horarioFestivos) : null;
  const festivos = atiendeFestivos
    ? { atiende: true, horario: horarioFestivos }
    : "No atiende";
  const horarioSemana = (dia) => diasDescanso.includes(dia) ? null : lunesViernes;

  return {
    nombre_negocio: String(formulario.nombreNegocio || "").trim(),
    responsable: String(formulario.responsable || "").trim(),
    grupo: String(formulario.grupo || "").trim(),
    especialidades: normalizarEspecialidades(formulario.especialidades).join(", "),
    otro_especialidad: String(formulario.otroEspecialidad || "").trim(),
    descripcion: String(formulario.descripcion || "").trim(),
    barrio: String(formulario.barrio || "").trim(),
    tipo_atencion: formulario.tipoAtencion || "Domicilio",
    direccion: requiereDireccionLocal(formulario.tipoAtencion) ? String(formulario.direccion || "").trim() : "",
    telefono: String(formulario.telefono || "").trim(),
    lunes_viernes: trabajaEntreSemana ? horarioNormalizado(formulario.lunesViernes) : "No atiende",
    sabado: atiendeSabado ? horarioNormalizado(formulario.sabado) : "No atiende",
    domingo: atiendeDomingo ? horarioNormalizado(formulario.domingo) : "No atiende",
    festivos: atiendeFestivos ? "Atiende" : "No atiende",
    horario_festivos: atiendeFestivos ? horarioNormalizado(formulario.horarioFestivos) : "No atiende",
    horario: {
      lunes: horarioSemana("lunes"),
      martes: horarioSemana("martes"),
      miercoles: horarioSemana("miercoles"),
      jueves: horarioSemana("jueves"),
      viernes: horarioSemana("viernes"),
      sabado,
      domingo,
      dias_descanso: diasDescanso,
      modalidad_atencion: modalidadHorario(formulario),
    },
    festivos_data: festivos,
    foto_url: fotoUrl || "",
  };
}

function textoHorarioGuardado(valor) {
  if (typeof valor === "string") return formatearHorarioVisible(valor);
  if (!Array.isArray(valor) || valor.length === 0) return "";
  if (valor.every((rango) => Array.isArray(rango) && rango.length >= 2)) {
    return valor.map(([inicio, fin]) => `${formatearHorarioVisible(`${inicio}-${fin}`)}`).join(" y ");
  }
  return "";
}

function estadoAtencion(valor, respaldo) {
  const dato = valor ?? respaldo;
  if (dato === "Atiende") return "Atiende";
  if (dato === "No atiende" || dato == null || dato === "") return "No atiende";
  if (Array.isArray(dato)) return dato.length ? "Atiende" : "No atiende";
  if (typeof dato === "object") return dato.atiende ? "Atiende" : "No atiende";
  return esHorarioNoAtiende(dato) ? "No atiende" : "Atiende";
}

export function formularioDesdeSolicitud(datos = {}) {
  const especialidadesGuardadas = normalizarEspecialidades(datos.especialidades);
  const horario = datos.horario || {};
  const dias = ["lunes", "martes", "miercoles", "jueves", "viernes"];
  const diasPorHorario = Object.fromEntries(dias.map((dia) => [dia, textoHorarioGuardado(horario[dia])]));
  const diasSemana = dias.map((dia) => diasPorHorario[dia]).filter(Boolean);
  const horarioEntreSemanaOriginal = datos.lunesViernes || datos.lunes_viernes || (new Set(diasSemana).size === 1 ? diasSemana[0] : "") || diasSemana[0] || "";
  const horarioEntreSemana = textoHorarioGuardado(horarioEntreSemanaOriginal);
  const descansosGuardados = normalizarEspecialidades(datos.diasDescanso || datos.dias_descanso || horario.dias_descanso);
  const descansosInferidos = descansosGuardados.length ? descansosGuardados : dias.filter((dia) => Object.hasOwn(horario, dia) && horario[dia] == null && diasSemana.length > 0);
  const horarioSemanaLegacy = new Set(diasSemana).size > 1 ? Object.fromEntries(dias.map((dia) => [dia, diasPorHorario[dia]]).filter(([, valor]) => valor)) : null;
  const sabado = textoHorarioGuardado(datos.sabado || horario.sabado);
  const domingo = textoHorarioGuardado(datos.domingo || horario.domingo);
  const festivosRaw = datos.festivos || datos.festivos_data;
  const horarioFestivosGuardado = textoHorarioGuardado(datos.horarioFestivos || datos.horario_festivos || (typeof festivosRaw === "object" ? festivosRaw?.horario : null));
  const atiendeFestivos = estadoAtencion(festivosRaw, datos.festivos_data);
  return {
    nombreNegocio: datos.nombreNegocio || datos.nombre_negocio || "",
    responsable: datos.responsable || "",
    grupo: datos.grupo || datos.categoria || "",
    actividadPersonalizada: datos.actividadPersonalizada || datos.actividad_personalizada || "",
    especialidades: especialidadesGuardadas.length ? especialidadesGuardadas : normalizarEspecialidades(datos.especialidad),
    otroEspecialidad: datos.otroEspecialidad || datos.otro_especialidad || "",
    descripcion: datos.descripcion || "",
    barrio: datos.barrio || "",
    tipoAtencion: datos.tipoAtencion || datos.tipo_atencion || "Domicilio",
    direccion: datos.direccion || "",
    telefono: telefonoDesdeNegocio(datos),
    modalidadHorario: datos.modalidadHorario || datos.modalidad_horario || horario.modalidad_atencion || "Horario fijo",
    lunesViernes: esHorarioNoAtiende(horarioEntreSemana) ? "" : horarioEntreSemana,
    descansaSemana: datos.descansaSemana || (descansosInferidos.length ? "Descansa determinados días" : "No descansa"),
    diasDescanso: descansosInferidos,
    horarioSemanaLegacy,
    atiendeSabado: estadoAtencion(sabado),
    sabado: estadoAtencion(sabado) === "Atiende" ? sabado : "",
    atiendeDomingo: estadoAtencion(domingo),
    domingo: estadoAtencion(domingo) === "Atiende" ? domingo : "",
    festivos: atiendeFestivos,
    horarioFestivos: atiendeFestivos === "Atiende" ? horarioFestivosGuardado : "",
    foto: datos.foto || "",
    fotoNombre: datos.fotoNombre || "",
    horariosOriginalesAdmin: datos.horarios_originales_admin || {},
  };
}

export function combinarDatosCorregidosSolicitud(datosOriginales = {}, formulario = {}, camposModificados = []) {
  const datos = { ...datosOriginales };
  for (const campo of camposModificados) {
    if (campo === "horariosOriginalesAdmin") datos.horarios_originales_admin = formulario.horariosOriginalesAdmin || {};
    else datos[campo] = formulario[campo];
  }
  return datos;
}
