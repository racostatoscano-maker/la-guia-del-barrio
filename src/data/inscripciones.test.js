import test from "node:test";
import assert from "node:assert/strict";
import { analizarHorario, CATEGORIA_PERSONALIZADA, advertenciasHorario, combinarDatosCorregidosSolicitud, confirmarCorreccionHorarioAdmin, convertirRangosHorario, correccionesHorarioPendientesConfirmacion, datosNegocioDesdeFormulario, erroresHorarioParaAprobar, formatearHorarioVisible, horarioEsAmbiguo, marcarCorreccionHorarioAdmin, MODALIDADES_HORARIO, normalizarTextoHorario, textoModalidadHorario, validarFormularioNegocio } from "./inscripciones.js";
import { CATEGORIAS_NEGOCIO, esEspecialidadOtros, normalizarEspecialidades, opcionesEspecialidad, opcionesEspecialidadConGuardadas, SUBCATEGORIAS } from "./categorias.js";
import { formularioDesdeSolicitud } from "./inscripciones.js";
import { buscarNegocioDeInscripcion, combinarFormularioConFichaPublicada, construirPatchEdicionNegocio, especialidadesDesdeNegocio, resolverTelefonoParaGuardar, telefonoDesdeNegocio, telefonoTieneFormatoValido } from "./edicionNegocio.js";

test("convierte turnos de 24 horas y conserva domingos", () => {
  assert.deepEqual(convertirRangosHorario("08:00-12:00, 14:00-18:00"), [
    ["08:00", "12:00"],
    ["14:00", "18:00"],
  ]);
  assert.deepEqual(convertirRangosHorario("09:00-13:00"), [["09:00", "13:00"]]);
  assert.equal(convertirRangosHorario("No atiende"), null);
});

test("interpreta rangos escritos en formato habitual y en festivo", () => {
  assert.deepEqual(convertirRangosHorario("9 a 12 y 2 a 5"), [
    ["09:00", "12:00"],
    ["14:00", "17:00"],
  ]);
  assert.deepEqual(convertirRangosHorario("8:00 am-12:00 pm"), [["08:00", "12:00"]]);
  assert.deepEqual(convertirRangosHorario("8-2 PM"), [["08:00", "14:00"]]);
  assert.deepEqual(convertirRangosHorario("8 a 2 PM"), [["08:00", "14:00"]]);
  assert.deepEqual(convertirRangosHorario("08:00-12:00"), [["08:00", "12:00"]]);
  assert.deepEqual(convertirRangosHorario("8 a 12"), [["08:00", "12:00"]]);
  assert.deepEqual(convertirRangosHorario("6-4"), [["06:00", "16:00"]]);
  assert.deepEqual(convertirRangosHorario("6 am a 4 pm"), [["06:00", "16:00"]]);
  assert.deepEqual(convertirRangosHorario("6:00 a 16:00"), [["06:00", "16:00"]]);
  assert.deepEqual(convertirRangosHorario("6-16"), [["06:00", "16:00"]]);
  assert.equal(convertirRangosHorario("8-30"), null);
});

test("presenta rangos reconocidos siempre en formato de 12 horas", () => {
  assert.equal(formatearHorarioVisible("8-19"), "8:00 a. m. a 7:00 p. m.");
  assert.equal(formatearHorarioVisible("8 a 18"), "8:00 a. m. a 6:00 p. m.");
  assert.equal(formatearHorarioVisible("6 am a 4 pm"), "6:00 a. m. a 4:00 p. m.");
  assert.equal(formatearHorarioVisible("14:00 a 18:00"), "2:00 p. m. a 6:00 p. m.");
  assert.equal(formatearHorarioVisible("8:00 a 12:00 y 2:00 a 6:00"), "8:00 a. m. a 12:00 p. m. y 2:00 p. m. a 6:00 p. m.");
  assert.equal(formatearHorarioVisible("6-4"), "6-4", "la presentación no debe elegir una interpretación ambigua");
});

test("valida categoría y especialidades correspondientes, teléfono y dirección condicional", () => {
  const base = { responsable: "Ana", descripcion: "Servicio", barrio: "El Rocío", grupo: "ALIMENTOS Y BEBIDAS", especialidades: ["Panadería y pastelería"], telefono: "3001234567", tipoAtencion: "Domicilio", direccion: "", lunesViernes: "8 a 12", festivos: "No atiende" };
  assert.deepEqual(validarFormularioNegocio(base), {});
  assert.ok(validarFormularioNegocio({ ...base, grupo: "BELLEZA Y CUIDADO PERSONAL" }).especialidades);
  assert.ok(validarFormularioNegocio({ ...base, telefono: "123" }).telefono);
  assert.ok(validarFormularioNegocio({ ...base, tipoAtencion: "Local" }).direccion);
  assert.deepEqual(validarFormularioNegocio({ ...base, tipoAtencion: "Local", direccion: "Calle 1" }), {});
  assert.equal(validarFormularioNegocio({ ...base, lunesViernes: "mañana y tarde" }).lunesViernes, undefined);
});

