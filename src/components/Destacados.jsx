import { useState, useEffect } from "react";
import { supabase } from "../supabase";
import { formatearHorarioVisible } from "../data/inscripciones";
import { buscarNegociosPublicados, contarNegociosPorEspecialidad } from "../data/busquedaPublica";
import { esEspecialidadOtros } from "../data/categorias";

function normalizar(texto) {
  return String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function nombreBonito(texto) {
  if (!texto) return "";

  return String(texto)
    .toLowerCase()
    .split(" ")
    .map((palabra) => {
      if (!palabra) return "";

      return (
        palabra.charAt(0).toUpperCase() +
        palabra.slice(1)
      );
    })
    .join(" ");
}

/* =====================================================
   GRUPOS
===================================================== */

function grupoEquivalente(grupo) {
  const nombre = normalizar(grupo);

  const equivalencias = {
    tecnicos: "tecnicos",
    tecnico: "tecnicos",
    "tecnicos y reparaciones": "tecnicos",

    hogar: "hogar",
    "hogar y oficios": "hogar",
    "hogar, cuidado y oficios": "hogar",

    restaurantes: "comidas",
    restaurante: "comidas",
    comida: "comidas",
    comidas: "comidas",
    "comidas y bebidas": "comidas",

    belleza: "belleza",
    "belleza y bienestar": "belleza",

    tienda: "tiendas",
    tiendas: "tiendas",
    "tiendas y compras": "tiendas",
    "comercio / tiendas": "tiendas",

    moda: "moda",
    "moda, ropa y calzado": "moda",

    profesionales: "profesionales",
    profesional: "profesionales",

    costura: "confeccion",
    costurera: "confeccion",
    costureras: "confeccion",
    confeccion: "confeccion",
    "confeccion y arreglos": "confeccion",

    transporte: "transporte",
    "transporte y domicilios": "transporte",

    "otros servicios": "otros"
  };

  return equivalencias[nombre] || nombre;
}

/* =====================================================
   HORARIOS
===================================================== */



function convertirHorarioSeguro(horario) {
  if (horario == null || horario === "") {
    return null;
  }

  // Si Supabase ya entrega los turnos como pares [inicio, fin],
  // conservamos ese formato.
  if (Array.isArray(horario)) {
    const pares = horario
      .filter((turno) => Array.isArray(turno) && turno.length >= 2)
      .map(([inicio, fin]) => [
        convertirHora24(inicio),
        convertirHora24(fin)
      ])
      .filter(([inicio, fin]) => inicio !== null && fin !== null);

    return pares.length > 0 ? pares : null;
  }

  if (typeof horario !== "string") {
    return null;
  }

  const texto = horario.trim();

  if (
    !texto ||
    normalizar(texto).includes("no atiende")
  ) {
    return null;
  }

  // Acepta formatos como 8-21, 08:00-19:00 y 9 a 12 y 2 a 5.
  const expresion =
    /(\d{1,2})(?::(\d{2}))?\s*(?:a|[-–—])\s*(\d{1,2})(?::(\d{2}))?/gi;

  const coincidencias = [...texto.matchAll(expresion)];

  if (coincidencias.length === 0) {
    return null;
  }

  const horarios = [];
  let finAnterior = null;

  for (const coincidencia of coincidencias) {
    let inicio = Number(coincidencia[1]);
    const minutoInicio = Number(coincidencia[2] || 0);
    let fin = Number(coincidencia[3]);
    const minutoFin = Number(coincidencia[4] || 0);

    if (
      inicio > 23 ||
      fin > 23 ||
      minutoInicio > 59 ||
      minutoFin > 59
    ) {
      continue;
    }

    // En un horario dividido, el segundo turno suele ser por la tarde:
    // "9 a 12 y 2 a 5" se interpreta como 09:00-12:00 y 14:00-17:00.
    if (
      finAnterior !== null &&
      inicio < 12 &&
      finAnterior >= 12
    ) {
      inicio += 12;
    }

    if (fin < inicio) {
      fin += 12;
    }

    if (inicio > 23 || fin > 24) {
      continue;
    }

    horarios.push([
      `${String(inicio).padStart(2, "0")}:${String(minutoInicio).padStart(2, "0")}`,
      `${String(fin).padStart(2, "0")}:${String(minutoFin).padStart(2, "0")}`
    ]);

    finAnterior = fin;
  }

  return horarios.length > 0 ? horarios : null;
}

function convertirHora24(hora) {
  if (hora == null || hora === "") {
    return null;
  }

  const texto = String(hora).trim();
  const coincidencia = texto.match(/^(\d{1,2})(?::(\d{2}))?$/);

  if (!coincidencia) {
    return null;
  }

  const horas = Number(coincidencia[1]);
  const minutos = Number(coincidencia[2] || 0);

  if (horas > 24 || minutos > 59 || (horas === 24 && minutos !== 0)) {
    return null;
  }

  return `${String(horas).padStart(2, "0")}:${String(minutos).padStart(2, "0")}`;
}

function formatoHora(hora) {
  const partes = String(hora)
    .split(":")
    .map(Number);

  const h = partes[0];
  const m = partes[1] || 0;

  if (Number.isNaN(h)) {
    return hora;
  }

  const sufijo =
    h >= 12
      ? "p. m."
      : "a. m.";

  const hora12 =
    h % 12 || 12;

  return `${hora12}:${String(m).padStart(
    2,
    "0"
  )} ${sufijo}`;
}

function textoHorario(horarios) {
  const lista =
    convertirHorarioSeguro(horarios);

  if (
    !Array.isArray(lista) ||
    lista.length === 0
  ) {
    if (typeof horarios === "string") {
      const escrito = horarios.trim();
      if (escrito && !normalizar(escrito).includes("no atiende") && !["cerrado", "no abre"].includes(normalizar(escrito))) return formatearHorarioVisible(escrito);
    }
    return null;
  }

  return lista
    .map(
      ([inicio, fin]) =>
        `${formatoHora(
          inicio
        )} – ${formatoHora(fin)}`
    )
    .join(" y ");
}

function obtenerFestivos(negocio) {
  const festivos =
    negocio.festivos ||
    negocio.horario?.festivos;

  if (
    !festivos ||
    festivos === "No atiende"
  ) {
    return {
      atiende: false,
      horario: null
    };
  }

  if (festivos === "Atiende") {
    return {
      atiende: true,
      horario: textoHorario(negocio.horarioFestivos)
    };
  }

  if (Array.isArray(festivos)) {
    return {
      atiende: true,
      horario: textoHorario(
        festivos
      )
    };
  }

  if (
    typeof festivos === "object"
  ) {
    return {
      atiende: Boolean(
        festivos.atiende
      ),
      horario: textoHorario(festivos.horario) || textoHorario(negocio.horarioFestivos)
    };
  }

  return {
    atiende: false,
    horario: null
  };
}

/* =====================================================
   ESPECIALIDADES
===================================================== */

/*
  Esta función es MUY IMPORTANTE.

  Si una persona tiene:

  especialidades:
  [
    "Cuidado del cabello",
    "Rostro y mirada",
    "Otro"
  ]

  y escribió:

  otroEspecialidad:
  "Especialista en caída del cabello"

  públicamente mostraremos:

  Cuidado del cabello,
  Rostro y mirada,
  Especialista en caída del cabello

  Nunca mostraremos "Otro".
*/

function obtenerEspecialidadesNegocio(
  negocio
) {
  let lista = [];

  /*
    Primero intentamos usar el nuevo formato:
    especialidades: []
  */
  if (
    Array.isArray(
      negocio.especialidades
    )
  ) {
    lista = [
      ...negocio.especialidades
    ];
  }

  /*
    Compatibilidad con negocios antiguos.
  */
  else if (
    negocio.especialidad
  ) {
    lista = String(
      negocio.especialidad
    )
      .split(",")
      .map((item) =>
        item.trim()
      )
      .filter(Boolean);
  }

  /*
    Quitamos "Otro".
  */
  lista = lista.filter((item) => !esEspecialidadOtros(item));

  /*
    Agregamos el texto real
    que escribió la persona.
  */
  if (
    negocio.otroEspecialidad &&
    negocio.otroEspecialidad.trim()
  ) {
    lista.push(
      negocio.otroEspecialidad.trim()
    );
  }

  return lista;
}

/*
  Determina si una persona pertenece
  a una subcategoría.
*/
function negocioTieneEspecialidad(
  negocio,
  especialidad
) {
  const buscada =
    normalizar(
      especialidad
    );

  /*
    "Otro" significa cualquier servicio
    personalizado escrito por la persona.
  */
  if (esEspecialidadOtros(especialidad)) {
    return Boolean(
      negocio.otroEspecialidad &&
      negocio.otroEspecialidad.trim()
    );
  }

  const especialidades =
    obtenerEspecialidadesNegocio(
      negocio
    );

  return especialidades.some(
    (valor) =>
      normalizar(valor).includes(
        buscada
      )
  );
}

/* =====================================================
   BÚSQUEDA
===================================================== */

/* =====================================================
   COMPONENTE
===================================================== */

function Destacados({
  catalogo = [],
  grupoSeleccionado,
  busqueda,
  volverInicio,
  limpiarBusqueda
}) {

  const [
    listaNegocios,
    setListaNegocios
  ] = useState([]);
  const [cargandoNegocios, setCargandoNegocios] = useState(true);
  const [errorCargaNegocios, setErrorCargaNegocios] = useState("");

  const [
    especialidadSeleccionada,
    setEspecialidadSeleccionada
  ] = useState("");

  const [
    negocioSeleccionado,
    setNegocioSeleccionado
  ] = useState(null);

  const [
    mostrarHorario,
    setMostrarHorario
  ] = useState(false);

  useEffect(() => {
    let activo = true;
    const cargarNegocios = async () => {
      const { data, error } = await supabase
        .from("negocios")
        .select("*")
        .eq("estado_publicacion", "aprobado")
        .order("id", { ascending: true });

      if (error) {
        if (activo) {
          setErrorCargaNegocios("No se pudieron cargar las fichas publicadas. Intenta actualizar la página.");
          setCargandoNegocios(false);
        }
        return;
      }

      const negocios = (data || []).map(
        (item) => {
          const horarioBase = item.horario || {};
          const diasDescanso = Array.isArray(horarioBase.dias_descanso) ? horarioBase.dias_descanso : [];
          return ({
          nombreNegocio:
            item.nombre_negocio || "",

          responsable:
            item.responsable || "",

          nombre:
            item.nombre_negocio ||
            item.responsable ||
            "",

          grupo:
            item.grupo ||
            "Técnicos",

          especialidad:
            item.especialidades || "",

          especialidades:
            typeof item.especialidades ===
            "string"
              ? item.especialidades
                  .split(",")
                  .map((item) =>
                    item.trim()
                  )
                  .filter(Boolean)
              : [],

          otroEspecialidad:
            item.otro_especialidad || "",

          descripcion:
            item.descripcion || "",

          barrio:
            item.barrio || "",

          tipoAtencion:
            item.tipo_atencion ||
            "Domicilio",

          estadoPublicacion: item.estado_publicacion,

          direccion:
            item.direccion || "",

          telefono:
            item.telefono || "",

          logo:
            item.foto_url || "",

          horario: {
            ...horarioBase,
            lunes: diasDescanso.includes("lunes") ? null : (horarioBase.lunes || item.lunes_viernes || ""),
            martes: diasDescanso.includes("martes") ? null : (horarioBase.martes || item.lunes_viernes || ""),
            miercoles: diasDescanso.includes("miercoles") ? null : (horarioBase.miercoles || item.lunes_viernes || ""),
            jueves: diasDescanso.includes("jueves") ? null : (horarioBase.jueves || item.lunes_viernes || ""),
            viernes: diasDescanso.includes("viernes") ? null : (horarioBase.viernes || item.lunes_viernes || ""),
            sabado: horarioBase.sabado || item.sabado || "",
            domingo: horarioBase.domingo || item.domingo || "",
          },

          festivos:
            item.festivos_data ||
            item.festivos ||
            "No atiende",

          horarioFestivos:
            item.horario_festivos || ""
        });
        }
      );

      if (activo) {
        setListaNegocios(negocios);
        setErrorCargaNegocios("");
        setCargandoNegocios(false);
      }
    };

    const cargarConIndicador = (mostrarCarga = false) => {
      if (mostrarCarga) {
        setCargandoNegocios(true);
        setErrorCargaNegocios("");
      }
      cargarNegocios().catch(() => {
        if (!activo) return;
        setErrorCargaNegocios("No se pudieron cargar las fichas publicadas. Intenta actualizar la página.");
        setCargandoNegocios(false);
      });
    };
    cargarConIndicador(true);

    const canal = supabase.channel("directorio-negocios-publicados")
      .on("postgres_changes", { event: "*", schema: "public", table: "negocios" }, () => cargarConIndicador())
      .subscribe();
    const intervalo = setInterval(cargarConIndicador, 15000);
    const refrescarAlVolver = () => { if (document.visibilityState === "visible") cargarConIndicador(); };
    window.addEventListener("focus", refrescarAlVolver);
    document.addEventListener("visibilitychange", refrescarAlVolver);

    setEspecialidadSeleccionada("");
    setNegocioSeleccionado(null);
    setMostrarHorario(false);
    return () => {
      activo = false;
      clearInterval(intervalo);
      window.removeEventListener("focus", refrescarAlVolver);
      document.removeEventListener("visibilitychange", refrescarAlVolver);
      supabase.removeChannel(canal);
    };
  }, [
    grupoSeleccionado,
    busqueda
  ]);

  /* ===================================================
     ESTADO DEL NEGOCIO
  =================================================== */

  const obtenerEstado =
    (negocio) => {

      const ahora =
        new Date();

      const dias = [
        "domingo",
        "lunes",
        "martes",
        "miercoles",
        "jueves",
        "viernes",
        "sabado"
      ];

      const dia =
        dias[ahora.getDay()];

      const horario =
        negocio.horario || {};

      const horariosHoy =
        convertirHorarioSeguro(
          horario[dia]
        );

      if (
        !Array.isArray(
          horariosHoy
        ) ||
        horariosHoy.length === 0
      ) {
        const horarioEscrito = typeof horario[dia] === "string" ? horario[dia].trim() : "";
        const horarioPorConfirmar = horarioEscrito && !normalizar(horarioEscrito).includes("no atiende") && !["cerrado", "no abre"].includes(normalizar(horarioEscrito));
        return {
          abierto: false,
          texto: horarioPorConfirmar ? "Horario por confirmar" : "No atiende hoy",
          horario: horarioPorConfirmar ? horarioEscrito : null
        };
      }

      const minutosActuales =
        ahora.getHours() * 60 +
        ahora.getMinutes();

      const estaAtendiendo =
        horariosHoy.some(
          ([inicio, fin]) => {

            const [
              horaInicio,
              minutoInicio
            ] = String(inicio)
              .split(":")
              .map(Number);

            const [
              horaFin,
              minutoFin
            ] = String(fin)
              .split(":")
              .map(Number);

            const inicioMinutos =
              horaInicio * 60 +
              minutoInicio;

            const finMinutos =
              horaFin * 60 +
              minutoFin;

            return (
              minutosActuales >=
                inicioMinutos &&
              minutosActuales <
                finMinutos
            );
          }
        );

      return {
        abierto:
          estaAtendiendo,

        texto:
          estaAtendiendo
            ? "Atendiendo ahora"
            : "No atiende en este momento",

        horario:
          textoHorario(
            horariosHoy
          )
      };
    };

  /* ===================================================
     HORARIO COMPLETO
  =================================================== */

  const mostrarHorarioCompleto =
    (negocio) => {

      const horario =
        negocio.horario || {};

      const diasSemana = [
        ["lunes", "Lunes"], ["martes", "Martes"],
        ["miercoles", "Miércoles"], ["jueves", "Jueves"], ["viernes", "Viernes"],
      ];
      const dias = [];
      for (let inicio = 0; inicio < diasSemana.length;) {
        const texto = textoHorario(horario[diasSemana[inicio][0]]) || "No atiende";
        let fin = inicio;
        while (fin + 1 < diasSemana.length && (textoHorario(horario[diasSemana[fin + 1][0]]) || "No atiende") === texto) fin += 1;
        const etiqueta = inicio === fin
          ? diasSemana[inicio][1]
          : `${diasSemana[inicio][1]} a ${diasSemana[fin][1].toLowerCase()}`;
        dias.push([etiqueta, texto]);
        inicio = fin + 1;
      }
      dias.push(["Sábado", textoHorario(horario.sabado) || "No atiende"]);
      dias.push(["Domingo", textoHorario(horario.domingo) || "No atiende"]);

      const festivos =
        obtenerFestivos(
          negocio
        );

      return (
        <div className="horario-completo">

          <strong>
            🕐 Horario de atención
          </strong>

          {dias.map(
            ([nombre, horarioDia]) => (
                <p key={nombre}>

                  <strong>
                    {nombre}:
                  </strong>{" "}

                  {horarioDia}

                </p>
              )
          )}

          <p>

            <strong>
              Festivos:
            </strong>{" "}

            {!festivos.atiende
              ? "No atiende"
              : festivos.horario
                ? festivos.horario
                : "Atiende"}

          </p>

        </div>
      );
    };

  /* ===================================================
     WHATSAPP
  =================================================== */

  const abrirWhatsApp =
    (negocio) => {

      let numero =
        String(
          negocio.telefono ||
          ""
        ).replace(
          /\D/g,
          ""
        );

      if (
        !numero.startsWith("57")
      ) {
        numero =
          "57" + numero;
      }

      const mensaje =
        `Hola, encontré tu negocio en Talentosos Somos Todos y me gustaría obtener más información sobre tus servicios.`;

      window.open(
        `https://wa.me/${numero}?text=${encodeURIComponent(
          mensaje
        )}`,
        "_blank"
      );
    };

  /* ===================================================
     MAPA
  =================================================== */

  const abrirMapa =
    (negocio) => {

      const direccion =
        `${negocio.direccion}, ${negocio.barrio}, Bucaramanga, Santander`;

      const enlace =
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          direccion
        )}`;

      window.open(
        enlace,
        "_blank"
      );
    };

  /* ===================================================
     ORDENAR NEGOCIOS
  =================================================== */

  const ordenarNegocios =
    (lista) => {

      return [
        ...lista
      ].sort(
        (a, b) => {

          const estadoA =
            obtenerEstado(a)
              .abierto;

          const estadoB =
            obtenerEstado(b)
              .abierto;

          if (
            estadoA &&
            !estadoB
          ) {
            return -1;
          }

          if (
            !estadoA &&
            estadoB
          ) {
            return 1;
          }

          const nombreA =
            a.nombreNegocio ||
            a.nombre ||
            a.responsable ||
            "";

          const nombreB =
            b.nombreNegocio ||
            b.nombre ||
            b.responsable ||
            "";

          return String(
            nombreA
          ).localeCompare(
            String(nombreB)
          );
        }
      );
    };

  /* ===================================================
     TARJETA RESUMIDA
  =================================================== */

  const mostrarTarjeta =
    (negocio) => {

      const estado =
        obtenerEstado(
          negocio
        );

      const nombre =
        negocio.nombreNegocio ||
        negocio.nombre ||
        negocio.responsable ||
        "Sin nombre";

      const responsable =
        negocio.responsable || "";

      const especialidades =
        obtenerEspecialidadesNegocio(
          negocio
        );

      return (
        <div
          className="negocio negocio-resumen"
          key={`${nombre}-${JSON.stringify(
            especialidades
          )}-${negocio.telefono || ""}`}
        >

          <img
            src={negocio.logo || "/logo.png.png"}
            alt={negocio.logo ? `Fotografía de ${nombre}` : "Imagen general de Talentosos Somos Todos"}
            className={`logo-negocio${negocio.logo ? "" : " logo-negocio-predeterminado"}`}
          />

          <h4>
            🔧 {nombre}
          </h4>

          {responsable &&
            responsable !==
              nombre && (

            <p>
              👤 Responsable:{" "}
              {responsable}
            </p>

          )}

          <p>

            🔧{" "}

            {especialidades
              .map(nombreBonito)
              .join(", ")}

            {" · "}

            📍{" "}
            {negocio.barrio}

          </p>

          <p
            className={
              estado.abierto
                ? "estado abierto"
                : "estado cerrado"
            }
          >

            {estado.abierto
              ? "🟢"
              : "⚪"}{" "}

            {estado.texto}

          </p>

          <button
            onClick={() => {

              setNegocioSeleccionado(
                negocio
              );

              setMostrarHorario(
                false
              );

            }}
          >
            Ver detalles
          </button>

        </div>
      );
    };

  /* ===================================================
     FICHA COMPLETA
  =================================================== */

  const mostrarFicha =
    (negocio) => {

      const estado =
        obtenerEstado(
          negocio
        );

      const nombre =
        negocio.nombreNegocio ||
        negocio.nombre ||
        negocio.responsable ||
        "Sin nombre";

      const especialidades =
        obtenerEspecialidadesNegocio(
          negocio
        );

      return (
        <div className="destacados">

          <div className="navegacion">

            <button
              onClick={() => {

                setNegocioSeleccionado(
                  null
                );

                setMostrarHorario(
                  false
                );

              }}
            >
              ← Atrás
            </button>

            <button
              onClick={
                volverInicio
              }
            >
              ⌂ Inicio
            </button>

          </div>

          <div className="contenedor-logo-ficha">
            <img
              src={negocio.logo || "/logo.png.png"}
              alt={negocio.logo ? `Fotografía de ${nombre}` : "Imagen general de Talentosos Somos Todos"}
              className={`logo-negocio logo-ficha${negocio.logo ? "" : " logo-negocio-predeterminado"}`}
            />
          </div>

          <h3>
            🔧 {nombre}
          </h3>

          <div className="negocio">

            {negocio.responsable &&
              negocio.responsable !==
                nombre && (

              <p>
                👤 Responsable:{" "}
                {
                  negocio.responsable
                }
              </p>

            )}

            <p>

              🔧{" "}

              {especialidades
                .map(nombreBonito)
                .join(", ")}

            </p>

            {negocio.descripcion && (

              <p className="descripcion">
                {
                  negocio.descripcion
                }
              </p>

            )}

            <p>
              📍{" "}
              {negocio.barrio}
            </p>

            {negocio.tipoAtencion ===
              "Domicilio" && (

              <p>
                🚗 Servicio a domicilio
              </p>

            )}

            {negocio.tipoAtencion ===
              "Local" && (

              <>

                <p>

                  <button
                    className="direccion-boton"
                    onClick={() =>
                      abrirMapa(
                        negocio
                      )
                    }
                  >
                    🏠{" "}
                    {
                      negocio.direccion
                    }
                  </button>

                </p>

                <p>
                  🏪 Atención en local
                </p>

              </>

            )}

            {negocio.tipoAtencion ===
              "Local y domicilio" && (

              <>

                <p>

                  <button
                    className="direccion-boton"
                    onClick={() =>
                      abrirMapa(
                        negocio
                      )
                    }
                  >
                    🏠{" "}
                    {
                      negocio.direccion
                    }
                  </button>

                </p>

                <p>
                  🚗 Local y servicio a domicilio
                </p>

              </>

            )}

            <p
              className={
                estado.abierto
                  ? "estado abierto"
                  : "estado cerrado"
              }
            >

              {estado.abierto
                ? "🟢"
                : "⚪"}{" "}

              {estado.texto}

            </p>

            {estado.horario && (

              <p>
                🕐 Hoy:{" "}
                {estado.horario}
              </p>

            )}

            <button
              className="boton-horario"
              onClick={() =>
                setMostrarHorario(
                  !mostrarHorario
                )
              }
            >

              🕐{" "}

              {mostrarHorario
                ? "Ocultar horario"
                : "Ver horario"}

            </button>

            {mostrarHorario &&
              mostrarHorarioCompleto(
                negocio
              )}

            <button
              onClick={() =>
                abrirWhatsApp(
                  negocio
                )
              }
            >
              💬 WhatsApp
            </button>

          </div>

        </div>
      );
    };

  /* ===================================================
     SI ESTAMOS VIENDO UNA FICHA
  =================================================== */

  if (
    negocioSeleccionado
  ) {
    return mostrarFicha(
      negocioSeleccionado
    );
  }

  /* ===================================================
     BÚSQUEDA GENERAL
  =================================================== */

  if (
    busqueda &&
    busqueda.trim()
  ) {

    const textoBuscado =
      normalizar(
        busqueda
      );

    const resultados = buscarNegociosPublicados(listaNegocios, textoBuscado);

    return (
      <div className="destacados">

        <div className="navegacion">

          <button
            onClick={
              limpiarBusqueda
            }
          >
            ← Atrás
          </button>

          <button
            onClick={
              volverInicio
            }
          >
            ⌂ Inicio
          </button>

        </div>

        <h3>
          🔍 Resultados de búsqueda
        </h3>

        <p>
          Resultados para:{" "}
          {busqueda}
        </p>

        {errorCargaNegocios ? <p role="status">{errorCargaNegocios}</p> : cargandoNegocios ? <p role="status">Buscando en el directorio…</p> : resultados.length ===
        0 ? (

          <p>
            No encontramos negocios
            para "{busqueda}".
          </p>

        ) : (

          ordenarNegocios(
            resultados
          ).map(
            mostrarTarjeta
          )

        )}

      </div>
    );
  }

  /* ===================================================
     SI NO HAY CATEGORÍA
  =================================================== */

  if (
    !grupoSeleccionado
  ) {
    return null;
  }

  /* ===================================================
     CATEGORÍA SELECCIONADA
  =================================================== */

  const grupoSeleccionCanonico =
    grupoEquivalente(
      grupoSeleccionado
    );

  const negociosDelGrupo =
    listaNegocios.filter(
      (negocio) =>
        grupoEquivalente(
          negocio.grupo
        ) ===
        grupoSeleccionCanonico
    );

  const categoriaActual = catalogo.find((categoria) => normalizar(categoria.nombre) === normalizar(grupoSeleccionado));

  /* ===================================================
     SEGUNDA PANTALLA:
     SUBCATEGORÍAS
  =================================================== */

  if (
    !especialidadSeleccionada
  ) {

    const nombresEspecialidades = (categoriaActual?.especialidades || []).map((opcion) => opcion.nombre);
    const conteosEspecialidades = contarNegociosPorEspecialidad(negociosDelGrupo, nombresEspecialidades);
    const opciones = nombresEspecialidades.filter((opcion) => (conteosEspecialidades.get(opcion) || 0) > 0);

    return (
      <div className="destacados">

        <div className="navegacion">

          <button
            onClick={
              volverInicio
            }
          >
            ← Atrás
          </button>

          <button
            onClick={
              volverInicio
            }
          >
            ⌂ Inicio
          </button>

        </div>

        <h3>{grupoSeleccionado}</h3>

        {!cargandoNegocios && negociosDelGrupo.length === 0 && <p className="estado-catalogo">Todavía no hay negocios publicados en esta categoría. Puedes explorar sus especialidades.</p>}

        <h4>
          ¿Qué necesitas?
        </h4>

        {errorCargaNegocios ? <p role="status">{errorCargaNegocios}</p> : cargandoNegocios ? <p role="status">Cargando especialidades publicadas…</p> : opciones.length ===
        0 ? (

          <p>
            Aún no hay especialidades con negocios publicados en esta categoría.
          </p>

        ) : (

          <div className="botones-especialidades">

            {opciones.map(
              (opcion) => (

                <button
                  type="button"
                  key={opcion}
                  className={esEspecialidadOtros(opcion) ? "especialidad-otros" : ""}
                  onClick={() =>
                    setEspecialidadSeleccionada(
                      opcion
                    )
                  }
                >
                  {opcion} <span className="conteo-especialidad">({conteosEspecialidades.get(opcion)})</span>
                </button>

              )
            )}

          </div>

        )}

      </div>
    );
  }

  /* ===================================================
     TERCERA PANTALLA:
     PERSONAS QUE EJERCEN LA ESPECIALIDAD
  =================================================== */

  const negociosFiltrados =
    negociosDelGrupo.filter(
      (negocio) =>
        negocioTieneEspecialidad(
          negocio,
          especialidadSeleccionada
        )
    );

  return (
    <div className="destacados">

      <div className="navegacion">

        <button
          onClick={() =>
            setEspecialidadSeleccionada(
              ""
            )
          }
        >
          ← Atrás
        </button>

        <button
          onClick={
            volverInicio
          }
        >
          ⌂ Inicio
        </button>

      </div>

      <h3>{especialidadSeleccionada}</h3>

      {errorCargaNegocios ? <p role="status">{errorCargaNegocios}</p> : cargandoNegocios ? <p role="status">Cargando fichas publicadas…</p> : negociosFiltrados.length ===
      0 ? (

        <p>
          Aún no hay personas
          registradas en esta especialidad.
        </p>

      ) : (

        ordenarNegocios(
          negociosFiltrados
        ).map(
          mostrarTarjeta
        )

      )}

    </div>
  );
}

export default Destacados;
