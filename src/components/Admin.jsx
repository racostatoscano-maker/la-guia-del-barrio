import { useState, useEffect, useRef, useReducer } from "react";
import { supabase } from "../supabase";
import SolicitudesAdmin from "./SolicitudesAdmin";
import { estadoInicialAdminAuth, reducirAdminAuth } from "../data/adminAuth";
import { confirmarCorreccionHorarioAdmin, correccionesHorarioPendientesConfirmacion, erroresHorarioParaAprobar, esHorarioNoAtiende, formatearHorarioVisible, marcarCorreccionHorarioAdmin, normalizarTextoHorario, requiereDireccionLocal, validarFormularioNegocio } from "../data/inscripciones";
import SelectorEspecialidades from "./SelectorEspecialidades";
import { construirPatchEdicionNegocio, especialidadesDesdeNegocio, resolverTelefonoParaGuardar, telefonoDesdeNegocio, telefonoTieneFormatoValido } from "../data/edicionNegocio";
import CatalogoAdmin from "./CatalogoAdmin";
import { CATALOGO_BASE, leerCatalogo, mapaCatalogo } from "../data/catalogo";
import HorarioAtencionForm from "./HorarioAtencionForm";
import { guardarContextoSolicitudes, leerBorradorSolicitud, leerContextoSolicitudes } from "../data/solicitudDraft";
import { esEspecialidadOtros } from "../data/categorias";
import FotoNegocioField from "./FotoNegocioField";
import { subirFotografiaNegocio } from "../data/fotografiasNegocio";
import { eliminarFichaPorId, etiquetaEstadoNegocio, guardarEstadoPublicacion } from "../data/gestionNegocios";

const formularioVacio = {
  nombreNegocio: "",
  responsable: "",
  grupo: "ALIMENTOS Y BEBIDAS",
  especialidad: "",
  especialidades: [],
  otroEspecialidad: "",
  descripcion: "",
  barrio: "",
  tipoAtencion: "Domicilio",
  modalidadHorario: "Horario fijo",
  direccion: "",
  telefono: "",
  lunesViernes: "",
  descansaSemana: "No descansa",
  diasDescanso: [],
  atiendeSabado: "No atiende",
  sabado: "",
  atiendeDomingo: "No atiende",
  domingo: "",
  festivos: "No atiende",
  horarioFestivos: "",
  foto: "",
  fotoNombre: "",
};

