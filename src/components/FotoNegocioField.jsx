import { useEffect, useRef, useState } from "react";
import { bytesDesdeDataUrl, comprimirFotografia, ETIQUETAS_FORMATO_FOTOGRAFIA, formatearPesoFotografia, LIMITE_FOTOGRAFIA_BYTES } from "../data/fotografias";

export default function FotoNegocioField({ value = "", fileName = "", onChange, disabled = false, onProcessingChange }) {
  const inputRef = useRef(null);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [pesoFinal, setPesoFinal] = useState(() => bytesDesdeDataUrl(value));
  const [nombreArchivo, setNombreArchivo] = useState(fileName);

  useEffect(() => {
    setPesoFinal(bytesDesdeDataUrl(value));
    if (fileName) setNombreArchivo(fileName);
    else if (!value) setNombreArchivo("");
  }, [value, fileName]);

  const seleccionar = async (event) => {
    const archivo = event.target.files?.[0];
    // Se limpia el input nativo para que también pueda volver a elegirse el mismo archivo.
    event.target.value = "";
    if (!archivo) return;

    setError("");
    setPesoFinal(null);
    setNombreArchivo(archivo.name);
    setProcesando(true);
    onProcessingChange?.(true);
    try {
      const resultado = await comprimirFotografia(archivo);
      onChange(resultado?.dataUrl || "", archivo.name);
      setPesoFinal(resultado?.sizeBytes ?? null);
    } catch (fallo) {
      // Si falló el reemplazo, se conserva la foto anterior; si no había una,
      // el formulario queda sin foto y puede enviarse normalmente.
      setNombreArchivo(fileName || "");
      setPesoFinal(bytesDesdeDataUrl(value));
      setError((value ? "No se pudo procesar la nueva fotografía; se conserva la anterior. " : "") +
        (fallo.message || "No se pudo procesar la fotografía. Puedes continuar sin foto."));
    } finally {
      setProcesando(false);
      onProcessingChange?.(false);
    }
  };

  const quitar = () => {
    onChange("", "");
    setError("");
    setPesoFinal(null);
    setNombreArchivo("");
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="campo-inscripcion foto-negocio-campo">
      <span>Foto del negocio o productos (opcional)</span>
      <small>
        Máximo {formatearPesoFotografia(LIMITE_FOTOGRAFIA_BYTES)}. Formatos admitidos: {ETIQUETAS_FORMATO_FOTOGRAFIA}.
        {" "}La reducimos automáticamente; HEIC/HEIF no se admite de forma confiable.
      </small>
      <input
        ref={inputRef}
        className="foto-archivo-input-oculto"
        type="file"
        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
        onChange={seleccionar}
        disabled={disabled || procesando}
        aria-label="Seleccionar foto del negocio o productos"
        tabIndex={-1}
        aria-hidden="true"
      />
      <button
        type="button"
        className="boton-foto-seleccionar"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || procesando}
      >
        {procesando ? "Comprimiendo fotografía…" : value ? "Reemplazar fotografía" : "Seleccionar fotografía"}
      </button>
      {nombreArchivo
        ? <small>Archivo seleccionado: <strong>{nombreArchivo}</strong></small>
        : value && <small>Foto recibida anteriormente; el nombre original no está disponible.</small>}
      {procesando && <small role="status">Comprimiendo foto…</small>}
      {!procesando && value && <small className="foto-cargada-ok" role="status">Fotografía cargada correctamente.</small>}
      {!procesando && value && pesoFinal !== null && <small role="status">Peso final después de comprimir: {formatearPesoFotografia(pesoFinal)}.</small>}
      {error && <small className="error-campo" role="alert">{error}</small>}
      {value && <img className="vista-previa-inscripcion" src={value} alt="Vista previa de la foto del negocio o productos" />}
      <button type="button" className="boton-cancelar" onClick={quitar} disabled={disabled || procesando || (!value && !error)}>
        Quitar foto
      </button>
    </div>
  );
}
