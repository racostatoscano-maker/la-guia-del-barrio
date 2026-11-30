import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import { esEspecialidadOtros, normalizarEspecialidades } from "../data/categorias";
import { CATALOGO_BASE, leerCatalogo, mapaCatalogo } from "../data/catalogo";
import { CATEGORIA_PERSONALIZADA, requiereDireccionLocal, validarFormularioNegocio } from "../data/inscripciones";
import SelectorEspecialidades from "./SelectorEspecialidades";
import HorarioAtencionForm from "./HorarioAtencionForm";
import FotoNegocioField from "./FotoNegocioField";
import { bytesDesdeDataUrl, LIMITE_FOTOGRAFIA_BYTES } from "../data/fotografias";

const vacio = {
  nombreNegocio: "", responsable: "", grupo: "", actividadPersonalizada: "", especialidades: [], otroEspecialidad: "",
  descripcion: "", barrio: "El Rocío", tipoAtencion: "Domicilio", direccion: "", telefono: "",
  lunesViernes: "", descansaSemana: "No descansa", diasDescanso: [],
  atiendeSabado: "No atiende", sabado: "", atiendeDomingo: "No atiende", domingo: "",
  festivos: "No atiende", horarioFestivos: "", foto: "", fotoNombre: "",
};
const nombresCampos = {
  responsable: "Responsable", descripcion: "Productos o servicios", barrio: "Barrio", grupo: "Categoría",
  actividadPersonalizada: "Oficio o actividad", especialidades: "Especialidades", otroEspecialidad: "Descripción de Otros",
  telefono: "Celular y WhatsApp", tipoAtencion: "Tipo de atención", direccion: "Dirección",
  descansaSemana: "Días de descanso", diasDescanso: "Días de descanso", lunesViernes: "Horario de lunes a viernes",
  sabado: "Horario del sábado", domingo: "Horario del domingo", horarioFestivos: "Horario de festivos",
};