function normalizar(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function convertirHorario(texto) {
  if (
    !texto ||
    normalizar(texto).includes("no atiende")
  ) {
    return null;
  }

  function convertirHora(valor, periodoReferencia = null) {
    const textoHora = String(valor || "")
      .trim()
      .toLowerCase();

    if (!textoHora) return null;

    const tieneAm =
      textoHora.includes("am") ||
      textoHora.includes("a. m");

    const tienePm =
      textoHora.includes("pm") ||
      textoHora.includes("p. m");

    const limpio = textoHora
      .replace(/a\.?\s*m\.?/g, "")
      .replace(/p\.?\s*m\.?/g, "")
      .trim();

    const partes = limpio.split(":");

    let hora = Number(partes[0]);
    const minutos = partes.length > 1
      ? Number(partes[1])
      : 0;

    if (
      !Number.isFinite(hora) ||
      !Number.isFinite(minutos) ||
      minutos < 0 ||
      minutos > 59
    ) {
      return null;
    }

    // AM/PM escrito explícitamente
    if (tienePm && hora < 12) {
      hora += 12;
    }

    if (tieneAm && hora === 12) {
      hora = 0;
    }

    // Sin AM/PM:
    // 13-23 = horario de 24 horas
    // 7-11 = mañana
    // 12 = mediodía
    // 1-6 = tarde
    if (!tieneAm && !tienePm && hora <= 12) {
      if (periodoReferencia === "pm" && hora < 12) {
        hora += 12;
      } else if (
        periodoReferencia === null &&
        hora >= 1 &&
        hora <= 6
      ) {
        hora += 12;
      }
    }

    if (hora < 0 || hora > 23) {
      return null;
    }

    return `${String(hora).padStart(2, "0")}:${String(minutos).padStart(2, "0")}`;
  }

  const partesHorario = String(texto)
    .replace(/\s+a\s+/gi, "-")
    .split(/\s+y\s+|,/i)
    .map((parte) => parte.trim())
    .filter(Boolean);

  const horarios = partesHorario
    .map((parte) => {
      const partes = parte.split(/\s*-\s*/);

      if (partes.length !== 2) {
        return null;
      }

      const textoInicio = partes[0].trim();
      const textoFin = partes[1].trim();

      // Obtenemos solamente la hora para determinar
      // si el rango corto corresponde a la tarde.
      const numeroInicio = Number(
        textoInicio.split(":")[0]
      );

      let periodoInicio = null;

      if (
        !textoInicio.includes(":") &&
        Number.isFinite(numeroInicio) &&
        numeroInicio >= 1 &&
        numeroInicio <= 6
      ) {
        periodoInicio = "pm";
      }

      const inicio = convertirHora(
        textoInicio,
        periodoInicio
      );

      const fin = convertirHora(
        textoFin,
        periodoInicio
      );

      if (!inicio || !fin) {
        return null;
      }

      return [inicio, fin];
    })
    .filter(Boolean);

  return horarios.length > 0
    ? horarios
    : null;
}
function horarioTexto(horario, dia) {
  if (!horario || !horario[dia]) {
    return "";
  }

  const horarios = horario[dia];

  if (Array.isArray(horarios)) {
    return horarios.map(([inicio, fin]) => formatearHorarioVisible(`${inicio}-${fin}`)).join(" y ");
  }

  if (typeof horarios === "string") {
    return formatearHorarioVisible(horarios);
  }

  return "";
}

function prepararNegocio(item) {
  const horario = item.horario || {};
  const nombreNegocio = item.nombreNegocio ?? item.nombre_negocio ?? "";
  const responsable = item.responsable ?? item.nombre ?? "";
  const grupo = item.grupo ?? "ALIMENTOS Y BEBIDAS";
  const especialidadPrincipal = item.especialidad ?? "";
  const especialidadesGuardadas = item.especialidades ?? item.especialidades_guardadas ?? "";
  const otroEspecialidad = item.otroEspecialidad ?? item.otro_especialidad ?? "";
  const tipoAtencion = item.tipoAtencion ?? item.tipo_atencion ?? "Domicilio";
  const direccion = item.direccion ?? "";
  const telefono = telefonoDesdeNegocio(item);
  const descripcion = item.descripcion ?? "";
  const barrio = item.barrio ?? "";

  const dias = ["lunes", "martes", "miercoles", "jueves", "viernes"];
  const diasDescansoGuardados = Array.isArray(horario.dias_descanso)
    ? horario.dias_descanso
    : (Array.isArray(item.dias_descanso) ? item.dias_descanso : []);
  const horariosSemana = Object.fromEntries(dias.map((dia) => [
    dia,
    diasDescansoGuardados.includes(dia) ? "" : (horarioTexto(horario, dia) || item.lunes_viernes || ""),
  ]));
  const valoresSemana = Object.values(horariosSemana).filter(Boolean);
  const horarioDirecto = item.lunesViernes ?? item.lunes_viernes ?? "";
  const lunesViernesRaw = horarioDirecto || (new Set(valoresSemana).size === 1 ? valoresSemana[0] : valoresSemana[0] || "");
  const lunesViernes = esHorarioNoAtiende(lunesViernesRaw) ? "" : formatearHorarioVisible(lunesViernesRaw);
  const horarioSemanaLegacy = new Set(valoresSemana).size > 1 ? horariosSemana : null;

   
  let horarioFestivos =
    item.horarioFestivos ??
    item.horario_festivos ??
    "";


  // Conserva primero el horario_festivos de la columna directa.
  // Solo usamos el horario anidado como respaldo si trae intervalos reales.
  if (
    Array.isArray(item.festivos) &&
    item.festivos.length > 0
  ) {
    horarioFestivos = item.festivos
      .map(([inicio, fin]) => formatearHorarioVisible(`${inicio}-${fin}`))
      .join(", ");
  } else if (
    item.festivos &&
    typeof item.festivos === "object" &&
    Array.isArray(item.festivos.horario) &&
    item.festivos.horario.length > 0
  ) {
    horarioFestivos = item.festivos.horario
      .map(([inicio, fin]) => formatearHorarioVisible(`${inicio}-${fin}`))
      .join(", ");
  } else if (
    Array.isArray(horario.festivos) &&
    horario.festivos.length > 0
  ) {
    horarioFestivos = horario.festivos
      .map(([inicio, fin]) => formatearHorarioVisible(`${inicio}-${fin}`))
      .join(", ");
  }
  horarioFestivos = formatearHorarioVisible(horarioFestivos);

  let estadoFestivos = "No atiende";

  if (item.festivos === "Atiende") {
    estadoFestivos = "Atiende";
  } else if (
    Array.isArray(item.festivos) &&
    item.festivos.length > 0
  ) {
    estadoFestivos = "Atiende";
  } else if (
    item.festivos &&
    typeof item.festivos === "object" &&
    item.festivos.atiende
  ) {
    estadoFestivos = "Atiende";
  } else if (
    Array.isArray(horario.festivos) &&
    horario.festivos.length > 0
  ) {
    estadoFestivos = "Atiende";
  }

  const especialidades = especialidadesDesdeNegocio({
    especialidades: especialidadesGuardadas,
    especialidad: especialidadPrincipal,
  });

  return {
    id: item.id ?? null,
    foto: item.foto_url ?? "",
    fotoNombre: "",

    nombreNegocio,

    responsable,

    nombre:
      item.nombre ??
      nombreNegocio ??
      responsable ??
      "",

    grupo,

    especialidad:
      especialidadPrincipal,

    especialidades,

    otroEspecialidad,

    descripcion,

    barrio,

    tipoAtencion,

    modalidadHorario: horario.modalidad_atencion || item.modalidad_horario || "Horario fijo",

    direccion,

    telefono,

    lunesViernes,
    descansaSemana: item.descansaSemana || (diasDescansoGuardados.length ? "Descansa determinados días" : "No descansa"),
    diasDescanso: diasDescansoGuardados,
    horarioSemanaLegacy,
    atiendeSabado: item.atiendeSabado || (esHorarioNoAtiende(item.sabado) || (!item.sabado && !horarioTexto(horario, "sabado")) ? "No atiende" : "Atiende"),

    sabado:
      horarioTexto(
        horario,
        "sabado"
      ) || formatearHorarioVisible(item.sabado || ""),

    domingo:
      horarioTexto(
        horario,
        "domingo"
      ) || formatearHorarioVisible(item.domingo || ""),

    atiendeDomingo: item.atiendeDomingo || (esHorarioNoAtiende(item.domingo) || (!item.domingo && !horarioTexto(horario, "domingo")) ? "No atiende" : "Atiende"),

    festivos:
      estadoFestivos,

    horarioFestivos,

    // IMPORTANTE: conservar el objeto horario original.
    // Al editar, el registro seleccionado vuelve a pasar por
    // prepararNegocio; si no conservamos horario aquí, se pierde
    // después de la primera carga.
    horario: horario,
    horariosOriginalesAdmin: horario.horarios_originales_admin || {},
    horariosReferenciaAdmin: {
      lunesViernes: item.lunes_viernes ?? item.lunesViernes ?? horario.lunes_viernes ?? "",
      sabado: item.sabado ?? horario.sabado ?? "",
      domingo: item.domingo ?? horario.domingo ?? "",
      horarioFestivos: item.horario_festivos ?? item.horarioFestivos ?? "",
    },
    horariosCorreccionPendienteAdmin: {},
    estado_publicacion: item.estado_publicacion ?? item.estadoPublicacion ?? "",
    visible_publicamente: item.visible_publicamente !== false,
  };
}
function filaSupabaseANegocio(item) {
  const horarioBase = item.horario || {};
  const diasDescanso = Array.isArray(horarioBase.dias_descanso) ? horarioBase.dias_descanso : [];

  // Supabase guarda los horarios también en columnas directas.
  // Los incorporamos al objeto horario para recuperarlos al editar.
  const horarioCompleto = {
    ...horarioBase,
    lunes: diasDescanso.includes("lunes") ? null : (horarioBase.lunes ?? item.lunes_viernes ?? ""),
    martes: diasDescanso.includes("martes") ? null : (horarioBase.martes ?? item.lunes_viernes ?? ""),
    miercoles: diasDescanso.includes("miercoles") ? null : (horarioBase.miercoles ?? item.lunes_viernes ?? ""),
    jueves: diasDescanso.includes("jueves") ? null : (horarioBase.jueves ?? item.lunes_viernes ?? ""),
    viernes: diasDescanso.includes("viernes") ? null : (horarioBase.viernes ?? item.lunes_viernes ?? ""),
    sabado: item.sabado ?? horarioBase.sabado ?? "",
    domingo: item.domingo ?? horarioBase.domingo ?? "",
  };

  return prepararNegocio({
    ...item,
    id: item.id,
    nombre_negocio: item.nombre_negocio,
    responsable: item.responsable,
    grupo: item.grupo,
    especialidades: item.especialidades,
    otro_especialidad: item.otro_especialidad,
    descripcion: item.descripcion,
    barrio: item.barrio,
    tipo_atencion: item.tipo_atencion,
    direccion: item.direccion,
    telefono: telefonoDesdeNegocio(item),
    horario: horarioCompleto,
    festivos: item.festivos_data || item.festivos || "No atiende",
    horario_festivos: item.horario_festivos || "",
    estado_publicacion: item.estado_publicacion,
    visible_publicamente: item.visible_publicamente,
  });
}

function construirDatosSupabase(item) {
  const diasDescanso = item.descansaSemana === "Descansa determinados días" ? item.diasDescanso || [] : [];
  const atiendeEntreSemana = diasDescanso.length < 5;
  const horarioLunesViernes = convertirHorario(item.lunesViernes);
  const atiendeSabado = item.atiendeSabado === "Atiende";
  const atiendeDomingo = item.atiendeDomingo === "Atiende";
  const atiendeFestivos = item.festivos === "Atiende";
  const horarioSabado = atiendeSabado ? convertirHorario(item.sabado) : null;
  const horarioDomingo = atiendeDomingo ? convertirHorario(item.domingo) : null;
  const horarioFestivos = atiendeFestivos ? convertirHorario(item.horarioFestivos) : null;
  const festivosGuardados = atiendeFestivos ? { atiende: true, horario: horarioFestivos } : "No atiende";
  const horarioDia = (dia) => diasDescanso.includes(dia) ? null : horarioLunesViernes;

  return {
    nombre_negocio: item.nombreNegocio || "",
    responsable: item.responsable || "",
    grupo: item.grupo || "",
    especialidades: Array.isArray(item.especialidades)
      ? item.especialidades.join(", ")
      : item.especialidad || "",
    otro_especialidad: item.otroEspecialidad || "",
    descripcion: item.descripcion || "",
    barrio: item.barrio || "",
    tipo_atencion: item.tipoAtencion || "",
    direccion: item.direccion || "",
    telefono: resolverTelefonoParaGuardar(item.telefono, item.telefonoOriginal),
    lunes_viernes: atiendeEntreSemana ? normalizarTextoHorario(item.lunesViernes) : "No atiende",
    sabado: atiendeSabado ? normalizarTextoHorario(item.sabado) : "No atiende",
    domingo: atiendeDomingo ? normalizarTextoHorario(item.domingo) : "No atiende",
    festivos: atiendeFestivos ? "Atiende" : "No atiende",
    horario_festivos: atiendeFestivos ? normalizarTextoHorario(item.horarioFestivos) : "No atiende",
    horario: {
      lunes: horarioDia("lunes"),
      martes: horarioDia("martes"),
      miercoles: horarioDia("miercoles"),
      jueves: horarioDia("jueves"),
      viernes: horarioDia("viernes"),
      sabado: horarioSabado,
      domingo: horarioDomingo,
      dias_descanso: diasDescanso,
      horarios_originales_admin: item.horariosOriginalesAdmin || {},
      modalidad_atencion: item.modalidadHorario || "Horario fijo",
    },
    festivos_data: festivosGuardados,
    foto_url: item.fotoUrl || "",
    estado_publicacion: item.estado_publicacion || "aprobado",
    visible_publicamente: false,
  };
}

function Admin() {
  const [auth, dispatchAuth] = useReducer(reducirAdminAuth, estadoInicialAdminAuth);
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [negocios, setNegocios] = useState([]);
  const [pantalla, setPantalla] = useState("menu");
  const [editando, setEditando] = useState(null);
  const [textoBuscar, setTextoBuscar] = useState("");
  const [negocio, setNegocio] = useState(formularioVacio);
  const [camposModificados, setCamposModificados] = useState(() => new Set());
  const [cargando, setCargando] = useState(true);
  const [verSolicitudes, setVerSolicitudes] = useState(() => {
    const contexto = leerContextoSolicitudes();
    return contexto.seccion === "solicitudes" || (!contexto.seccion && contexto.vista === "edicion");
  });
  const [catalogoItems, setCatalogoItems] = useState(CATALOGO_BASE);
  const [catalogoPersistido, setCatalogoPersistido] = useState(false);
  const [guardandoNegocio, setGuardandoNegocio] = useState(false);
  const [fotoProcesandoAdmin, setFotoProcesandoAdmin] = useState(false);
  const [mensajeGuardadoAdmin, setMensajeGuardadoAdmin] = useState(null);
  const [migracionPublicacionLista, setMigracionPublicacionLista] = useState(null);
  const [accionesFichaOcupadas, setAccionesFichaOcupadas] = useState(new Set());
  const catalogo = mapaCatalogo(catalogoItems);

  // Evita que dos consultas de sincronización se ejecuten al mismo tiempo.
  const cargandoRef = useRef(false);
  const guardandoNegocioRef = useRef(false);
  const { session: sesion, userId: usuarioId, esAdministradora, cargando: cargandoSesion, error: errorAcceso, versionVerificacion } = auth;

  useEffect(() => {
    let activo = true;
    const { data: listener } = supabase.auth.onAuthStateChange((evento, nuevaSesion) => {
      dispatchAuth({ tipo: "SESION", evento, session: nuevaSesion });
    });

    // Registra primero el listener para no perder SIGNED_IN durante la carga.
    // getSession solo restaura el estado; el reducer ignora respuestas viejas.
    supabase.auth.getSession().then(({ data, error }) => {
      if (!activo) return;
      dispatchAuth({ tipo: "SESION", evento: "SESSION_RESTORED", session: data?.session || null });
      if (error) dispatchAuth({ tipo: "ERROR_INICIO_SESION", error: error.message });
    });

    return () => { activo = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let activo = true;
    if (!usuarioId) return undefined;
    const userId = usuarioId;
    const version = versionVerificacion;
    dispatchAuth({ tipo: "INICIO_VERIFICACION", userId, version });
    supabase.rpc("es_administradora").then(({ data, error }) => {
      if (!activo) return;
      dispatchAuth({ tipo: "RESULTADO_VERIFICACION", userId, version, esAdministradora: !error && data === true, error: error?.message || "" });
    }).catch((error) => {
      if (!activo) return;
      dispatchAuth({ tipo: "RESULTADO_VERIFICACION", userId, version, esAdministradora: false, error: error.message || "No se pudo verificar el permiso de administración." });
    });
    return () => { activo = false; };
  }, [usuarioId, versionVerificacion]);

  useEffect(() => {
    let activo = true;
    if (!esAdministradora) return undefined;
    const contexto = leerContextoSolicitudes();
    setVerSolicitudes(contexto.seccion === "solicitudes" || (!contexto.seccion && contexto.vista === "edicion"));
    leerCatalogo(supabase).then((resultado) => { if (activo) { setCatalogoItems(resultado.categorias); setCatalogoPersistido(resultado.persistido); } });
    return () => { activo = false; };
  }, [esAdministradora]);

  const iniciarSesion = async (event) => {
    event.preventDefault();
    dispatchAuth({ tipo: "LIMPIAR_ERROR" });
    const { error } = await supabase.auth.signInWithPassword({ email: correo.trim(), password: contrasena });
    if (error) dispatchAuth({ tipo: "ERROR_INICIO_SESION", error: error.message });
    setContrasena("");
  };

  const confirmarSalidaSolicitudes = () => {
    if (!verSolicitudes) return true;
    const contexto = leerContextoSolicitudes();
    const borrador = contexto.solicitudId ? leerBorradorSolicitud(undefined, contexto.solicitudId, contexto.estadoVista) : null;
    return !borrador || window.confirm("Tienes cambios de una solicitud guardados como borrador local. Si continúas, podrás recuperarlos al volver al módulo. ¿Quieres salir de las solicitudes?");
  };
  const cerrarSesion = async () => {
    if (!confirmarSalidaSolicitudes()) return;
    await supabase.auth.signOut(); setVerSolicitudes(false);
  };
  const volverDelModuloSolicitudes = () => {
    if (!confirmarSalidaSolicitudes()) return;
    const contexto = leerContextoSolicitudes();
    guardarContextoSolicitudes(undefined, { ...contexto, seccion: "menu" });
    setVerSolicitudes(false);
  };

  const cargarNegocios = async (mostrarCarga = true) => {
    if (cargandoRef.current) return false;

    cargandoRef.current = true;

    if (mostrarCarga) {
      setCargando(true);
    }

    const { data, error } = await supabase
      .from("negocios")
      .select("*")
      .order("id", { ascending: true });

    if (error) {
      console.error("Error al cargar negocios desde Supabase:", error);
      if (mostrarCarga) {
        alert("No se pudieron cargar los negocios desde la nube.");
      }
      if (mostrarCarga) {
        setCargando(false);
      }
      cargandoRef.current = false;
      return false;
    }

    const { error: esquemaError } = await supabase.from("negocios").select("visible_publicamente").limit(1);
    setMigracionPublicacionLista(!esquemaError);

    setNegocios((data || []).map(filaSupabaseANegocio));

    if (mostrarCarga) {
      setCargando(false);
    }

    cargandoRef.current = false;
    return true;
  };

  useEffect(() => {
    if (!esAdministradora) return undefined;
    // Carga inicial desde Supabase.
    cargarNegocios(true);

    // Sincronización en tiempo real cuando Supabase Realtime está disponible.
    const canal = supabase
      .channel("negocios-admin-sync")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "negocios"
        },
        () => {
          cargarNegocios(false);
        }
      )
      .subscribe();

    // Respaldo: aunque Realtime no esté habilitado en Supabase,
    // cada dispositivo vuelve a consultar la nube cada 5 segundos.
    // Así una edición, registro o eliminación hecha en PC aparece
    // también en el celular y viceversa.
    const intervalo = setInterval(() => {
      if (document.visibilityState === "visible") {
        cargarNegocios(false);
      }
    }, 5000);

    return () => {
      clearInterval(intervalo);
      supabase.removeChannel(canal);
    };
  }, [esAdministradora]);

  const cambiarDato = (e) => {
    const { name, value } = e.target;
    setMensajeGuardadoAdmin(null);
    if (name === "grupo") {
      setNegocio((actual) => ({ ...actual, grupo: value, especialidades: [], otroEspecialidad: "" }));
      setCamposModificados((actual) => new Set([...actual, "grupo", "especialidades", "otroEspecialidad"]));
      return;
    }
    setNegocio((actual) => ({ ...actual, [name]: value }));
    setCamposModificados((actual) => new Set([...actual, name]));
  };

  const cambiarHorario = (name, value) => {
    setMensajeGuardadoAdmin(null);
    setNegocio((actual) => {
      const camposTextoHorario = ["lunesViernes", "sabado", "domingo", "horarioFestivos"];
      const siguiente = camposTextoHorario.includes(name)
        ? marcarCorreccionHorarioAdmin(actual, name, value)
        : { ...actual, [name]: value };
      if (["lunesViernes", "descansaSemana", "diasDescanso"].includes(name)) siguiente.horarioSemanaLegacy = null;
      if (name === "descansaSemana" && value === "No descansa") siguiente.diasDescanso = [];
      if (name === "atiendeSabado" && value === "No atiende") siguiente.sabado = "";
      if (name === "atiendeDomingo" && value === "No atiende") siguiente.domingo = "";
      if (name === "festivos" && value === "No atiende") siguiente.horarioFestivos = "";
      return siguiente;
    });
    setCamposModificados((actual) => new Set([...actual, name, ...(name === "descansaSemana" ? ["diasDescanso"] : []), ...(name === "atiendeSabado" ? ["sabado"] : []), ...(name === "atiendeDomingo" ? ["domingo"] : []), ...(name === "festivos" ? ["horarioFestivos"] : [])]));
  };

  const confirmarCorreccionHorario = (name, value) => {
    setMensajeGuardadoAdmin(null);
    setNegocio((actual) => confirmarCorreccionHorarioAdmin(actual, name, value));
    setCamposModificados((actual) => new Set([...actual, name, "horariosOriginalesAdmin"]));
  };

  const nuevoNegocio = () => {
    setMensajeGuardadoAdmin(null);
    setNegocio(formularioVacio);
    setCamposModificados(new Set());
    setEditando(null);
    setPantalla("formulario");
  };

  const guardarNegocio = async (e) => {
    e.preventDefault();
    if (editando === null && migracionPublicacionLista !== true) {
      setMensajeGuardadoAdmin({ tipo: "error", texto: "Para crear fichas aprobadas pero aún no públicas, primero debe aplicarse la migración de control de publicación en Supabase." });
      return;
    }
    if (guardandoNegocioRef.current) return;
    guardandoNegocioRef.current = true;
    setGuardandoNegocio(true);
    setMensajeGuardadoAdmin(null);
    try {
      const camposHorario = ["lunesViernes", "sabado", "domingo", "horarioFestivos"];
      const alVolverAHorarioFijo = camposModificados.has("modalidadHorario") && negocio.modalidadHorario === "Horario fijo";
      const horariosEditados = alVolverAHorarioFijo ? camposHorario : camposHorario.filter((campo) => camposModificados.has(campo));
      const correccionesPendientes = correccionesHorarioPendientesConfirmacion(negocio).filter((campo) => horariosEditados.includes(campo));
      if (correccionesPendientes.length) throw new Error("Confirma cada corrección de horario antes de guardar.");
      const erroresHorarioEditado = Object.entries(erroresHorarioParaAprobar(negocio)).filter(([campo]) => horariosEditados.includes(campo));
      if (erroresHorarioEditado.length) throw new Error("Corrige los horarios ambiguos o no interpretables antes de guardar.");
      if (alVolverAHorarioFijo) {
        const camposDeHorario = new Set(["lunesViernes", "descansaSemana", "diasDescanso", "atiendeSabado", "sabado", "atiendeDomingo", "domingo", "festivos", "horarioFestivos"]);
        const faltantes = Object.entries(validarFormularioNegocio(negocio)).filter(([campo]) => camposDeHorario.has(campo));
        if (faltantes.length) throw new Error(faltantes[0][1]);
      }
      if (!negocio.responsable.trim()) throw new Error("Debes escribir el nombre de la persona o responsable.");
      if (requiereDireccionLocal(negocio.tipoAtencion) && !negocio.direccion.trim()) throw new Error("Escribe la dirección del establecimiento para la atención en local.");
      if (negocio.especialidades.length === 0) throw new Error("Debes seleccionar al menos una especialidad.");
      if (negocio.especialidades.some(esEspecialidadOtros) && !negocio.otroEspecialidad.trim()) throw new Error('Si seleccionas "Otros", describe el oficio o servicio.');

      const nombreNegocio = negocio.nombreNegocio.trim();
      const responsable = negocio.responsable.trim();
      let fotoUrl = negocio.foto || "";
      if (camposModificados.has("foto") && fotoUrl.startsWith("data:")) {
        fotoUrl = await subirFotografiaNegocio(supabase, fotoUrl);
      }
      const datos = construirDatosSupabase({
        ...negocio,
        nombreNegocio,
        responsable,
        especialidades: negocio.especialidades,
        otroEspecialidad: negocio.otroEspecialidad.trim(),
        descripcion: negocio.descripcion.trim(),
        barrio: negocio.barrio.trim(),
        direccion: negocio.direccion.trim(),
        telefono: resolverTelefonoParaGuardar(negocio.telefono, negocio.telefonoOriginal),
        fotoUrl,
      });

      if (editando !== null && negocio.id) {
        const patchActualizacion = construirPatchEdicionNegocio(datos, camposModificados, negocio.horario || {});
        if (camposModificados.has("telefono") && !String(negocio.telefono || "").trim()) patchActualizacion.telefono = resolverTelefonoParaGuardar("", negocio.telefonoOriginal);
        if (Object.keys(patchActualizacion).length === 0) throw new Error("No hay cambios para guardar.");
        const { error } = await supabase.from("negocios").update(patchActualizacion).eq("id", negocio.id);
        if (error) throw error;
        await cargarNegocios();
        setNegocio((actual) => ({ ...actual, telefonoOriginal: datos.telefono }));
        setCamposModificados(new Set());
        setMensajeGuardadoAdmin({ tipo: "exito", texto: `Los cambios de “${nombreNegocio || responsable}” se guardaron correctamente.` });
      } else {
        const { error } = await supabase.from("negocios").insert(datos);
        if (error) throw error;
        await cargarNegocios();
        setNegocio(formularioVacio);
        setCamposModificados(new Set());
        setEditando(null);
        setPantalla("lista");
        setMensajeGuardadoAdmin({ tipo: "exito", texto: `“${nombreNegocio || responsable}” se guardó correctamente.` });
      }
    } catch (error) {
      console.error("No se pudo guardar el negocio:", error);
      setMensajeGuardadoAdmin({ tipo: "error", texto: error.message || "No se pudieron guardar los cambios. Intenta nuevamente." });
    } finally {
      guardandoNegocioRef.current = false;
      setGuardandoNegocio(false);
    }
  };

  const editarNegocio = (indice) => {
    setMensajeGuardadoAdmin(null);
    const seleccionado = negocios[indice];
    const datosPreparados = prepararNegocio(seleccionado);

    // Cargamos el teléfono directamente del registro que viene de Supabase.
    // Así evitamos que se pierda al pasar por la preparación del formulario.
    const telefonoSeleccionado = telefonoDesdeNegocio(seleccionado) || datosPreparados.telefono || "";

    setNegocio({
      ...formularioVacio,
      ...datosPreparados,
      telefono: String(telefonoSeleccionado),
      telefonoOriginal: String(telefonoSeleccionado),
      especialidades: Array.isArray(datosPreparados.especialidades)
        ? datosPreparados.especialidades
        : [],
      id: seleccionado?.id ?? null,
    });
    setCamposModificados(new Set());
    setEditando(seleccionado?.id ?? indice);
    setPantalla("formulario");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const eliminarNegocio = async (indice) => {
    const seleccionado = negocios[indice];
    if (!seleccionado?.id) {
      alert("Este registro no tiene un ID de Supabase y no se puede eliminar desde aquí.");
      return;
    }

    const nombreMostrar = seleccionado.nombreNegocio || seleccionado.responsable || seleccionado.nombre;
    const confirmar = window.confirm(`¿Eliminar definitivamente la ficha de “${nombreMostrar}”? Esta acción borrará también las inscripciones vinculadas a esta ficha y no se puede deshacer. No afectará inscripciones de otros negocios.`);
    if (!confirmar) return;

    try {
      const resultado = await eliminarFichaPorId(supabase, seleccionado.id, seleccionado.foto);
      await cargarNegocios();
      if (resultado.errorFotografia) {
        alert(`La ficha “${nombreMostrar}” y sus inscripciones vinculadas fueron eliminadas, pero no se pudo retirar la fotografía almacenada. Revisa el almacenamiento del bucket ${"talentosos-negocios-aprobados"}.`);
        return;
      }
    } catch (error) {
      console.error(error);
      alert("No se pudo eliminar el negocio de la nube.");
      return;
    }

    alert(`"${nombreMostrar}" fue eliminado correctamente.`);
  };

  const cambiarEstadoPublicacion = async (seleccionado, accion) => {
    const id = seleccionado?.id;
    if (id === null || id === undefined) return alert("La ficha no tiene un ID válido.");
    if (migracionPublicacionLista !== true) return alert("Para cambiar aprobación o visibilidad primero debe ejecutarse la migración local de control de publicación en Supabase.");
    const nombre = seleccionado.nombreNegocio || seleccionado.responsable || seleccionado.nombre || "esta ficha";
    if (accion === "aprobar") {
      const formularioRevision = prepararNegocio(seleccionado);
      const erroresCampos = validarFormularioNegocio(formularioRevision, catalogo);
      const erroresHorario = erroresHorarioParaAprobar(formularioRevision);
      const pendientes = correccionesHorarioPendientesConfirmacion(formularioRevision);
      if (Object.keys(erroresCampos).length || Object.keys(erroresHorario).length || pendientes.length) {
        const detalle = [...Object.values(erroresCampos), ...Object.values(erroresHorario), ...(pendientes.length ? ["Confirma todas las correcciones de horario antes de aprobar."] : [])];
        return alert(`No se puede aprobar “${nombre}” todavía:\n\n${detalle.join("\n")}`);
      }
      if (!window.confirm(`¿Aprobar “${nombre}” sin publicarlo? Después podrás publicarlo por separado.`)) return;
    }
    if (accion === "retirar" && !window.confirm(`¿Retirar “${nombre}” del directorio público? La ficha se conservará y podrá reactivarse.`)) return;
    if ((accion === "publicar" || accion === "reactivar") && !window.confirm(`¿Publicar “${nombre}” en el directorio público?`)) return;
    setAccionesFichaOcupadas((actual) => new Set(actual).add(id));
    try {
      await guardarEstadoPublicacion(supabase, id, accion);
      await cargarNegocios(false);
    } catch (error) {
      console.error("No se pudo cambiar la visibilidad de la ficha:", error);
      alert(error.message || "No se pudo actualizar el estado de publicación.");
    } finally {
      setAccionesFichaOcupadas((actual) => { const siguiente = new Set(actual); siguiente.delete(id); return siguiente; });
    }
  };

  const volverMenu = () => {
    setMensajeGuardadoAdmin(null);
    setPantalla("menu");
    setEditando(null);
    setTextoBuscar("");
    setNegocio(formularioVacio);
  };

  const negociosFiltrados = negocios.filter((item) => {
    const texto = normalizar(textoBuscar);
    if (!texto) return true;
    const especialidades = Array.isArray(item.especialidades) ? item.especialidades : [];
    return (
      normalizar(item.nombreNegocio).includes(texto) ||
      normalizar(item.responsable || item.nombre).includes(texto) ||
      normalizar(item.especialidad).includes(texto) ||
      especialidades.some((especialidad) => normalizar(especialidad).includes(texto)) ||
      normalizar(item.descripcion).includes(texto) ||
      normalizar(item.barrio).includes(texto) ||
      normalizar(item.grupo).includes(texto)
    );
  });

  const recargarCatalogo = async () => {
    const resultado = await leerCatalogo(supabase);
    setCatalogoItems(resultado.categorias);
    setCatalogoPersistido(resultado.persistido);
    return resultado;
  };

  if (cargandoSesion) return <main className="admin acceso-admin"><p>Verificando acceso…</p></main>;
  if (!sesion) return (
    <main className="admin acceso-admin">
      <h2>Administración</h2>
      <p>Inicia sesión con tu cuenta autorizada.</p>
      <form className="form-inscripcion" onSubmit={iniciarSesion}>
        <label className="campo-inscripcion"><span>Correo</span><input type="email" value={correo} onChange={(event) => setCorreo(event.target.value)} autoComplete="username" required /></label>
        <label className="campo-inscripcion"><span>Contraseña</span><input type="password" value={contrasena} onChange={(event) => setContrasena(event.target.value)} autoComplete="current-password" required /></label>
        {errorAcceso && <p className="mensaje-inscripcion error" role="alert">{errorAcceso}</p>}
        <button type="submit">Iniciar sesión</button>
      </form>
      <a className="enlace-volver" href="/">Volver al directorio</a>
    </main>
  );
  if (!esAdministradora) return (
    <main className="admin acceso-admin">
      <h2>Acceso no autorizado</h2><p>{errorAcceso || "Esta cuenta no tiene permisos administrativos."}</p>
      <button type="button" onClick={cerrarSesion}>Cerrar sesión</button>
    </main>
  );

  return (
    <div className="admin">
      <div className="admin-cabecera"><h2>Administrar negocios</h2><button type="button" className="boton-cerrar-sesion" onClick={cerrarSesion}>Cerrar sesión</button></div>

      {pantalla === "menu" && !verSolicitudes && (
        <div className="admin-menu">
          <p>¿Qué deseas hacer?</p>
          <div className="admin-opciones">
            <button type="button" onClick={() => setPantalla("lista")}>📋 Ver negocios registrados</button>
            <button type="button" onClick={nuevoNegocio}>➕ Registrar nuevo negocio</button>
            <button type="button" onClick={() => setVerSolicitudes(true)}>📝 Revisar inscripciones</button>
            <button type="button" onClick={() => setPantalla("catalogo")}>🗂️ Administrar categorías y especialidades</button>
          </div>
        </div>
      )}

      {verSolicitudes && <><button type="button" onClick={volverDelModuloSolicitudes}>← Volver al menú</button><SolicitudesAdmin catalogo={catalogo} habilitarAprobacion={migracionPublicacionLista === true} onAprobada={() => cargarNegocios(false)} /></>}

      {pantalla === "catalogo" && !verSolicitudes && <><button type="button" onClick={volverMenu}>← Volver al menú</button><CatalogoAdmin categorias={catalogoItems} persistido={catalogoPersistido} onCatalogoChange={setCatalogoItems} onRecargar={recargarCatalogo} /></>}

      {pantalla === "lista" && !verSolicitudes && (
        <div>
          <button type="button" onClick={volverMenu}>← Volver</button>
          <h3>Negocios registrados</h3>
          <button type="button" onClick={cargarNegocios} disabled={cargando}>
            {cargando ? "🔄 Cargando..." : "🔄 Actualizar lista"}
          </button>
          <input type="text" value={textoBuscar} onChange={(e) => setTextoBuscar(e.target.value)} placeholder="🔎 Buscar por nombre, servicio o barrio" />
          <p>{negociosFiltrados.length} negocio(s)</p>
          {migracionPublicacionLista === false && <p className="aviso-horario-libre" role="status">La gestión de publicación requiere ejecutar en Supabase la migración <strong>20261130000100_control_publicacion_negocios.sql</strong>. La lista y edición siguen disponibles.</p>}

          {cargando ? (
            <p>Cargando negocios desde la nube...</p>
          ) : negociosFiltrados.length === 0 ? (
            <p>No encontramos negocios.</p>
          ) : (
            negociosFiltrados.map((item, indice) => {
              const indiceReal = negocios.indexOf(item);
              const nombreMostrar = item.nombreNegocio || item.responsable || item.nombre;
              const responsableMostrar = item.responsable || item.nombre;
              return (
                <div className="admin-negocio" key={item.id ?? indice}>
                  <strong>{nombreMostrar}</strong>
                  {item.nombreNegocio && <p>👤 Responsable: {responsableMostrar}</p>}
                  <p>📂 {item.grupo}</p>
                  <p><strong>Estado:</strong> <span className={`estado-ficha estado-${normalizar(item.estado_publicacion)}`}>{etiquetaEstadoNegocio(item)}</span></p>
                  <p>🔧 {Array.isArray(item.especialidades) ? item.especialidades.filter((e) => !esEspecialidadOtros(e)).join(", ") : item.especialidad}</p>
                  {item.otroEspecialidad && <p>✏️ Otro: {item.otroEspecialidad}</p>}
                  <p>📍 {item.barrio}</p>
                  <div className="admin-acciones">
                    <button type="button" onClick={() => editarNegocio(indiceReal)}>✏️ Editar</button>
                    {normalizar(item.estado_publicacion) === "pendiente" ? (
                      <button type="button" disabled={accionesFichaOcupadas.has(item.id) || migracionPublicacionLista !== true} onClick={() => cambiarEstadoPublicacion(item, "aprobar")}>✅ Aprobar sin publicar</button>
                    ) : normalizar(item.estado_publicacion) === "retirado" ? (
                      <button type="button" disabled={accionesFichaOcupadas.has(item.id) || migracionPublicacionLista !== true} onClick={() => cambiarEstadoPublicacion(item, "reactivar")}>↗️ Reactivar y publicar</button>
                    ) : normalizar(item.estado_publicacion) === "aprobado" && item.visible_publicamente === false ? (
                      <button type="button" disabled={accionesFichaOcupadas.has(item.id) || migracionPublicacionLista !== true} onClick={() => cambiarEstadoPublicacion(item, "publicar")}>🌐 Publicar ficha</button>
                    ) : normalizar(item.estado_publicacion) === "aprobado" ? (
                      <button type="button" disabled={accionesFichaOcupadas.has(item.id) || migracionPublicacionLista !== true} onClick={() => cambiarEstadoPublicacion(item, "retirar")}>⏸️ Retirar del directorio</button>
                    ) : null}
                    <button type="button" className="boton-eliminar" disabled={migracionPublicacionLista !== true} title={migracionPublicacionLista !== true ? "Requiere la migración de control de publicación" : ""} onClick={() => eliminarNegocio(indiceReal)}>🗑️ Eliminar</button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {pantalla === "formulario" && !verSolicitudes && (
        <div>
          <button type="button" onClick={volverMenu}>← Volver</button>
          {editando !== null && (
            <div className="editando-aviso">✏️ <strong>Editando: {negocio.nombreNegocio || negocio.responsable}</strong></div>
          )}
          <h3>{editando !== null ? "Editar negocio" : "Registrar nuevo negocio"}</h3>

          <form onSubmit={guardarNegocio}>
            <label>Nombre del negocio (si tiene)</label>
            <input name="nombreNegocio" value={negocio.nombreNegocio} onChange={cambiarDato} placeholder="Ej: Sala de Belleza Marianne" />

            <label>Nombre de la persona o responsable</label>
            <input name="responsable" value={negocio.responsable} onChange={cambiarDato} placeholder="Ej: Marianne Gómez" required />

            <label>Categoría</label>
            <select name="grupo" value={negocio.grupo} onChange={cambiarDato}>
              {catalogoItems.map(({ nombre }) => <option key={nombre} value={nombre}>{nombre}</option>)}
            </select>

            <label>Especialidades</label>
            <p className="ayuda-horario">Selecciona una o varias opciones.</p>
            <SelectorEspecialidades categoria={negocio.grupo} catalogo={catalogo} seleccionadas={negocio.especialidades} onChange={(especialidades) => { setMensajeGuardadoAdmin(null); setNegocio((actual) => ({ ...actual, especialidades })); setCamposModificados((actual) => new Set([...actual, "especialidades"])); }} />

            {negocio.especialidades.some(esEspecialidadOtros) && (
              <>
                <label>Describe el oficio o servicio seleccionado en «Otros»</label>
                <input name="otroEspecialidad" value={negocio.otroEspecialidad} onChange={cambiarDato} placeholder="Escribe aquí el servicio" required />
              </>
            )}

            <label>Descripción</label>
            <textarea name="descripcion" value={negocio.descripcion} onChange={cambiarDato} placeholder="Describe brevemente los servicios que ofrece" />
            <p className="ayuda-horario">Aquí puedes escribir detalles. Por ejemplo: tintes, balayage, keratina, uñas, maquillaje, reparaciones específicas, tipos de comida, etc.</p>

            <FotoNegocioField
              value={negocio.foto}
              fileName={negocio.fotoNombre}
              onChange={(foto, fotoNombre) => {
                setMensajeGuardadoAdmin(null);
                setNegocio((actual) => ({ ...actual, foto, fotoNombre }));
                setCamposModificados((actual) => new Set([...actual, "foto"]));
              }}
              onProcessingChange={setFotoProcesandoAdmin}
              disabled={guardandoNegocio}
            />
            {!negocio.foto && <div className="admin-foto-predeterminada"><small>Si dejas este campo vacío, se mostrará la imagen general.</small><img src="/logo.png.png" alt="Imagen general predeterminada de Talentosos Somos Todos" /></div>}

            <label>Barrio</label>
            <input name="barrio" value={negocio.barrio} onChange={cambiarDato} placeholder="Ej: El Rocío" required />

            <label>Tipo de atención</label>
            <select name="tipoAtencion" value={negocio.tipoAtencion} onChange={cambiarDato}>
      <option>Domicilio</option><option>Local</option><option>Local y domicilio</option><option>Solo WhatsApp</option><option>Domicilio y WhatsApp</option><option>Local y WhatsApp</option><option>Local, domicilio y WhatsApp</option>
            </select>

            {requiereDireccionLocal(negocio.tipoAtencion) && <>
              <label>Dirección</label>
              <input name="direccion" value={negocio.direccion} onChange={cambiarDato} placeholder="Dirección, conjunto o referencia" required />
            </>}

            <label className={negocio.telefono && !telefonoTieneFormatoValido(negocio.telefono) ? "campo-admin-error" : "campo-admin"}>Teléfono / WhatsApp
              <input name="telefono" value={negocio.telefono ?? ""} onChange={cambiarDato} placeholder="Ej: 3156206209" />
              {negocio.telefono && !telefonoTieneFormatoValido(negocio.telefono) && <span className="error-campo" role="alert">El número guardado no cumple el formato de celular esperado. Se conserva tal como está si no lo cambias.</span>}
            </label>

            <HorarioAtencionForm value={negocio} onChange={cambiarHorario} onHorarioChange={cambiarHorario} onConfirmarCorreccion={confirmarCorreccionHorario} disabled={guardandoNegocio} mostrarAdvertencias administracion />

            {mensajeGuardadoAdmin && <p className={`mensaje-inscripcion ${mensajeGuardadoAdmin.tipo === "error" ? "error" : "guardado-exito"}`} role={mensajeGuardadoAdmin.tipo === "error" ? "alert" : "status"}>{mensajeGuardadoAdmin.texto}</p>}
            <button type="submit" disabled={guardandoNegocio || fotoProcesandoAdmin || (editando !== null && camposModificados.size === 0)}>{fotoProcesandoAdmin ? "Comprimiendo foto…" : guardandoNegocio ? "Guardando…" : editando !== null ? "💾 Guardar cambios" : "💾 Guardar negocio"}</button>
            {editando !== null && <button type="button" className="boton-cancelar" onClick={volverMenu}>Cancelar edición</button>}
          </form>
        </div>
      )}
    </div>
  );
}

export default Admin;
