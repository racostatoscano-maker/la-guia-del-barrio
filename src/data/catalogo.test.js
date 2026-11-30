import test from "node:test";
import assert from "node:assert/strict";
import { CATALOGO_BASE, filtrarCategoriasConNegocios, guardarBorradorCatalogo, limpiarBorradorCatalogo, leerBorradorCatalogo, mapaCatalogo, normalizarGrupoCatalogo, ordenarCatalogo } from "./catalogo.js";
import { buscarNegociosPublicados, contarNegociosPorEspecialidad, normalizarBusqueda } from "./busquedaPublica.js";
import { validarFormularioNegocio } from "./inscripciones.js";
import { opcionesEspecialidad } from "./categorias.js";

test("el respaldo local del catálogo conserva las 18 categorías y 213 especialidades aprobadas", () => {
  assert.equal(CATALOGO_BASE.length, 18);
  assert.equal(CATALOGO_BASE.reduce((total, categoria) => total + categoria.especialidades.length, 0), 213);
});

test("extiende el catálogo para todas las pantallas sin reemplazar opciones existentes", () => {
  const categorias = [
    ...CATALOGO_BASE,
    { id: 91, nombre: "Creación digital", especialidades: [
      { id: 101, nombre: "Community manager" },
      { id: 102, nombre: "Edición de video" },
      { id: 103, nombre: "Gestión de redes sociales" },
    ] },
  ];
  const catalogo = mapaCatalogo(categorias);
  assert.ok(catalogo["TECNOLOGÍA Y REPARACIONES"].includes("Mantenimiento de computadores"));
  assert.deepEqual(opcionesEspecialidad("Creación digital", catalogo), ["Community manager", "Edición de video", "Gestión de redes sociales"]);
  assert.deepEqual(validarFormularioNegocio({
    grupo: "Creación digital", especialidades: ["Community manager"], responsable: "Ana",
    descripcion: "Gestión de redes", barrio: "El Rocío", telefono: "3001234567",
    tipoAtencion: "Domicilio", lunesViernes: "8 a 12", festivos: "No atiende",
  }, catalogo), {});
});

test("conserva el borrador del catálogo al recrear el formulario y permite limpiarlo", () => {
  const registros = new Map();
  const storage = {
    getItem: (clave) => registros.get(clave) ?? null,
    setItem: (clave, valor) => registros.set(clave, valor),
    removeItem: (clave) => registros.delete(clave),
  };
  const borrador = { nombreCategoria: "Creadores digitales", categoriaId: "25", nombreEspecialidad: "Edición de video" };
  guardarBorradorCatalogo(storage, borrador);
  assert.deepEqual(leerBorradorCatalogo(storage), borrador);
  limpiarBorradorCatalogo(storage);
  assert.deepEqual(leerBorradorCatalogo(storage), { nombreCategoria: "", categoriaId: "", nombreEspecialidad: "" });
});

test("ordena categorías y especialidades sin alterar sus identificadores", () => {
  const ordenado = ordenarCatalogo([
    { id: 5, nombre: "Tecnología", especialidades: [{ id: 52, nombre: "Zonas" }, { id: 51, nombre: "Árboles" }] },
    { id: 2, nombre: "Alimentos", especialidades: [{ id: 21, nombre: "Bebidas" }, { id: 20, nombre: "Arroz" }] },
  ]);
  assert.deepEqual(ordenado.map((item) => item.id), [2, 5]);
  assert.deepEqual(ordenado[0].especialidades.map((item) => item.id), [20, 21]);
  assert.deepEqual(ordenado[1].especialidades.map((item) => item.id), [51, 52]);
});

test("la portada solo muestra categorías con negocios aprobados y mantiene el catálogo completo fuera de portada", () => {
  const categorias = [
    { id: 1, nombre: "SALUD Y CUIDADO DE PERSONAS", especialidades: [] },
    { id: 2, nombre: "TECNOLOGÍA Y REPARACIONES", especialidades: [] },
    { id: 3, nombre: "TRANSPORTE Y DOMICILIOS", especialidades: [] },
  ];
  const visibles = filtrarCategoriasConNegocios(categorias, [{ grupo: "tecnologia y reparaciones" }]);
  assert.deepEqual(visibles.map(({ id }) => id), [2]);
  assert.deepEqual(filtrarCategoriasConNegocios(categorias, []), []);
  assert.equal(categorias.length, 3);
});

