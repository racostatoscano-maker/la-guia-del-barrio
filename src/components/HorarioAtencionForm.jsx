import { useEffect, useMemo, useState } from "react";
import { advertenciasHorario } from "../data/inscripciones";
import { MODALIDADES_HORARIO } from "../data/inscripciones";

const DIAS_SEMANA = [
  ["lunes", "Lunes"], ["martes", "Martes"], ["miercoles", "Miércoles"],
  ["jueves", "Jueves"], ["viernes", "Viernes"],
];

function atencionSoloWhatsApp(tipo) { return tipo === "Solo WhatsApp"; }

export default function HorarioAtencionForm({ value, onChange, onHorarioChange, onConfirmarCorreccion, errores = {}, disabled = false, mostrarAdvertencias = false, administracion = false }) {
  const diasDescanso = Array.isArray(value.diasDescanso) ? value.diasDescanso : [];
  const descansa = value.descansaSemana === "Descansa determinados días";
  const trabajaEntreSemana = !descansa || diasDescanso.length < DIAS_SEMANA.length;
  const avisosHorario = useMemo(() => mostrarAdvertencias ? advertenciasHorario(value) : [], [mostrarAdvertencias, value]);
  const [propuestas, setPropuestas] = useState({});
  useEffect(() => {
    setPropuestas((actuales) => {
      const siguientes = { ...actuales };
      let cambio = false;
      avisosHorario.forEach((aviso) => {
        const claveActual = `${aviso.campo}__actualObservado`;
        if (!Object.hasOwn(actuales, aviso.campo) || actuales[claveActual] !== aviso.actual) {
          siguientes[aviso.campo] = aviso.actual;
          siguientes[claveActual] = aviso.actual;
          cambio = true;
        }
      });
      return cambio ? siguientes : actuales;
    });
  }, [avisosHorario]);
  const modoHorario = MODALIDADES_HORARIO.includes(value.modalidadHorario) ? value.modalidadHorario : "Horario fijo";
  const selectorModalidad = administracion && <label className="campo-inscripcion modalidad-horario-admin">
    <span>¿Cómo atiende este negocio?</span>
    <select value={modoHorario} onChange={(event) => onChange("modalidadHorario", event.target.value)} disabled={disabled}>
      {MODALIDADES_HORARIO.map((modalidad) => <option key={modalidad}>{modalidad}</option>)}
    </select>
  </label>;
  if (atencionSoloWhatsApp(value.tipoAtencion)) {
    return <section className="horario-atencion-form"><h3>Horarios de atención</h3>{selectorModalidad}<p className="ayuda-horario">Al atender únicamente por WhatsApp, no necesitas indicar horarios.</p></section>;
  }
  if (administracion && modoHorario !== "Horario fijo") {
    const texto = modoHorario === "Atención con cita previa"
      ? "Este negocio acuerda la hora de atención directamente con cada cliente. No se requieren horarios diarios."
      : "La disponibilidad cambia. El cliente debe consultar cuándo puede ser atendido. No se requieren horarios diarios.";
    return <section className="horario-atencion-form">
      <h3>Horarios de atención</h3>
      {selectorModalidad}
      <p className="ayuda-horario">{texto}</p>
    </section>;
  }
  const campo = (label, nombre, placeholder, requerido = false) => (
    <label className={`campo-inscripcion ${errores[nombre] ? "con-error" : ""}`} key={nombre}>
      <span>{label}{requerido ? " *" : ""}</span>
      <input value={value[nombre] || ""} onChange={(event) => (onHorarioChange || onChange)(nombre, event.target.value)} placeholder={placeholder} disabled={disabled} required={requerido} />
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
      {selectorModalidad}
      <p className="ayuda-horario">Escribe el horario como lo entiendes. La administradora podrá revisarlo y corregirlo antes de publicar.</p>
      {avisosHorario.map((aviso) => (
        <div className="aviso-horario-libre" role="status" key={aviso.campo}>
          <strong>Revisar horario de {aviso.etiqueta}</strong>
          <p>{aviso.mensaje}</p>
          <p><strong>Texto original recibido:</strong> “{aviso.original || "(vacío)"}”</p>
          {aviso.actual !== aviso.original && <p><strong>Texto en revisión:</strong> “{aviso.actual || "(vacío)"}”</p>}
          {aviso.sugerencias.length > 0 && <>
            <p>Opciones orientativas. Revisa cuál coincide con el horario real:</p>
            <div className="sugerencias-horario">{aviso.sugerencias.map((sugerencia) => <button type="button" key={sugerencia.valor} disabled={disabled} onClick={() => setPropuestas((actuales) => ({ ...actuales, [aviso.campo]: sugerencia.valor }))}>{sugerencia.etiqueta}</button>)}</div>
          </>}
          <label className="campo-inscripcion correccion-horario-propuesta">
            <span>Corrección propuesta (puedes modificarla)</span>
            <input value={propuestas[aviso.campo] ?? aviso.actual} onChange={(event) => setPropuestas((actuales) => ({ ...actuales, [aviso.campo]: event.target.value }))} disabled={disabled} />
          </label>
          <button type="button" disabled={disabled || !String(propuestas[aviso.campo] ?? aviso.actual).trim()} onClick={() => onConfirmarCorreccion?.(aviso.campo, String(propuestas[aviso.campo] ?? aviso.actual).trim())}>Confirmar esta corrección</button>
          {aviso.tipo === "confirmar" && <p>La aprobación y el guardado de este cambio quedan pendientes de tu confirmación.</p>}
          {aviso.tipo !== "confirmar" && aviso.sugerencias.length === 0 && <>
            <p>No hay una propuesta segura automática. Escribe la corrección que corresponda y confírmala.</p>
            {aviso.ejemplos?.length > 0 && <p><strong>Ejemplos de formato:</strong> {aviso.ejemplos.join("; ")}. Verifica las horas reales antes de confirmar.</p>}
          </>}
        </div>
      ))}
      {Object.entries(value.horariosOriginalesAdmin || {}).filter(([campo, original]) => original && original !== value[campo]).map(([campo, original]) => {
        const etiqueta = { lunesViernes: "lunes a viernes", sabado: "sábado", domingo: "domingo", horarioFestivos: "festivos" }[campo] || campo;
        return <p className="referencia-horario-original" key={campo}><strong>Referencia original de {etiqueta}:</strong> “{original}”</p>;
      })}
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
