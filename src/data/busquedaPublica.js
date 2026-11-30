export function normalizarBusqueda(texto) {
  return String(texto || "")
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function esOtros(nombre) {
  return ["otro", "otros", "otra", "otras"].includes(normalizarBusqueda(nombre));
}

function especialidadesFicha(negocio) {
  const valor = negocio.especialidades ?? negocio.especialidad ?? "";
  return (Array.isArray(valor) ? valor : String(valor).split(","))
    .map((nombre) => String(nombre || "").trim())
    .filter(Boolean);
}

export function contarNegociosPorEspecialidad(negocios = [], especialidades = []) {
  const conteos = new Map();
  const publicados = negocios.filter((negocio) => {
    const estado = negocio.estadoPublicacion ?? negocio.estado_publicacion;
    return (!estado || normalizarBusqueda(estado) === "aprobado") && negocio.visiblePublicamente !== false && negocio.visible_publicamente !== false;
  });

  for (const especialidad of especialidades) {
    const clave = normalizarBusqueda(especialidad);
    const cantidad = publicados.filter((negocio) => {
      if (esOtros(especialidad)) {
        return Boolean(String(negocio.otroEspecialidad ?? negocio.otro_especialidad ?? "").trim());
      }
      return especialidadesFicha(negocio).some((nombre) => normalizarBusqueda(nombre).includes(clave));
    }).length;
    conteos.set(especialidad, cantidad);
  }
  return conteos;
}

const equivalencias = [
  { expresiones: ["anciano", "ancianos", "tercera edad"], relacionadas: ["adulto mayor", "adultos mayores", "cuidado de adultos mayores", "acompanamiento de adultos mayores"] },
  { expresiones: ["adulto mayor", "adultos mayores"], relacionadas: ["anciano", "ancianos", "tercera edad", "cuidado de adultos mayores"] },
  { expresiones: ["cuidado de mayores", "cuidado al adulto mayor"], relacionadas: ["cuidado de adultos mayores", "acompanamiento de adultos mayores"] },
  { expresiones: ["domicilio", "a domicilio"], relacionadas: ["domicilios", "servicio a domicilio"] },
  { expresiones: ["medico", "medica"], relacionadas: ["medicina general"] },
];

function terminosRelacionados(texto) {
  const consulta = normalizarBusqueda(texto);
  return equivalencias
    .filter((grupo) => grupo.expresiones.some((expresion) => consulta === normalizarBusqueda(expresion) || consulta.includes(normalizarBusqueda(expresion))))
    .flatMap((grupo) => grupo.relacionadas)
    .map(normalizarBusqueda)
    .filter((termino) => termino && termino !== consulta);
}

function textoIndexado(negocio) {
  const especialidades = Array.isArray(negocio.especialidades)
    ? negocio.especialidades
    : String(negocio.especialidades || negocio.especialidad || "").split(",");
  return [
    negocio.nombre,
    negocio.nombreNegocio,
    negocio.nombre_negocio,
    negocio.responsable,
    negocio.grupo,
    negocio.categoria,
    ...especialidades,
    negocio.actividadPersonalizada,
    negocio.actividad_personalizada,
    negocio.otroEspecialidad,
    negocio.otro_especialidad,
    negocio.descripcion,
    negocio.barrio,
    negocio.tipoAtencion,
    negocio.tipo_atencion,
  ].filter(Boolean).map(normalizarBusqueda);
}

export function buscarNegociosPublicados(negocios, consulta) {
  const texto = normalizarBusqueda(consulta);
  if (!texto) return [];
  const relacionados = terminosRelacionados(texto);
  return (negocios || [])
    .map((negocio, ordenOriginal) => {
      const estado = negocio.estadoPublicacion ?? negocio.estado_publicacion;
      if ((estado && normalizarBusqueda(estado) !== "aprobado") || negocio.visiblePublicamente === false || negocio.visible_publicamente === false) return null;
      const campos = textoIndexado(negocio);
      const coincidenciaDirecta = campos.some((campo) => campo.includes(texto));
      const coincidenciaRelacionada = !coincidenciaDirecta && relacionados.some((termino) => campos.some((campo) => campo.includes(termino)));
      return { negocio, ordenOriginal, coincidenciaDirecta, coincidenciaRelacionada };
    })
    .filter((item) => item && (item.coincidenciaDirecta || item.coincidenciaRelacionada))
    .sort((a, b) => Number(b.coincidenciaDirecta) - Number(a.coincidenciaDirecta) || a.ordenOriginal - b.ordenOriginal)
    .map((item) => item.negocio);
}
