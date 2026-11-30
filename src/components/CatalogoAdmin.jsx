import { useRef, useState } from "react";
import { supabase } from "../supabase";
import { agregarCategoriaCatalogo, agregarEspecialidadCatalogo, guardarBorradorCatalogo, leerBorradorCatalogo, limpiarBorradorCatalogo } from "../data/catalogo";

export default function CatalogoAdmin({ categorias, persistido, onRecargar, onCatalogoChange }) {
  const [borrador, setBorrador] = useState(() => leerBorradorCatalogo(globalThis.localStorage));
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const ocupadoRef = useRef(false);
  const nombreCategoria = borrador.nombreCategoria;
  const categoriaId = borrador.categoriaId;
  const nombreEspecialidad = borrador.nombreEspecialidad;

  const actualizarBorrador = (cambios) => {
    const siguiente = { ...borrador, ...cambios };
    setBorrador(siguiente);
    guardarBorradorCatalogo(globalThis.localStorage, siguiente);
  };

  const limpiarCampos = () => {
    const vacio = { nombreCategoria: "", categoriaId: "", nombreEspecialidad: "" };
    setBorrador(vacio); limpiarBorradorCatalogo(globalThis.localStorage); setMensaje(""); setError("");
  };

  const agregarCategoria = async (event) => {
    event.preventDefault();
    if (ocupadoRef.current) return;
    ocupadoRef.current = true; setError(""); setMensaje(""); setOcupado(true);
    try {
      const creada = await agregarCategoriaCatalogo(supabase, nombreCategoria);
      const nombre = creada.nombre || nombreCategoria.trim();
      onCatalogoChange?.((actual) => actual.some((item) => String(item.id) === String(creada.id))
        ? actual
        : [...actual, { id: creada.id, nombre, especialidades: [] }]);
      actualizarBorrador({ nombreCategoria: "", categoriaId: String(creada.id) });
      setMensaje(`Categoría “${nombre}” guardada. Ya está seleccionada y puedes agregarle especialidades.`);
      try {
        const resultado = await onRecargar();
        if (resultado?.persistido && !resultado.categorias.some((item) => String(item.id) === String(creada.id))) {
          onCatalogoChange?.((actual) => actual.some((item) => String(item.id) === String(creada.id)) ? actual : [...actual, { id: creada.id, nombre, especialidades: [] }]);
        }
      } catch {
        setMensaje(`Categoría “${nombre}” guardada y disponible para agregar especialidades. La actualización del listado se reintentará al volver a abrir el módulo.`);
      }
    } catch (e) { setError(e.message || "No se pudo agregar la categoría. El texto quedó guardado para que puedas intentarlo de nuevo."); }
    finally { ocupadoRef.current = false; setOcupado(false); }
  };

  const agregarEspecialidad = async (event) => {
    event.preventDefault();
    if (ocupadoRef.current) return;
    ocupadoRef.current = true; setError(""); setMensaje(""); setOcupado(true);
    try {
      const creada = await agregarEspecialidadCatalogo(supabase, categoriaId, nombreEspecialidad);
      onCatalogoChange?.((actual) => actual.map((item) => String(item.id) !== String(categoriaId)
        ? item
        : { ...item, especialidades: item.especialidades.some((especialidad) => String(especialidad.id) === String(creada.id)) ? item.especialidades : [...item.especialidades, creada] }));
      actualizarBorrador({ nombreEspecialidad: "" }); setMensaje("Especialidad guardada correctamente. Ya aparece en los formularios.");
      try {
        const resultado = await onRecargar();
        if (resultado?.persistido && !resultado.categorias.some((item) => String(item.id) === String(categoriaId) && item.especialidades.some((especialidad) => String(especialidad.id) === String(creada.id)))) {
          onCatalogoChange?.((actual) => actual.map((item) => String(item.id) === String(categoriaId) && !item.especialidades.some((especialidad) => String(especialidad.id) === String(creada.id)) ? { ...item, especialidades: [...item.especialidades, creada] } : item));
        }
      } catch {
        setMensaje("Especialidad guardada correctamente. Ya está disponible aquí; el listado completo se actualizará al volver a abrir el módulo.");
      }
    } catch (e) { setError(e.message || "No se pudo agregar la especialidad. El texto quedó guardado para que puedas intentarlo de nuevo."); }
    finally { ocupadoRef.current = false; setOcupado(false); }
  };

  return (
    <section className="catalogo-admin">
      <h3>Catálogo de categorías y especialidades</h3>
      <p>Este catálogo alimenta el formulario público y la edición administrativa. Aquí solo se agregan opciones; las existentes no se eliminan ni se renombran.</p>
      <button type="button" className="boton-cancelar" onClick={limpiarCampos} disabled={ocupado}>Limpiar borradores</button>
      {!persistido && <div className="resumen-avisos" role="status"><strong>Falta preparar el almacenamiento seguro en Supabase.</strong><p>Para activar la edición del catálogo, revisa y ejecuta después la migración <code>20261119000200_catalogo_administrable.sql</code>. El formulario seguirá usando temporalmente las opciones existentes.</p></div>}
      <div className="catalogo-formularios">
        <form className="form-inscripcion" onSubmit={agregarCategoria}>
          <h4>Agregar categoría</h4>
          <label className="campo-inscripcion"><span>Nombre de la categoría</span><input value={nombreCategoria} onChange={(e) => actualizarBorrador({ nombreCategoria: e.target.value })} maxLength={80} required disabled={!persistido || ocupado} placeholder="Ej. Creadores digitales" /></label>
          <button type="submit" disabled={!persistido || ocupado}>{ocupado ? "Guardando…" : "Agregar categoría"}</button>
        </form>
        <form className="form-inscripcion" onSubmit={agregarEspecialidad}>
          <h4>Agregar especialidad</h4>
          <label className="campo-inscripcion"><span>Categoría</span><select value={categoriaId} onChange={(e) => actualizarBorrador({ categoriaId: e.target.value })} disabled={!persistido || ocupado} required><option value="">Selecciona una categoría</option>{categorias.filter((item) => item.id !== null).map((item) => <option key={item.id} value={item.id}>{item.nombre}</option>)}</select></label>
          <label className="campo-inscripcion"><span>Nombre de la especialidad</span><input value={nombreEspecialidad} onChange={(e) => actualizarBorrador({ nombreEspecialidad: e.target.value })} maxLength={80} required disabled={!persistido || ocupado} placeholder="Ej. Community manager" /></label>
          <button type="submit" disabled={!persistido || ocupado}>{ocupado ? "Guardando…" : "Agregar especialidad"}</button>
        </form>
      </div>
      {error && <p className="mensaje-inscripcion error" role="alert">{error}</p>}
      {mensaje && <p className="mensaje-inscripcion" role="status">{mensaje}</p>}
      <div className="catalogo-lista"><h4>Opciones existentes</h4>{categorias.map((categoria) => <article className="admin-negocio" key={categoria.nombre}><strong>{categoria.nombre}</strong><p>{categoria.especialidades.map((item) => item.nombre).join(" · ") || "Sin especialidades todavía"}</p></article>)}</div>
    </section>
  );
}
