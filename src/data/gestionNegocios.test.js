import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buscarNegociosPublicados, contarNegociosPorEspecialidad } from "./busquedaPublica.js";
import { filtrarCategoriasConNegocios } from "./catalogo.js";
import { cambioPublicacion, crearFichaPendienteDesdeInscripcion, eliminarFichaPorId, etiquetaEstadoNegocio, guardarEstadoPublicacion, negocioPublicado } from "./gestionNegocios.js";

function supabaseSimulado() {
  const llamadas = [];
  return {
    llamadas,
    supabaseUrl: "https://test.supabase.co",
    async rpc(nombre, parametros) {
      llamadas.push({ operacion: "rpc", nombre, parametros });
      if (nombre === "admin_crear_ficha_desde_inscripcion_aprobada") return { data: { id: 71, estado_publicacion: "pendiente", visible_publicamente: false }, error: null };
      if (nombre === "admin_eliminar_negocio") return { data: { negocio_id: String(parametros.p_negocio_id), inscripciones_vinculadas_eliminadas: 1 }, error: null };
      return { data: null, error: null };
    },
    storage: { from(bucket) { return { remove: async (paths) => { llamadas.push({ operacion: "remove-foto", bucket, paths }); return { error: null }; } }; } },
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

test("la conversión de una inscripción aprobada crea una ficha pendiente privada por su ID", async () => {
  const db = supabaseSimulado();
  const ficha = await crearFichaPendienteDesdeInscripcion(db, "solicitud-euforia", { responsable: "dato existente", grupo: "MODA, ROPA Y CALZADO" });
  assert.deepEqual(ficha, { id: 71, estado_publicacion: "pendiente", visible_publicamente: false });
  assert.deepEqual(db.llamadas[0], { operacion: "rpc", nombre: "admin_crear_ficha_desde_inscripcion_aprobada", parametros: { p_inscripcion_id: "solicitud-euforia", p_datos_negocio: { responsable: "dato existente", grupo: "MODA, ROPA Y CALZADO" } } });
  await assert.rejects(crearFichaPendienteDesdeInscripcion(db, "", {}), /identificador válido/);
});

test("eliminación definitiva usa RPC administrativa, limpia solicitudes vinculadas y quita la foto del bucket", async () => {
  const db = supabaseSimulado();
  const result = await eliminarFichaPorId(db, "negocio-55", "https://test.supabase.co/storage/v1/object/public/talentosos-negocios-aprobados/aprobados/55.webp");
  assert.deepEqual(result.data, { negocio_id: "negocio-55", inscripciones_vinculadas_eliminadas: 1 });
  assert.deepEqual(db.llamadas, [
    { operacion: "rpc", nombre: "admin_eliminar_negocio", parametros: { p_negocio_id: "negocio-55" } },
    { operacion: "remove-foto", bucket: "talentosos-negocios-aprobados", paths: ["aprobados/55.webp"] },
  ]);
  await assert.rejects(eliminarFichaPorId(db, ""), /identificador válido/);
});

test("la migración de publicación es transaccional, conserva datos y bloquea dependencias inesperadas", async () => {
  const sql = await readFile(new URL("../../supabase/migrations/20261130000100_control_publicacion_negocios.sql", import.meta.url), "utf8");
  assert.ok(sql.indexOf("begin;") >= 0 && sql.indexOf("begin;") < sql.indexOf("do $$"));
  assert.match(sql.trimEnd(), /commit;$/i);
  assert.doesNotMatch(sql, /create\s+table/i);
  assert.doesNotMatch(sql, /on\s+delete\s+cascade/i);
  assert.match(sql, /visible_publicamente\s+boolean\s+not\s+null\s+default\s+true/i);
  assert.match(sql, /negocios_publicos_aprobados[\s\S]*?visible_publicamente\s*=\s*true/i);
  assert.match(sql, /admin_crear_ficha_desde_inscripcion_aprobada/i);
  assert.match(sql, /admin_eliminar_negocio/i);
  const eliminar = sql.slice(sql.indexOf("create or replace function public.admin_eliminar_negocio"));
  assert.ok(eliminar.indexOf("delete from public.inscripciones") < eliminar.indexOf("delete from public.negocios"));
  assert.match(sql, /otra tabla relacionada con public\.negocios/i);
});
