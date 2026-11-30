import { SUBCATEGORIAS, esEspecialidadOtros } from "./categorias.js";
import { negocioPublicado } from "./gestionNegocios.js";

const CLAVE_BORRADOR_CATALOGO = "talentosos:catalogo-admin:formulario:v1";

export function leerBorradorCatalogo(storage) {
  try {
    const valor = storage?.getItem(CLAVE_BORRADOR_CATALOGO);
    const datos = valor ? JSON.parse(valor) : {};
    return {
      nombreCategoria: String(datos.nombreCategoria || ""),
      categoriaId: String(datos.categoriaId || ""),
      nombreEspecialidad: String(datos.nombreEspecialidad || ""),
    };
  } catch {
    return { nombreCategoria: "", categoriaId: "", nombreEspecialidad: "" };
  }
}

export function guardarBorradorCatalogo(storage, borrador) {
  try { storage?.setItem(CLAVE_BORRADOR_CATALOGO, JSON.stringify(borrador)); } catch { /* almacenamiento local no disponible */ }
}

export function limpiarBorradorCatalogo(storage) {
  try { storage?.removeItem(CLAVE_BORRADOR_CATALOGO); } catch { /* almacenamiento local no disponible */ }
}

export const CATALOGO_BASE = ordenarCatalogo(Object.entries(SUBCATEGORIAS).map(([nombre, especialidades]) => ({
  id: null,
  nombre,
  especialidades: especialidades.map((nombreEspecialidad) => ({ id: null, nombre: nombreEspecialidad })),
})));

export function mapaCatalogo(categorias = CATALOGO_BASE) {
  return Object.fromEntries(categorias.map((categoria) => [
    categoria.nombre,
    categoria.especialidades.map((especialidad) => especialidad.nombre),
  ]));
}

export function ordenarCatalogo(categorias = []) {
  const comparar = (a, b) => String(a || "").localeCompare(String(b || ""), "es", { sensitivity: "base" });
  return [...categorias]
    .map((categoria) => ({
      ...categoria,
      especialidades: [...(categoria.especialidades || [])].sort((a, b) => {
        const otrosA = esEspecialidadOtros(a.nombre);
        const otrosB = esEspecialidadOtros(b.nombre);
        if (otrosA !== otrosB) return otrosA ? 1 : -1;
        return comparar(a.nombre, b.nombre);
      }),
    }))
    .sort((a, b) => comparar(a.nombre, b.nombre));
}

function claveCategoria(valor) {
  return String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("es");
}

const ALIASES_CATEGORIA = new Map([
  ["tecnico", "TECNOLOGÍA Y REPARACIONES"],
  ["tecnicos", "TECNOLOGÍA Y REPARACIONES"],
  ["tecnicos y reparaciones", "TECNOLOGÍA Y REPARACIONES"],
  ["restaurante", "ALIMENTOS Y BEBIDAS"],
  ["restaurantes", "ALIMENTOS Y BEBIDAS"],
  ["comida", "ALIMENTOS Y BEBIDAS"],
  ["comidas", "ALIMENTOS Y BEBIDAS"],
  ["comidas y bebidas", "ALIMENTOS Y BEBIDAS"],
  ["belleza", "BELLEZA Y CUIDADO PERSONAL"],
  ["belleza y bienestar", "BELLEZA Y CUIDADO PERSONAL"],
  ["costura", "CONFECCIÓN Y COSTURA"],
  ["costurera", "CONFECCIÓN Y COSTURA"],
  ["costureras", "CONFECCIÓN Y COSTURA"],
  ["confeccion", "CONFECCIÓN Y COSTURA"],
  ["confeccion y arreglos", "CONFECCIÓN Y COSTURA"],
  ["hogar", "HOGAR Y DECORACIÓN"],
  ["hogar y oficios", "HOGAR Y DECORACIÓN"],
  ["moda", "MODA, ROPA Y CALZADO"],
  ["profesional", "PROFESIONALES Y SERVICIOS EMPRESARIALES"],
  ["profesionales", "PROFESIONALES Y SERVICIOS EMPRESARIALES"],
  ["tienda", "TIENDAS Y MINIMERCADOS"],
  ["tiendas", "TIENDAS Y MINIMERCADOS"],
  ["tiendas y compras", "TIENDAS Y MINIMERCADOS"],
  ["comercio / tiendas", "TIENDAS Y MINIMERCADOS"],
  ["transporte", "TRANSPORTE Y DOMICILIOS"],
]);

export function normalizarGrupoCatalogo(valor) {
  const clave = claveCategoria(valor);
  return claveCategoria(ALIASES_CATEGORIA.get(clave) || valor);
}

export function filtrarCategoriasConNegocios(categorias = [], negocios = []) {
  const gruposPublicados = new Set(negocios.filter(negocioPublicado).map((negocio) => normalizarGrupoCatalogo(negocio.grupo)));
  return categorias.filter((categoria) => gruposPublicados.has(normalizarGrupoCatalogo(categoria.nombre)));
}

export async function leerCatalogoPublico(supabase) {
  const { data, error } = await supabase
    .from("catalogo_categorias")
    .select("id,nombre,catalogo_especialidades(id,nombre)");
  if (error) return { categorias: [], error: error.message || "No fue posible cargar las categorías." };
  const categorias = ordenarCatalogo((data || []).map((categoria) => ({
    id: categoria.id,
    nombre: categoria.nombre,
    especialidades: (categoria.catalogo_especialidades || []).map((especialidad) => ({ id: especialidad.id, nombre: especialidad.nombre })),
  })));
  return { categorias, error: "" };
}

export async function leerCatalogo(supabase) {
  const { data, error } = await supabase
    .from("catalogo_categorias")
    .select("id,nombre,catalogo_especialidades(id,nombre)")
    .order("id", { ascending: true });
  if (error || !data?.length) {
    return { categorias: CATALOGO_BASE, mapa: mapaCatalogo(), persistido: false, error: error?.message || "El catálogo aún no está instalado en Supabase." };
  }
  const categorias = ordenarCatalogo(data.map((categoria) => ({
    id: categoria.id,
    nombre: categoria.nombre,
    especialidades: (categoria.catalogo_especialidades || []).map((especialidad) => ({ id: especialidad.id, nombre: especialidad.nombre })),
  })));
  return { categorias, mapa: mapaCatalogo(categorias), persistido: true, error: "" };
}

function validarNombre(nombre) {
  const limpio = String(nombre || "").trim().replace(/\s+/g, " ");
  if (limpio.length < 2 || limpio.length > 80) throw new Error("Escribe un nombre de 2 a 80 caracteres.");
  return limpio;
}

export async function agregarCategoriaCatalogo(supabase, nombre) {
  const { data, error } = await supabase.from("catalogo_categorias").insert({ nombre: validarNombre(nombre) }).select("id,nombre").single();
  if (error?.code === "23505") throw new Error("Ya existe una categoría con ese nombre.");
  if (error) throw error;
  return data;
}

export async function agregarEspecialidadCatalogo(supabase, categoriaId, nombre) {
  if (!categoriaId) throw new Error("Selecciona una categoría del catálogo.");
  const { data, error } = await supabase.from("catalogo_especialidades").insert({ categoria_id: categoriaId, nombre: validarNombre(nombre) }).select("id,nombre").single();
  if (error?.code === "23505") throw new Error("Esa especialidad ya existe en la categoría.");
  if (error) throw error;
  return data;
}