test("acepta una categoría personalizada en el envío público y conserva la validación administrativa", () => {
  const formulario = {
    responsable: "Ana", descripcion: "Creo y administro contenido para redes sociales", barrio: "El Rocío",
    grupo: CATEGORIA_PERSONALIZADA, actividadPersonalizada: "Creación de contenido digital", especialidades: [],
    telefono: "3001234567", tipoAtencion: "Domicilio", lunesViernes: "8 a 12", festivos: "No atiende",
  };
  assert.deepEqual(validarFormularioNegocio(formulario, undefined, { permitirCategoriaPersonalizada: true }), {});
  assert.ok(validarFormularioNegocio(formulario).grupo, "la categoría no asignada no debe poder aprobarse");
  assert.ok(validarFormularioNegocio({ ...formulario, actividadPersonalizada: "" }, undefined, { permitirCategoriaPersonalizada: true }).actividadPersonalizada);
  const solicitud = { ...formulario, especialidades: [] };
  const reabierta = formularioDesdeSolicitud(solicitud);
  assert.equal(reabierta.actividadPersonalizada, "Creación de contenido digital");
  assert.equal(reabierta.descripcion, formulario.descripcion);
  assert.equal(reabierta.grupo, CATEGORIA_PERSONALIZADA);
});

test("guardar correcciones modifica solo datos y deja la solicitud pendiente", () => {
  const originales = { responsable: "Ana", telefono: "3001234567", descripcion: "Descripción original", grupo: "Profesionales" };
  const formulario = { responsable: "Ana María", telefono: "", descripcion: "Texto actualizado", grupo: "Profesionales" };
  const datosGuardados = combinarDatosCorregidosSolicitud(originales, formulario, ["responsable", "descripcion"]);
  assert.deepEqual(datosGuardados, { responsable: "Ana María", telefono: "3001234567", descripcion: "Texto actualizado", grupo: "Profesionales" });
  assert.equal(Object.hasOwn(datosGuardados, "estado"), false);
});

test("solo advierte en administración sobre horarios ambiguos o no interpretables", () => {
  const base = {
    responsable: "Ana", descripcion: "Servicio", barrio: "El Rocío", grupo: "ALIMENTOS Y BEBIDAS", especialidades: ["Panadería y pastelería"],
    telefono: "3001234567", tipoAtencion: "Domicilio", lunesViernes: "De 8 de la mañana a 5 de la tarde",
    atiendeSabado: "Atiende", sabado: "Con cita previa", atiendeDomingo: "No atiende", festivos: "No atiende",
  };
  assert.deepEqual(validarFormularioNegocio(base, undefined, { permitirHorarioLibre: true }), {});
  assert.equal(validarFormularioNegocio(base).lunesViernes, undefined);
  for (const texto of ["6-4", "8 a 12 y 2 a 6", "De 8 de la mañana a 5 de la tarde.", "Todo el día", "Con cita previa"]) {
    assert.equal(validarFormularioNegocio({ ...base, lunesViernes: texto }, undefined, { permitirHorarioLibre: true }).lunesViernes, undefined, texto);
  }
  assert.equal(normalizarTextoHorario("6 am a 4 pm"), "6 am a 4 pm");
  assert.equal(normalizarTextoHorario("Todo el día"), "Todo el día");
  for (const texto of ["8-19", "8 a 18", "8am a 6pm", "8:00 a 12:00 y 2:00 a 6:00", "6 am a 4 pm", "8:00 a 16:00"]) {
    const analisis = analizarHorario(texto);
    const avisos = advertenciasHorario({ ...base, lunesViernes: texto, sabado: "No atiende" });
    if (texto === "8:00 a 12:00 y 2:00 a 6:00") {
      assert.equal(analisis.tipo, "sugerencia", texto);
      assert.equal(avisos[0].tipo, "sugerencia", texto);
      assert.equal(erroresHorarioParaAprobar({ ...base, lunesViernes: texto, sabado: "No atiende" }).lunesViernes, undefined);
    } else {
      assert.deepEqual(avisos, [], texto);
      assert.equal(analisis.tipo, "correcto", texto);
    }
  }
  const ambiguedad = advertenciasHorario({ ...base, lunesViernes: "6-4", sabado: "No atiende" });
  assert.equal(ambiguedad.length, 1);
  assert.equal(ambiguedad[0].tipo, "ambiguo");
  assert.equal(ambiguedad[0].original, "6-4");
  assert.equal(ambiguedad[0].sugerencias.length, 2);
  const noInterpretable = advertenciasHorario({ ...base, lunesViernes: "8.00-12.00", sabado: "No atiende" });
  assert.equal(noInterpretable[0].tipo, "no_interpretable");
  assert.equal(noInterpretable[0].original, "8.00-12.00");
  assert.equal(noInterpretable[0].sugerencias[0].valor, "8:00 a 12:00");
  const horarioQueBloquea = erroresHorarioParaAprobar({ ...base, lunesViernes: "8 a 8", sabado: "No atiende" });
  assert.match(horarioQueBloquea.lunesViernes, /más de una interpretación/);
  assert.equal(erroresHorarioParaAprobar({ ...base, lunesViernes: "8 a 18", sabado: "No atiende" }).lunesViernes, undefined);
  assert.match(erroresHorarioParaAprobar({ ...base, lunesViernes: "6-4", sabado: "No atiende" }).lunesViernes, /más de una interpretación/);
  for (const texto of ["Todo el día", "Con cita previa", "De 8 de la mañana a 5 de la tarde."]) {
    assert.deepEqual(advertenciasHorario({ ...base, lunesViernes: texto, sabado: "No atiende" }), [], texto);
    assert.equal(analizarHorario(texto).tipo, "correcto", texto);
  }
  assert.equal(horarioEsAmbiguo("6-4"), true);
  assert.equal(horarioEsAmbiguo("6 am a 4 pm"), false);
});