export default function Inscripcion() {
  const [formulario, setFormulario] = useState(vacio);
  const [catalogoItems, setCatalogoItems] = useState(CATALOGO_BASE);
  const [errores, setErrores] = useState({});
  const [intentoEnvio, setIntentoEnvio] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [fotoProcesando, setFotoProcesando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const catalogo = mapaCatalogo(catalogoItems);
  const validar = (datos) => validarFormularioNegocio(datos, catalogo, { permitirCategoriaPersonalizada: true, permitirHorarioLibre: true });

  useEffect(() => {
    let activo = true;
    leerCatalogo(supabase).then((resultado) => { if (activo) setCatalogoItems(resultado.categorias); });
    return () => { activo = false; };
  }, []);

  const cambiar = (event) => {
    const { name, value } = event.target;
    const siguiente = { ...formulario, [name]: value, ...(name === "grupo" ? { especialidades: [], otroEspecialidad: "" } : {}) };
    setFormulario(siguiente);
    if (intentoEnvio) setErrores(validar(siguiente));
    else setErrores((anterior) => ({ ...anterior, [name]: "", ...(name === "grupo" ? { especialidades: "", otroEspecialidad: "" } : {}) }));
  };

  const cambiarHorario = (name, value) => {
    const siguiente = { ...formulario, [name]: value };
    if (name === "descansaSemana" && value === "No descansa") siguiente.diasDescanso = [];
    if (name === "atiendeSabado" && value === "No atiende") siguiente.sabado = "";
    if (name === "atiendeDomingo" && value === "No atiende") siguiente.domingo = "";
    if (name === "festivos" && value === "No atiende") siguiente.horarioFestivos = "";
    setFormulario(siguiente);
    if (intentoEnvio) setErrores(validar(siguiente));
  };

  const cambiarEspecialidades = (especialidades) => {
    const siguiente = { ...formulario, especialidades };
    setFormulario(siguiente);
    if (intentoEnvio) setErrores(validar(siguiente));
  };

  const enviar = async (event) => {
    event.preventDefault();
    setError(""); setMensaje("");
    setIntentoEnvio(true);
    const problemas = validar(formulario);
    setErrores(problemas);
    if (Object.keys(problemas).length) return;
    setEnviando(true);
    try {
      const payload = { ...formulario, especialidades: normalizarEspecialidades(formulario.especialidades) };
      if (payload.foto && bytesDesdeDataUrl(payload.foto) > LIMITE_FOTOGRAFIA_BYTES) throw new Error("La foto supera el máximo permitido. Quítala o elige otra; también puedes continuar sin foto.");
      const { error: envioError } = await supabase.from("inscripciones").insert({ datos: payload });
      if (envioError) throw envioError;
      setFormulario(vacio); setErrores({}); setIntentoEnvio(false);
      setMensaje("¡Inscripción enviada! Recibimos tu solicitud y quedó pendiente de revisión y aprobación por la administración antes de publicarse.");
    } catch (envioError) { setError(envioError.message || "No se pudo enviar la inscripción. Intenta nuevamente."); }
    finally { setEnviando(false); }
  };

  const campo = (label, name, options = {}) => (
    <label className={`campo-inscripcion ${errores[name] ? "con-error" : ""}`} key={name}>
      <span>{label}{options.required ? " *" : ""}</span>
      {options.multiline ? <textarea name={name} value={formulario[name]} onChange={cambiar} required={options.required} rows={3} placeholder={options.placeholder || ""} />
        : options.options ? <select name={name} value={formulario[name]} onChange={cambiar} required={options.required}>{options.options.map((option) => <option key={option} value={option}>{option || "Selecciona una opción"}</option>)}</select>
          : <input name={name} value={formulario[name]} onChange={cambiar} required={options.required} placeholder={options.placeholder || ""} type={options.type || "text"} />}
      {errores[name] && <span className="error-campo" role="alert">{errores[name]}</span>}
    </label>
  );

  return (
    <main className="app pagina-inscripcion">
      <a className="enlace-volver" href="/">← Volver al directorio</a>
      <header className="encabezado"><h1>Inscribe tu negocio</h1><p>Comparte lo que ofreces con la comunidad de El Rocío.</p></header>
      <form className="form-inscripcion" onSubmit={enviar} noValidate>
        {campo("Nombre del propietario o responsable", "responsable", { required: true, placeholder: "Tu nombre" })}
        {campo("Nombre del negocio o emprendimiento", "nombreNegocio", { placeholder: "Si tiene nombre" })}
        {campo("Categoría del negocio, oficio o servicio", "grupo", { required: true, options: ["", ...catalogoItems.map(({ nombre }) => nombre), CATEGORIA_PERSONALIZADA] })}
        {formulario.grupo === CATEGORIA_PERSONALIZADA
          ? <>{campo("¿Cuál es su oficio o actividad?", "actividadPersonalizada", { required: true, placeholder: "Ej. Creación de contenido digital" })}{campo("¿Qué hace o qué servicios ofrece?", "descripcion", { required: true, multiline: true, placeholder: "Describe brevemente los productos o servicios" })}</>
          : <>{formulario.grupo && <><SelectorEspecialidades categoria={formulario.grupo} catalogo={catalogo} seleccionadas={formulario.especialidades} onChange={cambiarEspecialidades} error={errores.especialidades} />
          {formulario.especialidades.length > 0 && <p className="resumen-especialidades-seleccionadas" aria-live="polite"><strong>Seleccionaste:</strong> {formulario.especialidades.join(", ")}</p>}
          {formulario.especialidades.some(esEspecialidadOtros) && campo("¿Qué oficio o servicio ofrece?", "otroEspecialidad", { required: true, placeholder: "Ej. Acompañamiento de adultos mayores a citas médicas" })}</>}
          {campo("Productos o servicios que ofreces", "descripcion", { required: true, multiline: true, placeholder: "Cuéntanos brevemente qué ofreces" })}</>}
        {campo("Celular y WhatsApp", "telefono", { required: true, type: "tel", placeholder: "Ej. 300 000 0000" })}
        {campo("Tipo de atención", "tipoAtencion", { options: ["Domicilio", "Local", "Local y domicilio", "Solo WhatsApp", "Domicilio y WhatsApp", "Local y WhatsApp", "Local, domicilio y WhatsApp"] })}
        {requiereDireccionLocal(formulario.tipoAtencion) && campo("Dirección o ubicación", "direccion", { required: true, placeholder: "Dirección, conjunto o referencia" })}
        {campo("Barrio", "barrio", { required: true })}
        <HorarioAtencionForm value={formulario} onChange={cambiarHorario} errores={errores} />
        <FotoNegocioField
          value={formulario.foto}
          fileName={formulario.fotoNombre}
          onChange={(foto, fotoNombre) => setFormulario((actual) => ({ ...actual, foto, fotoNombre }))}
          onProcessingChange={setFotoProcesando}
        />
        {intentoEnvio && Object.keys(errores).length > 0 && <p className="resumen-errores-compacto" role="alert">Revisa estos campos: {Object.keys(errores).map((campo) => nombresCampos[campo] || campo).join(", ")}.</p>}
        <p className="nota-inscripcion"><span className="nota-inscripcion-icono" aria-hidden="true">ⓘ</span><span>Tu inscripción será revisada por la administración antes de publicarse. Al enviarla, quedará pendiente de revisión y aprobación.</span></p>
        {error && <p className="mensaje-inscripcion error" role="alert">{error}</p>}{mensaje && <p className="mensaje-inscripcion guardado-exito" role="status">{mensaje}</p>}
        <button type="submit" disabled={enviando || fotoProcesando}>{fotoProcesando ? "Comprimiendo foto…" : enviando ? "Enviando…" : "Enviar inscripción"}</button>
      </form>
    </main>
  );
}
