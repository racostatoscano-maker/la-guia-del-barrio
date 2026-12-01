import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import { esEspecialidadOtros, SUBCATEGORIAS } from "../data/categorias";
import { CATEGORIA_PERSONALIZADA, combinarDatosCorregidosSolicitud, confirmarCorreccionHorarioAdmin, correccionesHorarioPendientesConfirmacion, datosNegocioDesdeFormulario, erroresHorarioParaAprobar, formularioDesdeSolicitud, marcarCorreccionHorarioAdmin, requiereDireccionLocal, validarFormularioNegocio } from "../data/inscripciones";
import SelectorEspecialidades from "./SelectorEspecialidades";
import HorarioAtencionForm from "./HorarioAtencionForm";
import FotoNegocioField from "./FotoNegocioField";
import { combinarFormularioConFichaPublicada, construirPatchEdicionNegocio, resolverTelefonoParaGuardar, telefonoDesdeNegocio } from "../data/edicionNegocio";
import { guardarBorradorSolicitud, guardarContextoSolicitudes, limpiarBorradorSolicitud, leerBorradorSolicitud } from "../data/solicitudDraft";
import { crearFichaPendienteDesdeInscripcion } from "../data/gestionNegocios";

function archivoDesdeDataUrl(dataUrl) {
  const [meta, contenido] = dataUrl.split(",");
  const mime = meta.match(/data:(.*?);base64/)?.[1] || "image/webp";
  const binario = atob(contenido);
  return new Blob([Uint8Array.from(binario, (caracter) => caracter.charCodeAt(0))], { type: mime });
}

function superponerDatosPublicados(formActual, filaNegocio) {
  const publicados = formularioDesdeSolicitud(filaNegocio);
  const combinado = combinarFormularioConFichaPublicada(formActual, publicados);
  combinado.telefono = telefonoDesdeNegocio(filaNegocio) || formActual.telefono || "";
  combinado.foto = filaNegocio.foto_url || formActual.foto || "";
  return combinado;
}