test("la especialidad elegida se conserva exactamente en el envío y al abrir la solicitud en administración", () => {
  const seleccion = {
    responsable: "Persona de prueba", descripcion: "Servicio artístico", barrio: "El Rocío",
    grupo: "ARTE Y CULTURA", especialidades: ["Pintura decorativa"],
    telefono: "3001234567", tipoAtencion: "Solo WhatsApp",
  };
  const payload = { ...seleccion, especialidades: normalizarEspecialidades(seleccion.especialidades) };
  const formularioAdmin = formularioDesdeSolicitud(payload);
  assert.deepEqual(payload.especialidades, ["Pintura decorativa"]);
  assert.deepEqual(formularioAdmin.especialidades, ["Pintura decorativa"]);
  assert.equal(formularioAdmin.grupo, "ARTE Y CULTURA");
});

test("la solicitud consultada en Supabase se muestra en administración tal como fue guardada", () => {
  const filaSinDatosPersonales = {
    grupo: "ARTE Y CULTURA", especialidades: ["Música en vivo"], lunesViernes: "8 a 8",
    tipoAtencion: "Domicilio", descansaSemana: "No descansa", atiendeSabado: "No atiende",
    atiendeDomingo: "No atiende", festivos: "No atiende",
  };
  const formularioAdmin = formularioDesdeSolicitud(filaSinDatosPersonales);
  assert.deepEqual(formularioAdmin.especialidades, ["Música en vivo"]);
  assert.equal(formularioAdmin.lunesViernes, "8 a 8");
  assert.match(erroresHorarioParaAprobar(formularioAdmin).lunesViernes, /más de una interpretación/);
});

test("administración ofrece alternativas explícitas para el rango ambiguo 8 a 8", () => {
  const analisis = analizarHorario("8 a 8");
  assert.equal(analisis.tipo, "ambiguo");
  assert.deepEqual(analisis.sugerencias.map((item) => item.etiqueta), [
    "8:00 a. m. a 8:00 p. m.",
    "8:00 a. m. a 8:00 a. m. del día siguiente",
  ]);
  assert.equal(analizarHorario(analisis.sugerencias[0].valor).tipo, "correcto");
  assert.equal(analizarHorario(analisis.sugerencias[1].valor).tipo, "correcto");
});

test("administración propone lecturas de 12 horas para rangos habituales y conserva el texto original", () => {
  const casos = [
    ["De 9 a 12", [["09:00", "12:00"]]],
    ["9 a 12", [["09:00", "12:00"]]],
    ["8-12", [["08:00", "12:00"]]],
    ["8:00 a 12:00", [["08:00", "12:00"]]],
    ["De 8 a 12 y de 2 a 6", [["08:00", "12:00"], ["14:00", "18:00"]]],
    ["8 am a 5 pm", [["08:00", "17:00"]]],
    ["8 de la mañana a 5 de la tarde", [["08:00", "17:00"]]],
    ["10 pm a 6 am", null],
    ["De 8 de la noche a 5 de la mañana", null],
  ];
  for (const [texto, rangos] of casos) {
    assert.deepEqual(convertirRangosHorario(texto), rangos, texto);
    const analisis = analizarHorario(texto);
    if (rangos) {
      const horasEscritas = [...texto.matchAll(/\b(\d{1,2})(?::\d{2})?\b/g)].map(([, hora]) => Number(hora));
      const tienePeriodo = /\d{1,2}\s*(?:am|pm|a\.?\s*m\.?|p\.?\s*m\.?)/i.test(texto) || /de la (?:mañana|tarde|noche)/i.test(texto);
      const requiereSugerencia = !tienePeriodo && horasEscritas.length > 0 && horasEscritas.every((hora) => hora <= 12);
      assert.equal(analisis.tipo, requiereSugerencia ? "sugerencia" : "correcto", texto);
      if (requiereSugerencia) {
        assert.match(analisis.sugerencias[0].etiqueta, /a\. m\.|p\. m\./, texto);
        const aviso = advertenciasHorario({ lunesViernes: texto, descansaSemana: "No descansa" })[0];
        assert.equal(aviso.tipo, "sugerencia", texto);
        assert.equal(aviso.original, texto, "el texto original debe quedar visible como referencia");
        assert.equal(erroresHorarioParaAprobar({ lunesViernes: texto, descansaSemana: "No descansa" }).lunesViernes, undefined, "una sugerencia probable no debe bloquear el horario que ya es interpretable");
      } else {
        assert.deepEqual(advertenciasHorario({ lunesViernes: texto, descansaSemana: "No descansa" }), [], texto);
      }
      assert.equal(analizarHorario(analisis.sugerencias?.[0]?.valor || texto).tipo, "correcto", texto);
    } else {
      assert.equal(analisis.tipo, "ambiguo", texto);
      assert.match(analisis.sugerencias[0].etiqueta, /a\. m\.|p\. m\./, texto);
      assert.equal(analizarHorario(analisis.sugerencias[0].valor).tipo, "correcto", texto);
    }
  }
  assert.equal(formatearHorarioVisible("De 8 de la mañana a 5 de la tarde"), "8:00 a. m. a 5:00 p. m.");
  assert.equal(formatearHorarioVisible("De 8 a 12 y de 2 a 6"), "8:00 a. m. a 12:00 p. m. y 2:00 p. m. a 6:00 p. m.");
});

