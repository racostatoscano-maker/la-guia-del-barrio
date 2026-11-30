import { advertenciasHorario } from "../data/inscripciones";

const DIAS_SEMANA = [
  ["lunes", "Lunes"], ["martes", "Martes"], ["miercoles", "Miércoles"],
  ["jueves", "Jueves"], ["viernes", "Viernes"],
];

function atencionSoloWhatsApp(tipo) { return tipo === "Solo WhatsApp"; }

export default function HorarioAtencionForm({ value, onChange, errores = {}, disabled = false, mostrarAdvertencias = false }) {
  if (atencionSoloWhatsApp(value.tipoAtencion)) {
    return <section className="horario-atencion-form"><h3>Horarios de atención</h3><p className="ayuda-horario">Al atender únicamente por WhatsApp, no necesitas indicar horarios.</p></section>;
  }
  const diasDescanso = Array.isArray(value.diasDescanso) ? value.diasDescanso : [];
  const descansa = value.descansaSemana === "Descansa determinados días";
  const trabajaEntreSemana = !descansa || diasDescanso.length < DIAS_SEMANA.length;
  const campo = (label, nombre, placeholder, requerido = false) => (
    <label className={`campo-inscripcion ${errores[nombre] ? "con-error" : ""}`} key={nombre}>
      <span>{label}{requerido ? " *" : ""}</span>
      <input value={value[nombre] || ""} onChange={(event) => onChange(nombre, event.target.value)} placeholder={placeholder} disabled={disabled} required={requerido} />
      {errores[nombre] && <span className="error-campo" role="alert">{errores[nombre]}</span>}
    </label>
  );

  const selectorDia = (titulo, estadoKey, horarioKey, ejemplo) => (
    <div className="horario-dia-form" key={estadoKey}>
      <label className="campo-inscripcion">
        <span>{titulo}</span>
        <select value={value[estadoKey] || "No atiende"} onChange={(event) => onChange(estadoKey, event.target.value)} disabled={disabled}>
          <option>No atiende</option><option>Atiende</option>
        </select>
      </label>
      {value[estadoKey] === "Atiende" && campo(`Horario de ${titulo.toLowerCase()}`, horarioKey, ejemplo, true)}
    </div>
  );

  return (
    <section className="horario-atencion-form">
      <h3>Horarios de atención</h3>
      <p className="ayuda-horario">Escribe el horario como lo entiendes. La administradora podrá revisarlo y corregirlo antes de publicar.</p>
      {mostrarAdvertencias && advertenciasHorario(value).map((aviso) => (
        <div className="aviso-horario-libre" role="status" key={aviso.campo}>
          <strong>Revisar horario de {aviso.etiqueta}</strong>
          <p>{aviso.mensaje}</p>
          {aviso.tipo === "ambiguo" && <p>Posibles interpretaciones:</p>}
          {aviso.sugerencias.length > 0
            ? <div className="sugerencias-horario">{aviso.sugerencias.map((sugerencia) => <button type="button" key={sugerencia.valor} disabled={disabled} onClick={() => onChange(aviso.campo, sugerencia.valor)}>{aviso.tipo === "ambiguo" ? "Usar " : "Corregir a "}{sugerencia.etiqueta}</button>)}</div>
            : <p>No hay una propuesta automática segura. Puedes corregir el campo directamente; no se inventarán horas.</p>}
        </div>
      ))}
      {value.horarioSemanaLegacy && <div className="resumen-avisos"><strong>Esta ficha antigua tiene horarios distintos por día:</strong><ul>{DIAS_SEMANA.map(([dia, nombre]) => value.horarioSemanaLegacy[dia] && <li key={dia}>{nombre}: {value.horarioSemanaLegacy[dia]}</li>)}</ul><p>Se conservarán mientras no cambies el horario común o los días de descanso.</p></div>}
      {campo("Lunes a viernes", "lunesViernes", "Ej. 8:00 a 12:00 y 2:00 a 6:00", trabajaEntreSemana)}
      <label className="campo-inscripcion">
        <span>Días de descanso</span>
        <select value={value.descansaSemana || "No descansa"} onChange={(event) => onChange("descansaSemana", event.target.value)} disabled={disabled}>
          <option>No descansa</option><option>Descansa determinados días</option>
        </select>
      </label>
      {descansa && <fieldset className={`selector-especialidades ${errores.diasDescanso ? "con-error" : ""}`} disabled={disabled}>
        <legend>Selecciona los días de descanso</legend>
        <div className="lista-especialidades">{DIAS_SEMANA.map(([dia, nombre]) => <label className="opcion-especialidad" key={dia}><input type="checkbox" checked={diasDescanso.includes(dia)} onChange={(event) => onChange("diasDescanso", event.target.checked ? [...diasDescanso, dia] : diasDescanso.filter((actual) => actual !== dia))} /><span>{nombre}</span></label>)}</div>
        {errores.diasDescanso && <span className="error-campo" role="alert">{errores.diasDescanso}</span>}
      </fieldset>}
      <div className="horarios-dias-especiales">
        {selectorDia("Sábado", "atiendeSabado", "sabado", "Ej. 8:00 a 1:00")}
        {selectorDia("Domingo", "atiendeDomingo", "domingo", "Ej. 9:00 a 1:00")}
        {selectorDia("Festivos", "festivos", "horarioFestivos", "Ej. 9:00 a 1:00")}
      </div>
    </section>
  );
}
