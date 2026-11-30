import test from "node:test";
import assert from "node:assert/strict";
import { guardarBorradorSolicitud, guardarContextoSolicitudes, limpiarBorradorSolicitud, leerBorradorSolicitud, leerContextoSolicitudes } from "./solicitudDraft.js";

function memoria() {
  const datos = new Map();
  return {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => datos.set(clave, valor),
    removeItem: (clave) => datos.delete(clave),
  };
}

test("guarda borradores por ID y nunca mezcla solicitudes", () => {
  const storage = memoria();
  const formA = { responsable: "Ana", telefono: "3001111111" };
  const formB = { responsable: "Bea", telefono: "3002222222" };
  guardarBorradorSolicitud(storage, 41, "pendiente", formA, ["responsable"]);
  guardarBorradorSolicitud(storage, 42, "pendiente", formB, ["telefono"]);
  assert.deepEqual(leerBorradorSolicitud(storage, 41, "pendiente").formulario, formA);
  assert.deepEqual(leerBorradorSolicitud(storage, 42, "pendiente").formulario, formB);
  assert.equal(leerBorradorSolicitud(storage, 41, "aprobado"), null);
});

test("recupera contexto de navegación y elimina solamente el borrador confirmado", () => {
  const storage = memoria();
  guardarContextoSolicitudes(storage, { vista: "edicion", estadoVista: "aprobado", solicitudId: "88" });
  assert.deepEqual(leerContextoSolicitudes(storage), { vista: "edicion", estadoVista: "aprobado", solicitudId: "88" });
  guardarBorradorSolicitud(storage, "88", "aprobado", { nombreNegocio: "A" }, ["nombreNegocio"]);
  guardarBorradorSolicitud(storage, "89", "aprobado", { nombreNegocio: "B" }, ["nombreNegocio"]);
  limpiarBorradorSolicitud(storage, "88");
  assert.equal(leerBorradorSolicitud(storage, "88", "aprobado"), null);
  assert.equal(leerBorradorSolicitud(storage, "89", "aprobado").formulario.nombreNegocio, "B");
});

test("las llamadas con storage undefined usan localStorage y sobreviven a una nueva instancia", () => {
  const storage = memoria();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  try {
    const formulario = { nombreNegocio: "Ficha persistida", telefono: "3005555555" };
    const contexto = { vista: "edicion", seccion: "solicitudes", estadoVista: "pendiente", solicitudId: "solicitud-123" };
    assert.equal(guardarContextoSolicitudes(undefined, contexto), true);
    assert.equal(guardarBorradorSolicitud(undefined, "solicitud-123", "pendiente", formulario, ["nombreNegocio"]), true);

    // Simula volver a montar la administración tras cerrar o recargar la página.
    assert.deepEqual(leerContextoSolicitudes(undefined), contexto);
    assert.deepEqual(leerBorradorSolicitud(undefined, "solicitud-123", "pendiente").formulario, formulario);
    assert.equal(leerBorradorSolicitud(undefined, "otra-solicitud", "pendiente"), null);

    limpiarBorradorSolicitud(undefined, "solicitud-123");
    assert.equal(leerBorradorSolicitud(undefined, "solicitud-123", "pendiente"), null);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  }
});

test("volver al listado quita la selección activa sin borrar ningún borrador", () => {
  const storage = memoria();
  guardarContextoSolicitudes(storage, { vista: "edicion", seccion: "solicitudes", estadoVista: "pendiente", solicitudId: "pendiente-7" });
  guardarBorradorSolicitud(storage, "pendiente-7", "pendiente", { responsable: "Ana corregida" }, ["responsable"]);
  guardarBorradorSolicitud(storage, "pendiente-8", "pendiente", { responsable: "Bea corregida" }, ["responsable"]);

  guardarContextoSolicitudes(storage, { vista: "lista", seccion: "solicitudes", estadoVista: "pendiente", solicitudId: null });

  assert.deepEqual(leerContextoSolicitudes(storage), { vista: "lista", seccion: "solicitudes", estadoVista: "pendiente", solicitudId: null });
  assert.equal(leerBorradorSolicitud(storage, "pendiente-7", "pendiente").formulario.responsable, "Ana corregida");
  assert.equal(leerBorradorSolicitud(storage, "pendiente-8", "pendiente").formulario.responsable, "Bea corregida");
});