test("horario nocturno sugiere el día siguiente y texto ilegible ofrece ejemplos sin inventar horas", () => {
  const nocturno = analizarHorario("10 p. m. a 6 a. m.");
  assert.equal(nocturno.tipo, "ambiguo");
  assert.deepEqual(nocturno.sugerencias.map((opcion) => opcion.etiqueta), ["10:00 p. m. a 6:00 a. m. del día siguiente"]);

  const irreconocible = analizarHorario("cuando llegue el cliente");
  assert.equal(irreconocible.tipo, "no_interpretable");
  assert.deepEqual(irreconocible.sugerencias, []);
  assert.ok(irreconocible.ejemplos.some((ejemplo) => ejemplo.includes("8:00 a. m.")));
  const formulario = { lunesViernes: "cuando llegue el cliente", descansaSemana: "No descansa" };
  const aviso = advertenciasHorario(formulario)[0];
  assert.equal(aviso.original, "cuando llegue el cliente");
  assert.deepEqual(aviso.ejemplos, irreconocible.ejemplos);
});

test("administración revisa lunes a viernes, sábado, domingo y festivos sin elegir correcciones", () => {
  const formulario = {
    tipoAtencion: "Domicilio", descansaSemana: "No descansa", lunesViernes: "8 a 8",
    atiendeSabado: "Atiende", sabado: "horario desconocido",
    atiendeDomingo: "Atiende", domingo: "9-3", festivos: "Atiende", horarioFestivos: "11 a 11",
  };
  const avisos = advertenciasHorario(formulario);
  assert.deepEqual(avisos.map((aviso) => aviso.campo), ["lunesViernes", "sabado", "domingo", "horarioFestivos"]);
  assert.equal(avisos[0].original, "8 a 8");
  assert.equal(avisos[0].actual, "8 a 8");
  assert.equal(avisos[0].tipo, "ambiguo");
  assert.deepEqual(formulario, {
    tipoAtencion: "Domicilio", descansaSemana: "No descansa", lunesViernes: "8 a 8",
    atiendeSabado: "Atiende", sabado: "horario desconocido",
    atiendeDomingo: "Atiende", domingo: "9-3", festivos: "Atiende", horarioFestivos: "11 a 11",
  }, "analizar horarios no debe mutar lo que escribió la persona");
  assert.ok(erroresHorarioParaAprobar(formulario).lunesViernes);
  assert.ok(erroresHorarioParaAprobar(formulario).sabado);
  assert.ok(erroresHorarioParaAprobar(formulario).domingo);
  assert.ok(erroresHorarioParaAprobar(formulario).horarioFestivos);
});

test("los formatos habituales solicitados se interpretan sin bloquear horarios válidos", () => {
  const casos = [
    ["8 - 12 y 2 - 6 pm", [["08:00", "12:00"], ["14:00", "18:00"]], "sugerencia"],
    ["8 a 12 y 2 a 6 pm", [["08:00", "12:00"], ["14:00", "18:00"]], "sugerencia"],
    ["9 a 1 pm", [["09:00", "13:00"]], "sugerencia"],
    ["8:00 a. m. a 12:00 p. m. y 2:00 p. m. a 6:00 p. m.", [["08:00", "12:00"], ["14:00", "18:00"]], "correcto"],
    ["8-12", [["08:00", "12:00"]], "sugerencia"],
    ["De 9 a 12", [["09:00", "12:00"]], "sugerencia"],
  ];
  for (const [texto, rangos, tipo] of casos) {
    assert.deepEqual(convertirRangosHorario(texto), rangos, texto);
    const analisis = analizarHorario(texto);
    assert.equal(analisis.tipo, tipo, texto);
    if (tipo === "sugerencia") assert.match(analisis.sugerencias[0].etiqueta, /a\. m\.|p\. m\./, texto);
    const formulario = { lunesViernes: texto, descansaSemana: "No descansa", atiendeSabado: "Atiende", sabado: texto, atiendeDomingo: "Atiende", domingo: texto, festivos: "Atiende", horarioFestivos: texto };
    assert.deepEqual(erroresHorarioParaAprobar(formulario), {}, `no debe bloquear ${texto} en ninguno de los cuatro períodos`);
    assert.deepEqual(advertenciasHorario(formulario).map((aviso) => aviso.campo), tipo === "sugerencia" ? ["lunesViernes", "sabado", "domingo", "horarioFestivos"] : [], texto);
  }
});

test("una corrección de horario existente requiere confirmación, pero editar un horario válido no", () => {
  const originalAmbiguo = { lunesViernes: "8 a 8", horariosReferenciaAdmin: { lunesViernes: "8 a 8" } };
  const corregido = marcarCorreccionHorarioAdmin(originalAmbiguo, "lunesViernes", "8:00 a. m. a 8:00 p. m.");
  assert.deepEqual(correccionesHorarioPendientesConfirmacion(corregido), ["lunesViernes"]);
  assert.deepEqual(erroresHorarioParaAprobar(corregido), {});
  assert.equal(originalAmbiguo.lunesViernes, "8 a 8");
  assert.deepEqual(correccionesHorarioPendientesConfirmacion(confirmarCorreccionHorarioAdmin(corregido, "lunesViernes", corregido.lunesViernes)), []);

  const originalValido = { lunesViernes: "8:00 a. m. a 5:00 p. m.", horariosReferenciaAdmin: { lunesViernes: "8:00 a. m. a 5:00 p. m." } };
  const edicionNormal = marcarCorreccionHorarioAdmin(originalValido, "lunesViernes", "9:00 a. m. a 6:00 p. m.");
  assert.deepEqual(correccionesHorarioPendientesConfirmacion(edicionNormal), []);
  assert.deepEqual(erroresHorarioParaAprobar(edicionNormal), {});
});