test("las categorías históricas se muestran dentro de su categoría vigente", () => {
  const categorias = CATALOGO_BASE;
  const negocios = [
    { nombreNegocio: "EUFORIA", grupo: "Profesionales" },
    { grupo: "Restaurantes" },
    { grupo: "Costura" },
    { grupo: "Moda" },
    { grupo: "Tienda" },
    { grupo: "Transporte" },
    { grupo: "Hogar y oficios" },
    { grupo: "Técnicos y reparaciones" },
  ];
  const visibles = filtrarCategoriasConNegocios(categorias, negocios).map(({ nombre }) => nombre);
  assert.ok(visibles.includes("PROFESIONALES Y SERVICIOS EMPRESARIALES"));
  assert.ok(visibles.includes("ALIMENTOS Y BEBIDAS"));
  assert.ok(visibles.includes("CONFECCIÓN Y COSTURA"));
  assert.ok(visibles.includes("MODA, ROPA Y CALZADO"));
  assert.ok(visibles.includes("TIENDAS Y MINIMERCADOS"));
  assert.ok(visibles.includes("TRANSPORTE Y DOMICILIOS"));
  assert.ok(visibles.includes("HOGAR Y DECORACIÓN"));
  assert.ok(visibles.includes("TECNOLOGÍA Y REPARACIONES"));
  assert.equal(normalizarGrupoCatalogo("Profesionales"), normalizarGrupoCatalogo("PROFESIONALES Y SERVICIOS EMPRESARIALES"));
});

test("busca nombres, categorías, especialidades y descripciones sin distinguir tildes", () => {
  const negocios = [
    { nombreNegocio: "Café La Esquina", grupo: "Alimentos y bebidas", especialidades: ["Repostería"], descripcion: "Tortas para cumpleaños" },
    { nombreNegocio: "Ana Cuida", grupo: "Hogar", especialidades: ["Cuidado de adultos mayores"], descripcion: "Acompañamiento en casa" },
  ];
  assert.deepEqual(buscarNegociosPublicados(negocios, "reposteria"), [negocios[0]]);
  assert.deepEqual(buscarNegociosPublicados(negocios, "cumple"), [negocios[0]]);
  assert.deepEqual(buscarNegociosPublicados(negocios, "ancianos"), [negocios[1]]);
  assert.equal(normalizarBusqueda("ENFERMERÍA"), "enfermeria");
});

test("prioriza coincidencias directas y no inventa servicios que la ficha no registra", () => {
  const relacionado = { nombreNegocio: "Acompañamiento", especialidades: ["Cuidado de adultos mayores"] };
  const directo = { nombreNegocio: "Ancianos en casa", especialidades: ["Visita domiciliaria"] };
  const unrelated = { nombreNegocio: "Clases de inglés", especialidades: ["Idiomas"] };
  assert.deepEqual(buscarNegociosPublicados([relacionado, unrelated, directo], "ancianos"), [directo, relacionado]);
  assert.deepEqual(buscarNegociosPublicados([unrelated], "cuidado de adultos mayores"), []);
});

test("busca el texto guardado en Otros y excluye fichas no aprobadas", () => {
  const aprobada = { nombreNegocio: "Acompañamiento cercano", grupo: "SALUD Y CUIDADO DE PERSONAS", especialidades: ["Otros"], otroEspecialidad: "Acompañamiento de adultos mayores a citas médicas", estado_publicacion: "aprobado" };
  const pendiente = { ...aprobada, nombreNegocio: "Solicitud pendiente", estado_publicacion: "pendiente" };
  assert.deepEqual(buscarNegociosPublicados([pendiente, aprobada], "ancianos"), [aprobada]);
  assert.deepEqual(buscarNegociosPublicados([aprobada], "adultos mayores"), [aprobada]);
  assert.deepEqual(buscarNegociosPublicados([aprobada], "acompañamiento"), [aprobada]);
});

test("cuenta solo fichas aprobadas por especialidad y cuenta Otros cuando tiene descripción", () => {
  const negocios = [
    { estado_publicacion: "aprobado", especialidades: ["Repostería", "Panadería"], otro_especialidad: "Tortas personalizadas" },
    { estado_publicacion: "aprobado", especialidades: "Repostería", otro_especialidad: "" },
    { estado_publicacion: "pendiente", especialidades: ["Repostería"], otro_especialidad: "Pendiente" },
  ];
  const conteos = contarNegociosPorEspecialidad(negocios, ["Repostería", "Panadería", "Otros"]);
  assert.deepEqual([...conteos.values()], [2, 1, 1]);
});
