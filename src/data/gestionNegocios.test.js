import test from "node:test";
import assert from "node:assert/strict";
import { buscarNegociosPublicados, contarNegociosPorEspecialidad } from "./busquedaPublica.js";
import { filtrarCategoriasConNegocios } from "./catalogo.js";
import { cambioPublicacion, eliminarFichaPorId, etiquetaEstadoNegocio, guardarEstadoPublicacion, negocioPublicado } from "./gestionNegocios.js";

function supabaseSimulado() {
  const llamadas = [];
  return {
    llamadas,
    from(tabla) {
      return {
        update(payload) {
          llamadas.push({ operacion: "update", tabla, payload });
          return { eq: async (columna, id) => { llamadas.at(-1).filtro = [columna, id]; return { error: null }; } };
        },
        delete() {
          llamadas.push({ operacion: "delete", tabla });
          return { eq: async (columna, id) => { llamadas.at(-1).filtro = [columna, id]; return { error: null }; } };
        },
      };
    },
  };
}

test("separa aprobación de publicación y conserva visibilidad de fichas legadas", () => {
  assert.deepEqual(cambioPublicacion("aprobar"), { estado_publicacion: "aprobado", visible_publicamente: false });
  assert.equal(negocioPublicado({ estado_publicacion: "aprobado" }), true, "aprobados antiguos siguen públicos");
  assert.equal(etiquetaEstadoNegocio({ estado_publicacion: "aprobado" }), "Publicado");
  assert.equal(negocioPublicado({ estado_publicacion: "aprobado", visible_publicamente: false }), false);
  assert.equal(etiquetaEstadoNegocio({ estado_publicacion: "aprobado", visible_publicamente: false }), "Aprobado · pendiente de publicar");
});

test("retirar oculta la ficha y reactivar vuelve a publicarla en categorías, contadores y búsqueda", () => {
  const publicada = { id: 9, nombreNegocio: "EUFORIA", grupo: "MODA, ROPA Y CALZADO", especialidades: ["Ropa para mujer"], estado_publicacion: "aprobado", visible_publicamente: true };
  const retirada = { ...publicada, estado_publicacion: "retirado", visible_publicamente: false };
  const categorias = [{ nombre: publicada.grupo }];
  assert.deepEqual(filtrarCategoriasConNegocios(categorias, [publicada]), categorias);
  assert.deepEqual(buscarNegociosPublicados([publicada], "euforia"), [publicada]);
  assert.equal(contarNegociosPorEspecialidad([publicada], ["Ropa para mujer"]).get("Ropa para mujer"), 1);

  assert.deepEqual(filtrarCategoriasConNegocios(categorias, [retirada]), []);
  assert.deepEqual(buscarNegociosPublicados([retirada], "euforia"), []);
  assert.equal(contarNegociosPorEspecialidad([retirada], ["Ropa para mujer"]).get("Ropa para mujer"), 0);
  assert.equal(etiquetaEstadoNegocio(retirada), "Retirado");

  const reactivada = { ...retirada, ...cambioPublicacion("reactivar") };
  assert.deepEqual(filtrarCategoriasConNegocios(categorias, [reactivada]), categorias);
  assert.deepEqual(buscarNegociosPublicados([reactivada], "euforia"), [reactivada]);
  assert.equal(contarNegociosPorEspecialidad([reactivada], ["Ropa para mujer"]).get("Ropa para mujer"), 1);
});

test("las acciones de retiro, publicación y reactivación actualizan solo el ID seleccionado", async () => {
  const db = supabaseSimulado();
  await guardarEstadoPublicacion(db, 44, "retirar");
  await guardarEstadoPublicacion(db, 44, "reactivar");
  await guardarEstadoPublicacion(db, 44, "publicar");
  assert.deepEqual(db.llamadas.map(({ operacion, tabla, payload, filtro }) => ({ operacion, tabla, payload, filtro })), [
    { operacion: "update", tabla: "negocios", payload: { estado_publicacion: "retirado", visible_publicamente: false }, filtro: ["id", 44] },
    { operacion: "update", tabla: "negocios", payload: { estado_publicacion: "aprobado", visible_publicamente: true }, filtro: ["id", 44] },
    { operacion: "update", tabla: "negocios", payload: { estado_publicacion: "aprobado", visible_publicamente: true }, filtro: ["id", 44] },
  ]);
});

test("eliminación definitiva usa confirmación de UI y borra únicamente la ficha por ID", async () => {
  const db = supabaseSimulado();
  await eliminarFichaPorId(db, "negocio-55");
  assert.deepEqual(db.llamadas, [{ operacion: "delete", tabla: "negocios", filtro: ["id", "negocio-55"] }]);
  await assert.rejects(eliminarFichaPorId(db, ""), /identificador válido/);
});