test("modalidades administrativas flexibles omiten horarios y se guardan sin borrar los originales", () => {
  assert.deepEqual(MODALIDADES_HORARIO, ["Horario fijo", "Atención con cita previa", "Horario flexible"]);
  const base = {
    responsable: "Ana", descripcion: "Servicio", barrio: "El Rocío", grupo: "ALIMENTOS Y BEBIDAS",
    especialidades: ["Panadería y pastelería"], telefono: "3001234567", tipoAtencion: "Domicilio",
    lunesViernes: "", atiendeSabado: "No atiende", sabado: "", atiendeDomingo: "No atiende", domingo: "", festivos: "No atiende", horarioFestivos: "",
  };
  assert.ok(validarFormularioNegocio({ ...base, modalidadHorario: "Horario fijo" }).lunesViernes);
  for (const modalidad of ["Atención con cita previa", "Horario flexible"]) {
    const formulario = { ...base, modalidadHorario: modalidad, horario: { lunes: [["08:00", "12:00"]], sabado: [["09:00", "13:00"]] } };
    assert.deepEqual(validarFormularioNegocio(formulario), {}, modalidad);
    assert.deepEqual(erroresHorarioParaAprobar({ ...formulario, lunesViernes: "8 a 8" }), {}, modalidad);
    assert.deepEqual(advertenciasHorario({ ...formulario, lunesViernes: "8 a 8" }), [], modalidad);
    assert.equal(textoModalidadHorario(modalidad), modalidad === "Atención con cita previa" ? "Atención con cita previa. Consulta disponibilidad" : "Horario flexible. Consulta disponibilidad");
    const payload = datosNegocioDesdeFormulario(formulario);
    assert.equal(payload.horario.modalidad_atencion, modalidad);
    const reabierto = formularioDesdeSolicitud({ modalidadHorario: modalidad, horario: payload.horario });
    assert.equal(reabierto.modalidadHorario, modalidad);
    const scheduleOriginal = { lunes: [["07:00", "11:00"]], sabado: [["08:00", "12:00"]], dias_descanso: ["domingo"], notas_anteriores: "conservar" };
    const patch = construirPatchEdicionNegocio(payload, new Set(["modalidadHorario"]), scheduleOriginal);
    assert.deepEqual(patch.horario, { ...scheduleOriginal, modalidad_atencion: modalidad }, "cambiar la modalidad conserva los horarios guardados");
  }
  const alVolverAFijo = { ...base, modalidadHorario: "Horario fijo" };
  assert.ok(validarFormularioNegocio(alVolverAFijo).lunesViernes, "al volver a horario fijo se exige el horario de días laborables");
});

test("una corrección administrativa requiere confirmación y conserva la referencia original", () => {
  const original = { lunesViernes: "8 a 8", horariosReferenciaAdmin: { lunesViernes: "8 a 8" } };
  const propuesta = marcarCorreccionHorarioAdmin(original, "lunesViernes", "8:00 a. m. a 8:00 p. m.");
  assert.equal(original.lunesViernes, "8 a 8");
  assert.equal(propuesta.lunesViernes, "8:00 a. m. a 8:00 p. m.");
  assert.deepEqual(correccionesHorarioPendientesConfirmacion(propuesta), ["lunesViernes"]);
  assert.match(advertenciasHorario(propuesta)[0].mensaje, /confirma/i);

  const confirmada = confirmarCorreccionHorarioAdmin(propuesta, "lunesViernes", propuesta.lunesViernes);
  assert.equal(confirmada.horariosOriginalesAdmin.lunesViernes, "8 a 8");
  assert.deepEqual(correccionesHorarioPendientesConfirmacion(confirmada), []);
  assert.deepEqual(advertenciasHorario(confirmada), []);

  const persistida = combinarDatosCorregidosSolicitud({}, confirmada, ["lunesViernes", "horariosOriginalesAdmin"]);
  assert.equal(persistida.lunesViernes, "8:00 a. m. a 8:00 p. m.");
  assert.equal(persistida.horarios_originales_admin.lunesViernes, "8 a 8");
});

test("la confirmación conserva por separado el horario original de cada día revisable", () => {
  const campos = [
    ["lunesViernes", "lunes a viernes", "8 a 8", "8:00 a. m. a 8:00 p. m."],
    ["sabado", "sábado", "De 9 a 12", "9:00 a. m. a 12:00 p. m."],
    ["domingo", "domingo", "10 pm a 6 am", "10:00 p. m. a 6:00 a. m. del día siguiente"],
    ["horarioFestivos", "festivos", "ilegible", "8:00 a. m. a 12:00 p. m."],
  ];
  for (const [campo, , original, correccion] of campos) {
    const form = { [campo]: original, horariosReferenciaAdmin: { [campo]: original } };
    const editado = marcarCorreccionHorarioAdmin(form, campo, correccion);
    assert.equal(form[campo], original, campo);
    const confirmado = confirmarCorreccionHorarioAdmin(editado, campo, correccion);
    assert.equal(confirmado[campo], correccion, campo);
    assert.equal(confirmado.horariosOriginalesAdmin[campo], original, campo);
    assert.deepEqual(correccionesHorarioPendientesConfirmacion(confirmado), [], campo);
    const guardado = combinarDatosCorregidosSolicitud({}, confirmado, [campo, "horariosOriginalesAdmin"]);
    assert.equal(guardado.horarios_originales_admin[campo], original, campo);
    assert.equal(guardado[campo], correccion, campo);
  }
});