export default function SolicitudesAdmin({ onAprobada, catalogo = SUBCATEGORIAS, habilitarAprobacion = false }) {
  const [estadoVista, setEstadoVista] = useState("pendiente");
  const [solicitudes, setSolicitudes] = useState([]);
  const [seleccionada, setSeleccionada] = useState(null);
  const [formulario, setFormulario] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [fotoProcesando, setFotoProcesando] = useState(false);
  const [error, setError] = useState("");
  const [camposModificados, setCamposModificados] = useState(() => new Set());
  const [negociosDisponibles, setNegociosDisponibles] = useState([]);
  const [negocioVinculadoId, setNegocioVinculadoId] = useState("");
  const [mensajeGuardado, setMensajeGuardado] = useState("");
  const [avisoBorrador, setAvisoBorrador] = useState("");
  const guardandoRef = useRef(false);
  const erroresFormulario = formulario ? {
    ...validarFormularioNegocio(formulario, catalogo),
    ...(seleccionada?.estado === "pendiente" ? erroresHorarioParaAprobar(formulario) : {}),
    ...Object.fromEntries(correccionesHorarioPendientesConfirmacion(formulario).map((campo) => [campo, "Confirma la corrección de este horario antes de guardarlo o aprobarlo."])),
  } : {};

  const actualizarContexto = (vista, estado = estadoVista, solicitudId = null) => {
    guardarContextoSolicitudes(undefined, { vista, seccion: "solicitudes", estadoVista: estado, solicitudId: solicitudId === null ? null : String(solicitudId) });
  };
  const tieneCambiosSinGuardar = () => {
    const vinculoOriginal = seleccionada?.negocio_id ?? seleccionada?.datos?.negocioId ?? seleccionada?.datos?.negocio_id ?? "";
    const vinculoCambio = seleccionada?.estado === "aprobado" && negocioVinculadoId && String(negocioVinculadoId) !== String(vinculoOriginal);
    return Boolean(seleccionada && (camposModificados.size > 0 || vinculoCambio));
  };

  const cargar = useCallback(async () => {
    setCargando(true);
    const { data, error: consultaError } = await supabase.from("inscripciones").select("*").eq("estado", estadoVista).order("creado_en", { ascending: false });
    if (consultaError) setError(consultaError.message); else { setError(""); setSolicitudes(data || []); }
    setCargando(false);
  }, [estadoVista]);
  useEffect(() => { cargar(); }, [cargar]);

  useEffect(() => {
    // Entrar al módulo siempre abre la lista; los borradores se retoman desde su fila.
    actualizarContexto("lista", "pendiente");
  }, []);

  useEffect(() => {
    if (!seleccionada || !formulario) return undefined;
    const tieneCambios = tieneCambiosSinGuardar();
    if (tieneCambios) {
      const guardado = guardarBorradorSolicitud(undefined, seleccionada.id, seleccionada.estado, formulario, camposModificados, negocioVinculadoId);
      setAvisoBorrador(guardado ? "Borrador local guardado automáticamente para esta solicitud." : "No se pudo guardar el borrador local. Guarda las correcciones en Supabase antes de salir.");
    } else setAvisoBorrador("");
    return undefined;
  }, [seleccionada, formulario, camposModificados, negocioVinculadoId]);

  useEffect(() => {
    if (!seleccionada || !formulario || !tieneCambiosSinGuardar()) return undefined;
    const advertir = (event) => {
      if (!guardarBorradorSolicitud(undefined, seleccionada.id, seleccionada.estado, formulario, camposModificados, negocioVinculadoId)) {
        setAvisoBorrador("No se pudo guardar el borrador local. Guarda las correcciones en Supabase antes de salir.");
      }
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", advertir);
    return () => window.removeEventListener("beforeunload", advertir);
  }, [seleccionada, formulario, camposModificados, negocioVinculadoId]);

  const abrir = async (solicitud, retomarBorrador = false) => {
    actualizarContexto("edicion", estadoVista, solicitud.id);
    let formularioBase = formularioDesdeSolicitud(solicitud.datos);
    let errorCarga = "";
    const id = solicitud.negocio_id ?? solicitud.datos?.negocioId ?? solicitud.datos?.negocio_id ?? "";
    let negocios = [];
    if (solicitud.estado === "aprobado" && id) {
      const { data, error: consultaError } = await supabase.from("negocios").select("*").eq("id", id).maybeSingle();
      if (consultaError) errorCarga = `No se pudo cargar la ficha publicada ${id}: ${consultaError.message}`;
      else if (data) formularioBase = superponerDatosPublicados(formularioBase, data);
    } else if (solicitud.estado === "aprobado") {
      const { data, error: listaError } = await supabase.from("negocios").select("*").eq("estado_publicacion", "aprobado").order("id");
      if (listaError) errorCarga = `No se pudieron cargar las fichas para vincular: ${listaError.message}`;
      else negocios = data || [];
    }
    const horariosReferenciaAdmin = Object.fromEntries(["lunesViernes", "sabado", "domingo", "horarioFestivos"].map((campo) => [campo, formularioBase[campo] || ""]));
    formularioBase = { ...formularioBase, horariosReferenciaAdmin, horariosCorreccionPendienteAdmin: {} };
    const borrador = retomarBorrador ? leerBorradorSolicitud(undefined, solicitud.id, solicitud.estado) : null;
    const formularioRestaurado = borrador ? { ...formularioBase, ...borrador.formulario } : formularioBase;
    setSeleccionada(solicitud); setFormulario(formularioRestaurado);
    setCamposModificados(new Set(borrador?.camposModificados || []));
    setNegocioVinculadoId(String(borrador?.negocioVinculadoId || id));
    setNegociosDisponibles(negocios); setError(errorCarga); setMensajeGuardado("");
    actualizarContexto("edicion", estadoVista, solicitud.id);
    if (borrador) setMensajeGuardado("Se retomó el borrador local de esta solicitud.");
  };
  const seleccionarNegocioPublicado = (id) => {
    setMensajeGuardado("");
    setNegocioVinculadoId(id);
    const fila = negociosDisponibles.find((item) => String(item.id) === String(id));
    if (fila) setFormulario((actual) => superponerDatosPublicados(actual, fila));
  };
  const volverALista = () => {
    const guardadoEnSupabase = seleccionada?.estado === "pendiente" && mensajeGuardado === "Correcciones guardadas correctamente. La solicitud sigue pendiente.";
    if (tieneCambiosSinGuardar() && !guardadoEnSupabase) {
      if (!window.confirm("Hay cambios sin guardar en Supabase. Se conservarán como borrador local, asociado solo a esta solicitud. ¿Quieres volver a la lista?")) return;
      guardarBorradorSolicitud(undefined, seleccionada.id, seleccionada.estado, formulario, camposModificados, negocioVinculadoId);
    }
    actualizarContexto("lista", estadoVista);
    setSeleccionada(null); setFormulario(null); setCamposModificados(new Set()); setMensajeGuardado("");
  };
  const cambiarEstadoVista = (estado) => {
    setEstadoVista(estado);
    actualizarContexto("lista", estado);
  };
  const cambiar = (name, value) => {
    setMensajeGuardado("");
    setFormulario((actual) => {
      const siguiente = { ...actual, [name]: value, ...(name === "grupo" ? { especialidades: [], otroEspecialidad: "" } : {}) };
      if (["lunesViernes", "descansaSemana", "diasDescanso"].includes(name)) siguiente.horarioSemanaLegacy = null;
      if (name === "grupo") { siguiente.especialidades = []; siguiente.otroEspecialidad = ""; }
      if (name === "descansaSemana" && value === "No descansa") siguiente.diasDescanso = [];
      if (name === "atiendeSabado" && value === "No atiende") siguiente.sabado = "";
      if (name === "atiendeDomingo" && value === "No atiende") siguiente.domingo = "";
      if (name === "festivos" && value === "No atiende") siguiente.horarioFestivos = "";
      return siguiente;
    });
    setCamposModificados((actual) => new Set([...actual, name, ...(name === "grupo" ? ["especialidades", "otroEspecialidad"] : [])]));
  };
  const cambiarHorario = (name, value) => {
    setMensajeGuardado("");
    setFormulario((actual) => marcarCorreccionHorarioAdmin(actual, name, value));
    setCamposModificados((actual) => new Set([...actual, name]));
  };
  const confirmarCorreccionHorario = (name, value) => {
    setMensajeGuardado("");
    setFormulario((actual) => confirmarCorreccionHorarioAdmin(actual, name, value));
    setCamposModificados((actual) => new Set([...actual, name, "horariosOriginalesAdmin"]));
  };
  const guardar = async () => {
    if (!seleccionada || guardandoRef.current) return false;
    if (correccionesHorarioPendientesConfirmacion(formulario).length) {
      setError("Confirma cada corrección de horario antes de guardarla.");
      return false;
    }
    guardandoRef.current = true;
    setOcupado(true);
    setError(""); setMensajeGuardado("");
    try {
      let solicitudActual = seleccionada;
      let negocioPublicadoId = null;
      let telefonoPublicadoOriginal = "";
      if (seleccionada.estado === "aprobado") {
        if (!Object.hasOwn(seleccionada, "negocio_id")) throw new Error("El vínculo por ID aún no está configurado en la base. Aplica la migración local 20261119000100_vincular_inscripciones_negocios.sql antes de guardar fichas aprobadas.");
        const idGuardado = seleccionada.negocio_id ?? seleccionada.datos?.negocioId ?? seleccionada.datos?.negocio_id ?? "";
        const idDestino = idGuardado || negocioVinculadoId;
        if (!idDestino) throw new Error("Selecciona por identificador la ficha publicada correspondiente antes de guardar.");
        const { data: negocioPublicado, error: buscarError } = await supabase.from("negocios").select("*").eq("id", idDestino).maybeSingle();
        if (buscarError) throw buscarError;
        if (!negocioPublicado) throw new Error("No existe un negocio publicado con ese identificador; no guardé cambios.");
        negocioPublicadoId = negocioPublicado.id;
        telefonoPublicadoOriginal = telefonoDesdeNegocio(negocioPublicado);
        if (!seleccionada.negocio_id) {
          const datosConVinculo = { ...solicitudActual.datos, negocioId: negocioPublicadoId };
          const { error: vinculoError } = await supabase.from("inscripciones").update({ negocio_id: negocioPublicadoId, datos: datosConVinculo }).eq("id", seleccionada.id).eq("estado", "aprobado");
          if (vinculoError) throw vinculoError;
          solicitudActual = { ...seleccionada, negocio_id: negocioPublicadoId, datos: datosConVinculo };
          setSeleccionada(solicitudActual);
        }
        const telefonoSeguro = resolverTelefonoParaGuardar(formulario.telefono, telefonoPublicadoOriginal || telefonoDesdeNegocio(seleccionada.datos));
        const datosNegocio = { ...datosNegocioDesdeFormulario({ ...formulario, telefono: telefonoSeguro }), telefono: telefonoSeguro };
        const patch = construirPatchEdicionNegocio(datosNegocio, camposModificados, negocioPublicado.horario || {});
        if (Object.keys(patch).length) {
          const { error: actualizarNegocioError } = await supabase.from("negocios").update(patch).eq("id", negocioPublicado.id);
          if (actualizarNegocioError) throw actualizarNegocioError;
        }
      }

      const datosActualizados = combinarDatosCorregidosSolicitud(solicitudActual.datos, formulario, camposModificados);
      if (camposModificados.has("telefono") && !String(formulario.telefono || "").trim()) {
        datosActualizados.telefono = telefonoPublicadoOriginal || telefonoDesdeNegocio(solicitudActual.datos);
      }
      if (negocioPublicadoId) datosActualizados.negocioId = negocioPublicadoId;
      const valoresSolicitud = { datos: datosActualizados };
      if (seleccionada.estado === "aprobado") valoresSolicitud.negocio_id = negocioPublicadoId;
      const { error: guardarError } = await supabase.from("inscripciones").update(valoresSolicitud).eq("id", seleccionada.id).eq("estado", seleccionada.estado);
      if (guardarError) throw guardarError;
      limpiarBorradorSolicitud(undefined, seleccionada.id);
      setSeleccionada({ ...seleccionada, datos: datosActualizados, negocio_id: negocioPublicadoId ?? seleccionada.negocio_id }); setFormulario(formularioDesdeSolicitud(datosActualizados)); setCamposModificados(new Set()); setNegocioVinculadoId(String(negocioPublicadoId || ""));
      await cargar(); await onAprobada?.(); setError("");
      setMensajeGuardado(seleccionada.estado === "aprobado" ? "Cambios guardados correctamente en la ficha aprobada." : "Correcciones guardadas correctamente. La solicitud sigue pendiente.");
      return true;
    } catch (guardarError) { setError(guardarError.message || "No se pudieron guardar las correcciones."); return false; }
    finally { guardandoRef.current = false; setOcupado(false); }
  };
  const rechazar = async () => {
    if (!seleccionada || !window.confirm("¿Rechazar esta inscripción?")) return;
    setOcupado(true);
    const { data: usuarioSesion } = await supabase.auth.getUser();
    const { error: accionError } = await supabase.from("inscripciones").update({ estado: "rechazado", datos: formulario, revisado_en: new Date().toISOString(), revisado_por: usuarioSesion.user?.id }).eq("id", seleccionada.id).eq("estado", "pendiente");
    setOcupado(false);
    if (accionError) { setError(accionError.message); return; }
    limpiarBorradorSolicitud(undefined, seleccionada.id);
    actualizarContexto("lista", estadoVista);
    setSeleccionada(null); setFormulario(null); await cargar();
  };
  const aprobar = async () => {
    if (!seleccionada) return;
    if (Object.keys(erroresFormulario).length) { setError("Corrige los campos marcados en rojo antes de aprobar."); return; }
    setOcupado(true); setError("");
    try {
      if (camposModificados.size > 0) {
        const datosInscripcion = combinarDatosCorregidosSolicitud(seleccionada.datos, formulario, camposModificados);
        const { error: guardarDatosError } = await supabase.from("inscripciones").update({ datos: datosInscripcion }).eq("id", seleccionada.id).eq("estado", "pendiente");
        if (guardarDatosError) throw guardarDatosError;
      }
      const datos = datosNegocioDesdeFormulario(formulario);
      const { data: negocioPublicado, error: aprobarError } = await supabase.rpc("admin_aprobar_inscripcion", { p_inscripcion_id: seleccionada.id, p_datos_negocio: datos });
      if (aprobarError) throw aprobarError;
      limpiarBorradorSolicitud(undefined, seleccionada.id);
      actualizarContexto("lista", estadoVista);
      setSeleccionada(null); setFormulario(null); await cargar(); await onAprobada?.();
      if (formulario.foto && negocioPublicado?.id) {
        try {
          const mimeFoto = formulario.foto.match(/^data:([^;]+);base64,/i)?.[1] || "image/webp";
          const extensionFoto = mimeFoto === "image/png" ? "png" : mimeFoto === "image/jpeg" ? "jpg" : "webp";
          const ruta = `aprobados/${crypto.randomUUID()}.${extensionFoto}`;
          const { error: cargaError } = await supabase.storage.from("talentosos-negocios-aprobados").upload(ruta, archivoDesdeDataUrl(formulario.foto), { contentType: mimeFoto, upsert: false });
          if (cargaError) throw cargaError;
          const fotoUrl = supabase.storage.from("talentosos-negocios-aprobados").getPublicUrl(ruta).data.publicUrl;
          const { error: actualizarError } = await supabase.from("negocios").update({ foto_url: fotoUrl }).eq("id", negocioPublicado.id).eq("estado_publicacion", "aprobado");
          if (actualizarError) throw actualizarError;
          await onAprobada?.();
        } catch (fotoError) { setError(`La inscripción se aprobó, pero no se pudo publicar su foto: ${fotoError.message}`); }
      }
    } catch (accionError) { setError(accionError.message || "No fue posible aprobar la inscripción."); }
    finally { setOcupado(false); }
  };

  const crearFichaPendiente = async () => {
    if (!seleccionada || seleccionada.estado !== "aprobado") return;
    const idVinculado = seleccionada.negocio_id ?? seleccionada.datos?.negocioId ?? seleccionada.datos?.negocio_id;
    if (idVinculado) return;
    const nombre = formulario.nombreNegocio || formulario.actividadPersonalizada || formulario.responsable || "esta inscripción";
    if (!window.confirm(`Crear una ficha pendiente para “${nombre}” usando los datos ya guardados. La inscripción original no se modificará y la ficha no se publicará.`)) return;

    setOcupado(true); setError(""); setMensajeGuardado("");
    try {
      const datos = datosNegocioDesdeFormulario(formulario, /^https?:\/\//i.test(formulario.foto || "") ? formulario.foto : "");
      // Copia las cadenas personales exactamente como están guardadas en la solicitud.
      datos.nombre_negocio = formulario.nombreNegocio ?? "";
      datos.responsable = formulario.responsable ?? "";
      datos.telefono = formulario.telefono ?? "";
      datos.direccion = formulario.direccion ?? "";
      datos.barrio = formulario.barrio ?? "";
      datos.descripcion = formulario.descripcion ?? "";
      const ficha = await crearFichaPendienteDesdeInscripcion(supabase, seleccionada.id, datos);
      setSeleccionada((actual) => ({ ...actual, negocio_id: ficha.id }));
      setMensajeGuardado("Se creó la ficha vinculada en estado pendiente. La solicitud original permanece intacta y no se publicó.");
      await cargar();
      await onAprobada?.();
    } catch (crearError) {
      setError(crearError.message || "No se pudo crear la ficha pendiente.");
    } finally { setOcupado(false); }
  };

  const campo = (label, name, { multiline = false, options = null, required = false } = {}) => (
    <label className={`campo-inscripcion ${erroresFormulario[name] ? "con-error" : ""}`} key={name}>
      <span>{label}{required ? " *" : ""}</span>
      {multiline ? <textarea disabled={seleccionada.estado === "rechazado"} rows={3} value={formulario[name] || ""} onChange={(e) => cambiar(name, e.target.value)} />
        : options ? <select disabled={seleccionada.estado === "rechazado"} value={formulario[name] || ""} onChange={(e) => cambiar(name, e.target.value)}>{options.map((option) => <option key={option} value={option}>{option || "Selecciona una opción"}</option>)}</select>
          : <input disabled={seleccionada.estado === "rechazado"} value={formulario[name] || ""} onChange={(e) => cambiar(name, e.target.value)} />}
      {erroresFormulario[name] && <span className="error-campo" role="alert">{erroresFormulario[name]}</span>}
    </label>
  );

  if (seleccionada && formulario) return (
    <section className="solicitudes-admin">
      <button type="button" className="boton-cancelar" onClick={volverALista}>{seleccionada.estado === "pendiente" ? "← Volver a solicitudes pendientes" : "← Volver a inscripciones"}</button>
      <h3>{seleccionada.estado === "pendiente" ? "Revisar inscripción" : seleccionada.estado === "aprobado" ? "Editar ficha aprobada" : "Inscripción rechazada"}</h3>
      <p>Recibida: {new Date(seleccionada.creado_en).toLocaleString("es-CO")}</p>
      {avisoBorrador && <p className="aviso-horario-libre" role="status">{avisoBorrador}</p>}
      {seleccionada.estado === "aprobado" && (() => {
        const idGuardado = seleccionada.negocio_id ?? seleccionada.datos?.negocioId ?? seleccionada.datos?.negocio_id ?? "";
        return idGuardado ? <p className="vinculo-negocio">Ficha vinculada por ID: <strong>{idGuardado}</strong></p> : <><label className="campo-inscripcion"><span>Vincula esta solicitud con su ficha publicada por ID *</span><select value={negocioVinculadoId} onChange={(event) => seleccionarNegocioPublicado(event.target.value)}><option value="">Selecciona el negocio correcto</option>{negociosDisponibles.map((item) => <option key={item.id} value={item.id}>ID {item.id} · {item.nombre_negocio || item.responsable || "Sin nombre"} · {item.telefono || "Sin teléfono"}</option>)}</select><small>Elige el identificador de la ficha; no se vincula por una coincidencia automática de nombre o teléfono.</small></label><div className="acciones-solicitud"><button type="button" disabled={!habilitarAprobacion || ocupado || fotoProcesando} onClick={crearFichaPendiente}>Crear ficha pendiente con estos datos</button></div><small>Esto conserva intacta la solicitud aprobada; crea una ficha privada que deberás revisar y aprobar antes de publicarla.</small></>;
      })()}
      {seleccionada.estado !== "pendiente" && formulario.foto && <img className="vista-previa-inscripcion" src={formulario.foto} alt="Foto enviada con la inscripción" />}
      <div className="form-inscripcion">
        {seleccionada.estado === "pendiente" && <FotoNegocioField
          value={formulario.foto}
          fileName={formulario.fotoNombre}
          onChange={(foto, fotoNombre) => { cambiar("foto", foto); cambiar("fotoNombre", fotoNombre); }}
          onProcessingChange={setFotoProcesando}
        />}
        {campo("Responsable", "responsable", { required: true })}
        {campo("Nombre del negocio", "nombreNegocio")}
        {campo("Categoría", "grupo", { required: true, options: ["", ...Object.keys(catalogo), ...(formulario.grupo === CATEGORIA_PERSONALIZADA ? [CATEGORIA_PERSONALIZADA] : [])] })}
        {formulario.grupo === CATEGORIA_PERSONALIZADA && campo("Oficio o actividad informado por la persona", "actividadPersonalizada", { required: true })}
        {formulario.grupo !== CATEGORIA_PERSONALIZADA && formulario.grupo && <><SelectorEspecialidades categoria={formulario.grupo} catalogo={catalogo} seleccionadas={formulario.especialidades} onChange={(value) => cambiar("especialidades", value)} disabled={seleccionada.estado === "rechazado"} error={erroresFormulario.especialidades} />{formulario.especialidades.some(esEspecialidadOtros) && campo("Describe el oficio o servicio informado en «Otros»", "otroEspecialidad", { required: true })}</>}
        {campo(formulario.grupo === CATEGORIA_PERSONALIZADA ? "¿Qué hace o qué servicios ofrece?" : "Productos o servicios", "descripcion", { multiline: true, required: true })}
        {campo("Celular y WhatsApp", "telefono", { required: true })}
        {campo("Tipo de atención", "tipoAtencion", { options: ["Domicilio", "Local", "Local y domicilio", "Solo WhatsApp", "Domicilio y WhatsApp", "Local y WhatsApp", "Local, domicilio y WhatsApp"] })}
        {requiereDireccionLocal(formulario.tipoAtencion) && campo("Dirección o ubicación", "direccion", { required: true })}
        {campo("Barrio", "barrio", { required: true })}
        <HorarioAtencionForm value={formulario} onChange={cambiar} onHorarioChange={cambiarHorario} onConfirmarCorreccion={confirmarCorreccionHorario} errores={erroresFormulario} disabled={seleccionada.estado === "rechazado"} mostrarAdvertencias administracion />
        {Object.keys(erroresFormulario).length > 0 && <div className={seleccionada.estado === "pendiente" ? "resumen-errores" : "resumen-avisos"} role="status"><strong>{seleccionada.estado === "pendiente" ? `${Object.keys(erroresFormulario).length} errores que bloquean la aprobación:` : `${Object.keys(erroresFormulario).length} avisos de revisión; la ficha ya está publicada:`}</strong><ul>{Object.values(erroresFormulario).map((texto) => <li key={texto}>{texto}</li>)}</ul></div>}
        {error && <p className="mensaje-inscripcion error" role="alert">{error}</p>}
        {seleccionada.estado === "pendiente" && <>{!habilitarAprobacion && <p className="aviso-horario-libre" role="status">La aprobación separada de la publicación requiere ejecutar la migración de control de publicación en Supabase.</p>}<div className="acciones-solicitud"><button type="button" disabled={ocupado || fotoProcesando} onClick={guardar}>Guardar correcciones</button>{mensajeGuardado === "Correcciones guardadas correctamente. La solicitud sigue pendiente." && <button type="button" disabled={ocupado || fotoProcesando} className="boton-cancelar" onClick={volverALista}>Volver a solicitudes pendientes</button>}<button type="button" disabled={!habilitarAprobacion || ocupado || fotoProcesando || Object.keys(erroresFormulario).length > 0} onClick={aprobar}>Aprobar sin publicar</button><button type="button" disabled={ocupado || fotoProcesando} className="boton-rechazar" onClick={rechazar}>Rechazar</button></div></>}
        {mensajeGuardado && <p className="mensaje-inscripcion guardado-exito" role="status">{mensajeGuardado}</p>}
        {seleccionada.estado === "aprobado" && <div className="acciones-solicitud"><button type="button" disabled={ocupado || (camposModificados.size === 0 && !negocioVinculadoId)} onClick={guardar}>{ocupado ? "Guardando…" : "Guardar cambios en ficha aprobada"}</button></div>}
      </div>
    </section>
  );

  return (
    <section className="solicitudes-admin">
      <div className="solicitudes-titulo"><h3>{estadoVista === "pendiente" ? "Inscripciones pendientes" : estadoVista === "aprobado" ? "Inscripciones aprobadas" : "Inscripciones rechazadas"}</h3><button type="button" disabled={cargando} onClick={cargar}>Actualizar</button></div>
      <div className="filtros-solicitudes">{["pendiente", "aprobado", "rechazado"].map((estado) => <button type="button" className={estadoVista === estado ? "activo" : ""} key={estado} onClick={() => cambiarEstadoVista(estado)}>{estado === "pendiente" ? "Pendientes" : estado === "aprobado" ? "Aprobadas" : "Rechazadas"}</button>)}</div>
      {error && <p className="mensaje-inscripcion error">{error}</p>}
      {cargando ? <p>Cargando inscripciones…</p> : solicitudes.length === 0 ? <p>No hay inscripciones.</p> : solicitudes.map((solicitud) => {
        const datos = formularioDesdeSolicitud(solicitud.datos);
        const problemas = validarFormularioNegocio(datos, catalogo);
        const borradorPendiente = leerBorradorSolicitud(undefined, solicitud.id, solicitud.estado);
        return <article className="admin-negocio" key={solicitud.id}><strong>{datos.nombreNegocio || datos.actividadPersonalizada || datos.grupo || "Inscripción"}</strong><span className={`indicador-errores ${Object.keys(problemas).length ? (estadoVista === "pendiente" ? "hay-errores" : "hay-avisos") : "sin-errores"}`}>{Object.keys(problemas).length ? `${Object.keys(problemas).length} ${estadoVista === "pendiente" ? "errores" : "avisos"}` : "Sin errores"}</span>{borradorPendiente && <span className="aviso-horario-libre">Borrador pendiente</span>}<p>👤 {datos.responsable}</p>{datos.actividadPersonalizada && <p>🧰 Actividad propuesta: {datos.actividadPersonalizada}</p>}<p>📍 {datos.barrio}</p><p>📅 {new Date(solicitud.creado_en).toLocaleDateString("es-CO")}</p>{Object.values(problemas).length > 0 && <p className="errores-resumen-lista">{Object.values(problemas).slice(0, 3).join(" · ")}</p>}<div className="admin-acciones"><button type="button" onClick={() => abrir(solicitud, Boolean(borradorPendiente))}>{borradorPendiente ? "Retomar borrador" : estadoVista === "pendiente" ? "Revisar" : estadoVista === "aprobado" ? "Editar ficha" : "Consultar"}</button></div></article>;
      })}
    </section>
  );
}
