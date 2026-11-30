import { useEffect, useState } from "react";
import Destacados from "./components/Destacados";
import Admin from "./components/Admin";
import Inscripcion from "./components/Inscripcion";
import { supabase } from "./supabase";
import { filtrarCategoriasConNegocios, leerCatalogoPublico } from "./data/catalogo";

function App() {
  const [grupoSeleccionado, setGrupoSeleccionado] =
    useState("");

  const [busqueda, setBusqueda] =
    useState("");

  const [mostrarBusqueda, setMostrarBusqueda] =
    useState(false);

  const [categorias, setCategorias] = useState([]);
  const [cargandoCatalogo, setCargandoCatalogo] = useState(true);
  const [errorCatalogo, setErrorCatalogo] = useState("");

  useEffect(() => {
    let activo = true;
    const cargarCatalogo = () => {
      Promise.all([
        leerCatalogoPublico(supabase),
        supabase.from("negocios").select("grupo").eq("estado_publicacion", "aprobado"),
      ])
        .then(([{ categorias: cargadas, error: errorCategorias }, { data: negocios, error: errorNegocios }]) => {
          if (!activo) return;
          if (errorCategorias || errorNegocios) {
            setCategorias([]);
            setErrorCatalogo(errorCategorias || errorNegocios.message || "No fue posible cargar las categorías publicadas.");
            return;
          }
          setCategorias(filtrarCategoriasConNegocios(cargadas, negocios || []));
          setErrorCatalogo("");
        })
        .catch(() => {
          if (activo) setErrorCatalogo("No fue posible cargar las categorías. Intenta actualizar la página.");
        })
        .finally(() => { if (activo) setCargandoCatalogo(false); });
    };
    const refrescarAlVolver = () => {
      if (document.visibilityState === "visible") cargarCatalogo();
    };
    cargarCatalogo();
    const catalogoCanal = supabase.channel("directorio-catalogo-portada")
      .on("postgres_changes", { event: "*", schema: "public", table: "catalogo_categorias" }, cargarCatalogo)
      .on("postgres_changes", { event: "*", schema: "public", table: "negocios" }, cargarCatalogo)
      .subscribe();
    const intervalo = setInterval(cargarCatalogo, 15000);
    window.addEventListener("focus", refrescarAlVolver);
    document.addEventListener("visibilitychange", refrescarAlVolver);
    return () => {
      activo = false;
      clearInterval(intervalo);
      supabase.removeChannel(catalogoCanal);
      window.removeEventListener("focus", refrescarAlVolver);
      document.removeEventListener("visibilitychange", refrescarAlVolver);
    };
  }, []);

  const volverInicio = () => {
    setGrupoSeleccionado("");
    setBusqueda("");
    setMostrarBusqueda(false);

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  };

  const seleccionarGrupo = (grupo) => {
    setGrupoSeleccionado(grupo);
    setBusqueda("");
    setMostrarBusqueda(false);
  };

  const cambiarBusqueda = (e) => {
    const texto = e.target.value;

    setBusqueda(texto);
    setGrupoSeleccionado("");

    if (texto.trim()) {
      setMostrarBusqueda(true);
    } else {
      setMostrarBusqueda(false);
    }
  };

  const buscar = (e) => {
    e.preventDefault();

    if (!busqueda.trim()) {
      setMostrarBusqueda(false);
      return;
    }

    setGrupoSeleccionado("");
    setMostrarBusqueda(true);
  };

  const limpiarBusqueda = () => {
    setBusqueda("");
    setMostrarBusqueda(false);
  };

  if (window.location.pathname === "/administracion") {
    return <Admin />;
  }

  if (window.location.pathname === "/inscripcion") {
    return <Inscripcion />;
  }

  return (
    <div className="app">

      <header className="encabezado">

        <h1>
          Talentosos Somos Todos 
        </h1>

        <p>
          Negocios y servicios de la comunidad a tu alcance
        </p>

      </header>

      <main>

        {!grupoSeleccionado && !mostrarBusqueda && (
          <section className="llamado-inscripcion-inicio" aria-label="Inscripción de negocios y servicios">
            <a href="/inscripcion">
              ¿Tienes un negocio o prestas un servicio? ¡Inscríbete <span>AQUÍ!</span>
            </a>
          </section>
        )}

        {!grupoSeleccionado && (
          <section className="buscador">

            <form onSubmit={buscar}>

              <input
                type="text"
                value={busqueda}
                onChange={cambiarBusqueda}
                placeholder="🔎 ¿Qué estás buscando?"
              />

              <button type="submit">
                🔎 Buscar
              </button>

            </form>

          </section>
        )}

        {!grupoSeleccionado && !mostrarBusqueda && (
            <section className="categorias">

              <h2>
                Categorías
              </h2>

              {cargandoCatalogo ? <p className="estado-catalogo">Cargando categorías…</p> : errorCatalogo ? <p className="estado-catalogo" role="status">{errorCatalogo}</p> : categorias.length === 0 ? <p className="estado-catalogo">Aún no hay negocios aprobados para mostrar. Las categorías aparecerán aquí cuando se publique la primera ficha.</p> : (
                <div className="grupos">
                  {categorias.map((categoria) => (
                    <button
                      key={categoria.id ?? categoria.nombre}
                      className={`grupo${String(categoria.nombre).length >= 35 ? " grupo--largo" : String(categoria.nombre).length >= 25 ? " grupo--mediano" : ""}`}
                      onClick={() => seleccionarGrupo(categoria.nombre)}
                    >
                      <span>{categoria.nombre}</span>
                    </button>
                  ))}
                </div>
              )}

            </section>
          )}

        {(grupoSeleccionado ||
          mostrarBusqueda) && (

          <Destacados
            catalogo={categorias}
            grupoSeleccionado={
              grupoSeleccionado
            }
            busqueda={
              mostrarBusqueda
                ? busqueda
                : ""
            }
            volverInicio={
              volverInicio
            }
            limpiarBusqueda={
              limpiarBusqueda
            }
          />

        )}

      </main>

      <footer>
        <p>
          Talentosos Somos Todos
        </p>

        <p>
          Directorio de Oportunidades, Comercio y Emprendimiento
        </p>

      </footer>

    </div>
  );
}

export default App;