test("atención exclusivamente por WhatsApp no exige dirección ni horarios", () => {
  const sinHorarios = {
    responsable: "Ana", descripcion: "Asesorías por WhatsApp", barrio: "El Rocío", grupo: "PROFESIONALES Y SERVICIOS EMPRESARIALES",
    especialidades: ["Asesoría contable"], telefono: "3001234567", tipoAtencion: "Solo WhatsApp",
    direccion: "", lunesViernes: "", atiendeSabado: "No atiende", sabado: "", atiendeDomingo: "No atiende", domingo: "", festivos: "No atiende", horarioFestivos: "",
  };
  assert.deepEqual(validarFormularioNegocio(sinHorarios, undefined, { permitirHorarioLibre: true }), {});
  assert.ok(validarFormularioNegocio({ ...sinHorarios, tipoAtencion: "Local y WhatsApp" }, undefined, { permitirHorarioLibre: true }).direccion);
  assert.ok(validarFormularioNegocio({ ...sinHorarios, tipoAtencion: "Domicilio y WhatsApp" }, undefined, { permitirHorarioLibre: true }).lunesViernes);
});

  test("la dirección depende de que incluya Local y el barrio es obligatorio siempre", () => {
    const base = {
      responsable: "Ana", descripcion: "Servicio", barrio: "El Rocío", grupo: "Restaurantes",
      especialidades: ["Panadería"], telefono: "3001234567", direccion: "",
      lunesViernes: "8 a 12", atiendeSabado: "No atiende", sabado: "",
      atiendeDomingo: "No atiende", domingo: "", festivos: "No atiende", horarioFestivos: "",
    };
    const modalidades = [
      ["Domicilio", false], ["Local", true], ["Local y domicilio", true],
      ["Solo WhatsApp", false], ["Domicilio y WhatsApp", false],
      ["Local y WhatsApp", true], ["Local, domicilio y WhatsApp", true],
    ];

    for (const [tipoAtencion, exigeDireccion] of modalidades) {
      const sinDireccion = validarFormularioNegocio({ ...base, tipoAtencion });
      assert.equal(Boolean(sinDireccion.direccion), exigeDireccion, tipoAtencion);
      assert.ok(validarFormularioNegocio({ ...base, tipoAtencion, barrio: "" }).barrio, tipoAtencion);
    }
  });

