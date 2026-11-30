import { normalizarEspecialidades, opcionesEspecialidad, opcionesEspecialidadConGuardadas } from "../data/categorias";

export default function SelectorEspecialidades({ categoria, seleccionadas = [], onChange, disabled = false, error = "", catalogo }) {
  const seleccionadasNormalizadas = normalizarEspecialidades(seleccionadas);
  const opcionesCatalogo = opcionesEspecialidad(categoria, catalogo);
  const opciones = opcionesEspecialidadConGuardadas(categoria, seleccionadasNormalizadas, catalogo);
  const guardadasFueraCatalogo = opciones.filter((opcion) => !opcionesCatalogo.includes(opcion));
  const seleccion = new Set(seleccionadasNormalizadas);

  const alternar = (valor) => {
    const siguiente = seleccion.has(valor)
      ? seleccionadasNormalizadas.filter((item) => item !== valor)
      : [...seleccionadasNormalizadas, valor];
    onChange(siguiente);
  };

  return (
    <fieldset className={`selector-especialidades ${error ? "con-error" : ""}`} disabled={disabled}>
      <legend>Especialidades <span className="marca-obligatorio">*</span></legend>
      <p className="ayuda-horario">Selecciona una o varias opciones de esta categoría.</p>
      {!categoria ? (
        <p className="ayuda-horario">Primero selecciona una categoría.</p>
      ) : opcionesCatalogo.length === 0 ? (
        <p className="ayuda-horario">No hay especialidades configuradas para esta categoría.</p>
      ) : (
        <>
        <div className="lista-especialidades">
          {opcionesCatalogo.map((especialidad) => (
            <label className={`opcion-especialidad${especialidad.toLocaleLowerCase("es").startsWith("otro") ? " opcion-especialidad-otros" : ""}`} key={especialidad}>
              <input
                type="checkbox"
                checked={seleccion.has(especialidad)}
                onChange={() => alternar(especialidad)}
              />
              <span>{especialidad}</span>
            </label>
          ))}
        </div>
        {guardadasFueraCatalogo.length > 0 && <div className="especialidades-guardadas"><strong>Valores guardados en esta ficha</strong><p>Son valores anteriores o personalizados. Puedes conservarlos o quitarlos.</p><div className="lista-especialidades">{guardadasFueraCatalogo.map((especialidad) => <label className="opcion-especialidad" key={`guardada-${especialidad}`}><input type="checkbox" checked={seleccion.has(especialidad)} onChange={() => alternar(especialidad)} /><span>{especialidad}</span></label>)}</div></div>}
        </>
      )}
      {error && <span className="error-campo" role="alert">{error}</span>}
    </fieldset>
  );
}