test("catálogo definitivo tiene las 18 categorías y Otros al final de cada lista", () => {
  assert.equal(CATEGORIAS_NEGOCIO.length, 18);
  assert.deepEqual(CATEGORIAS_NEGOCIO, [...CATEGORIAS_NEGOCIO].sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" })));
  for (const categoria of CATEGORIAS_NEGOCIO) {
    const especialidades = SUBCATEGORIAS[categoria];
    assert.equal(especialidades.at(-1), "Otros", categoria);
    assert.equal(especialidades.filter(especialidad => especialidad === "Otros").length, 1, categoria);
  }
  assert.ok(SUBCATEGORIAS["CONFECCIÓN Y COSTURA"].includes("Confección de uniformes"));
  assert.ok(SUBCATEGORIAS["CONSTRUCCIÓN, INSTALACIONES Y MANTENIMIENTO"].includes("Electricidad residencial"));
  assert.ok(SUBCATEGORIAS["TECNOLOGÍA Y REPARACIONES"].includes("Reparación de celulares y tabletas"));
});

test("«Otros» exige descripción, la conserva en la inscripción y los valores antiguos siguen editables", () => {
  assert.equal(esEspecialidadOtros("Otros"), true);
  assert.equal(esEspecialidadOtros("Otro"), true);
  const base = {
    responsable: "Ana", descripcion: "Acompañamiento a citas médicas", barrio: "El Rocío",
    grupo: "SALUD Y CUIDADO DE PERSONAS", especialidades: ["Otros"], otroEspecialidad: "",
    telefono: "3001234567", tipoAtencion: "Solo WhatsApp", festivos: "No atiende",
  };
  assert.equal(validarFormularioNegocio(base).otroEspecialidad, "Describe el oficio o servicio que ofreces en «Otros».");
  const completo = { ...base, otroEspecialidad: "Acompañamiento de adultos mayores a citas médicas" };
  assert.equal(validarFormularioNegocio(completo).otroEspecialidad, undefined);
  assert.equal(datosNegocioDesdeFormulario(completo).otro_especialidad, completo.otroEspecialidad);
  assert.deepEqual(opcionesEspecialidadConGuardadas("SALUD Y CUIDADO DE PERSONAS", ["Odontología"]), [...SUBCATEGORIAS["SALUD Y CUIDADO DE PERSONAS"], "Odontología"]);
});

test("las fichas históricas conservan categoría y especialidades escritas fuera del nuevo catálogo", () => {
  const editado = formularioDesdeSolicitud({ grupo: "Profesionales", especialidades: "Odontología, Salud" });
  assert.equal(editado.grupo, "Profesionales");
  assert.deepEqual(editado.especialidades, ["Odontología", "Salud"]);
  assert.deepEqual(opcionesEspecialidadConGuardadas(editado.grupo, editado.especialidades), ["Odontología", "Salud"]);
  const guardado = datosNegocioDesdeFormulario({ ...editado, responsable: "Ana", descripcion: "Servicio", barrio: "El Rocío", telefono: "3001234567", tipoAtencion: "Domicilio", festivos: "No atiende" });
  assert.equal(guardado.grupo, "Profesionales");
  assert.equal(guardado.especialidades, "Odontología, Salud");
});

test("la solicitud pendiente conserva foto y nombre del archivo para revisión", () => {
  const formulario = formularioDesdeSolicitud({
    responsable: "Ana",
    barrio: "El Rocío",
    foto: "data:image/webp;base64,QUJD",
    fotoNombre: "fachada.jpg",
  });
  assert.equal(formulario.foto, "data:image/webp;base64,QUJD");
  assert.equal(formulario.fotoNombre, "fachada.jpg");
  const corregidos = combinarDatosCorregidosSolicitud(
    { foto: "foto-anterior", fotoNombre: "anterior.jpg" },
    { foto: "", fotoNombre: "" },
    new Set(["foto", "fotoNombre"]),
  );
  assert.equal(corregidos.foto, "");
  assert.equal(corregidos.fotoNombre, "");
});

test("reproduce edición de ficha publicada: conserva especialidades y WhatsApp original", () => {
  const ficha = {
    id: 42,
    nombre_negocio: "pruebs informaticas",
    grupo: "Profesionales",
    especialidades: [],
    especialidad: "Soporte técnico y reparación de computadores",
    telefono: "",
    celular: "+57 300 123 4567 ext. 9",
    horario: { lunes: [["08:00", "12:00"]], domingo: null },
  };

  const telefonoOriginal = telefonoDesdeNegocio(ficha);
  const especialidadesOriginales = especialidadesDesdeNegocio(ficha);
  assert.equal(telefonoOriginal, ficha.celular);
  assert.equal(telefonoTieneFormatoValido(telefonoOriginal), false);
  assert.deepEqual(especialidadesOriginales, ["Soporte técnico y reparación de computadores"]);

  const solicitudAbierta = formularioDesdeSolicitud({ nombreNegocio: ficha.nombre_negocio, grupo: "Profesionales", especialidades: [], telefono: "" });
  const fichaAbierta = formularioDesdeSolicitud(ficha);
  const formularioAbierto = combinarFormularioConFichaPublicada(solicitudAbierta, fichaAbierta);
  assert.deepEqual(formularioAbierto.especialidades, especialidadesOriginales);
  assert.equal(formularioAbierto.telefono, ficha.celular);

  const seleccionadas = [...formularioAbierto.especialidades, "Desarrollo de software"];
  const datosSerializados = {
    grupo: "Profesionales",
    especialidades: seleccionadas.join(", "),
    telefono: resolverTelefonoParaGuardar("", telefonoOriginal),
  };
  const patch = construirPatchEdicionNegocio(datosSerializados, new Set(["especialidades"]), ficha.horario);
  assert.deepEqual(patch, { especialidades: datosSerializados.especialidades });
  assert.deepEqual(construirPatchEdicionNegocio({ foto_url: "https://ejemplo.invalid/foto.webp" }, new Set(["foto"])), { foto_url: "https://ejemplo.invalid/foto.webp" });
  assert.equal(resolverTelefonoParaGuardar("", telefonoOriginal), ficha.celular);

  const fichaReabierta = { ...ficha, ...patch };
  const formularioReabierto = combinarFormularioConFichaPublicada(
    formularioDesdeSolicitud({ nombreNegocio: ficha.nombre_negocio, grupo: "Profesionales", especialidades: [], telefono: "" }),
    formularioDesdeSolicitud(fichaReabierta),
  );
  assert.deepEqual(formularioReabierto.especialidades, seleccionadas);
  assert.equal(formularioReabierto.telefono, ficha.celular);
  assert.equal(resolverTelefonoParaGuardar(ficha.celular, telefonoOriginal), ficha.celular);
  const solicitudAprobada = { negocio_id: 42, datos: { responsable: "Responsable de prueba", nombreNegocio: "pruebs informaticas", grupo: "Profesionales", telefono: ficha.celular } };
  const registroPublicado = { id: 42, responsable: "Responsable de prueba", nombre_negocio: "pruebs informaticas", grupo: "Profesionales", telefono: ficha.celular };
  assert.equal(buscarNegocioDeInscripcion(solicitudAprobada, [registroPublicado]).id, 42);
  assert.equal(buscarNegocioDeInscripcion({ datos: solicitudAprobada.datos }, [registroPublicado]), null);
  assert.equal(buscarNegocioDeInscripcion(solicitudAprobada, [registroPublicado, { ...registroPublicado, id: 43 }]).id, 42);
});

test("recupera horario de lunes a viernes guardado como intervalos en la ficha aprobada", () => {
  const formulario = formularioDesdeSolicitud({ grupo: "Profesionales", especialidades: ["Odontología"], horario: { lunes: [["08:00", "14:00"]] } });
  assert.equal(formulario.lunesViernes, "8:00 a. m. a 2:00 p. m.");
  assert.equal(validarFormularioNegocio({ ...formulario, responsable: "Ana", descripcion: "Servicio", barrio: "El Rocío", telefono: "3001234567", tipoAtencion: "Domicilio", festivos: "No atiende" }).lunesViernes, undefined);
});

test("no marca como error los cuatro formatos horarios habituales al editar una ficha", () => {
  const formularioBase = { grupo: "Profesionales", especialidades: ["Odontología"], responsable: "Ana", descripcion: "Servicio", barrio: "El Rocío", telefono: "3001234567", tipoAtencion: "Domicilio", festivos: "No atiende" };
  for (const lunesViernes of ["8-2 PM", "8 a 2 PM", "08:00-14:00", "8 a 12"]) {
    assert.equal(validarFormularioNegocio({ ...formularioBase, lunesViernes }).lunesViernes, undefined, lunesViernes);
  }
});

test("prepara columnas del negocio sin perder horario dominical o festivo", () => {
  const datos = datosNegocioDesdeFormulario({
    nombreNegocio: "Pan del Rocío",
    responsable: "Ana Pérez",
    grupo: "Restaurantes",
    especialidades: "Panadería",
    otroEspecialidad: "",
    descripcion: "Pan y pasteles",
    barrio: "El Rocío",
    tipoAtencion: "Local",
    direccion: "Calle 1",
    telefono: "3001234567",
    lunesViernes: "08:00-12:00",
    atiendeSabado: "Atiende",
    sabado: "08:00-13:00",
    atiendeDomingo: "Atiende",
    domingo: "09:00-12:00",
    festivos: "Atiende",
    horarioFestivos: "10:00-14:00",
  }, "https://ejemplo.invalid/foto.webp");

  assert.equal(datos.nombre_negocio, "Pan del Rocío");
  assert.deepEqual(datos.horario.domingo, [["09:00", "12:00"]]);
  assert.deepEqual(datos.festivos_data.horario, [["10:00", "14:00"]]);
  assert.equal(datos.foto_url, "https://ejemplo.invalid/foto.webp");
});

test("conserva horarios descriptivos interpretables y no bloquea aprobación", () => {
  const formulario = {
    nombreNegocio: "Servicio con cita", responsable: "Ana", grupo: "SALUD Y CUIDADO DE PERSONAS", especialidades: ["Psicología"],
    descripcion: "Atención con cita previa", barrio: "El Rocío", telefono: "3001234567", tipoAtencion: "Domicilio",
    lunesViernes: "Con cita previa", atiendeSabado: "Atiende", sabado: "Todo el día",
    atiendeDomingo: "No atiende", domingo: "", festivos: "No atiende", horarioFestivos: "",
  };
  assert.deepEqual(validarFormularioNegocio(formulario), {});
  const datos = datosNegocioDesdeFormulario(formulario);
  assert.equal(datos.lunes_viernes, "Con cita previa");
  assert.equal(datos.sabado, "Todo el día");
  assert.equal(datos.horario.sabado, null);
  assert.deepEqual(advertenciasHorario(formulario), []);
});

test("valida descanso entre semana y admite atención solo los fines de semana", () => {
  const base = {
    responsable: "Ana", descripcion: "Servicio", barrio: "El Rocío", grupo: "ALIMENTOS Y BEBIDAS",
    especialidades: ["Panadería y pastelería"], telefono: "3001234567", tipoAtencion: "Domicilio",
    descansaSemana: "Descansa determinados días", diasDescanso: ["lunes", "martes", "miercoles", "jueves", "viernes"],
    lunesViernes: "", atiendeSabado: "Atiende", sabado: "8 a 2 PM", atiendeDomingo: "Atiende", domingo: "9 a 1",
    festivos: "No atiende", horarioFestivos: "",
  };
  assert.deepEqual(validarFormularioNegocio(base), {});
  const datos = datosNegocioDesdeFormulario(base);
  assert.equal(datos.lunes_viernes, "No atiende");
  assert.deepEqual(datos.horario.dias_descanso, ["lunes", "martes", "miercoles", "jueves", "viernes"]);
  for (const dia of ["lunes", "martes", "miercoles", "jueves", "viernes"]) assert.equal(datos.horario[dia], null);
  assert.deepEqual(datos.horario.sabado, [["08:00", "14:00"]]);
  assert.deepEqual(datos.horario.domingo, [["09:00", "13:00"]]);
  assert.equal(datos.sabado, "8 a 2 PM");
  assert.equal(datos.domingo, "9 a 1");
});

test("guarda un día de descanso y no exige horario para los días cerrados", () => {
  const base = {
    responsable: "Ana", descripcion: "Servicio", barrio: "El Rocío", grupo: "ALIMENTOS Y BEBIDAS",
    especialidades: ["Panadería y pastelería"], telefono: "3001234567", tipoAtencion: "Domicilio",
    descansaSemana: "Descansa determinados días", diasDescanso: ["lunes"], lunesViernes: "8:00 a 12:00 y 2:00 a 6:00",
    atiendeSabado: "No atiende", sabado: "", atiendeDomingo: "No atiende", domingo: "",
    festivos: "No atiende", horarioFestivos: "",
  };
  assert.deepEqual(validarFormularioNegocio(base), {});
  const datos = datosNegocioDesdeFormulario(base);
  assert.equal(datos.horario.lunes, null);
  for (const dia of ["martes", "miercoles", "jueves", "viernes"]) assert.deepEqual(datos.horario[dia], [["08:00", "12:00"], ["14:00", "18:00"]]);
  assert.equal(datos.horario.sabado, null);
  assert.equal(datos.horario.domingo, null);
  assert.equal(datos.horario_festivos, "No atiende");
});

test("recupera descanso explícito y horarios antiguos por día sin descartar datos", () => {
  const nuevo = formularioDesdeSolicitud({ horario: { lunes: null, martes: [["08:00", "12:00"]], miercoles: [["08:00", "12:00"]], jueves: [["08:00", "12:00"]], viernes: [["08:00", "12:00"]], dias_descanso: ["lunes"] } });
  assert.equal(nuevo.descansaSemana, "Descansa determinados días");
  assert.deepEqual(nuevo.diasDescanso, ["lunes"]);
  assert.equal(nuevo.lunesViernes, "8:00 a. m. a 12:00 p. m.");

  const legacy = formularioDesdeSolicitud({ horario: { lunes: [["08:00", "12:00"]], martes: [["09:00", "13:00"]], miercoles: [["08:00", "12:00"]] } });
  assert.deepEqual(legacy.horarioSemanaLegacy, {
    lunes: "8:00 a. m. a 12:00 p. m.",
    martes: "9:00 a. m. a 1:00 p. m.",
    miercoles: "8:00 a. m. a 12:00 p. m.",
  });
});
