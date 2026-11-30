export const estadoInicialAdminAuth = {
  session: null,
  userId: null,
  esAdministradora: false,
  cargando: true,
  error: "",
  versionVerificacion: 0,
};

export function reducirAdminAuth(estado, accion) {
  switch (accion.tipo) {
    case "SESION": {
      const nuevaId = accion.session?.user?.id || null;
      const cambioUsuario = nuevaId !== estado.userId;
      const vuelveAIniciar = accion.evento === "SIGNED_IN";

      if (!nuevaId) {
        return {
          ...estado,
          session: null,
          userId: null,
          esAdministradora: false,
          cargando: false,
          error: accion.evento === "SIGNED_OUT" ? "" : estado.error,
          versionVerificacion: estado.versionVerificacion + (estado.userId ? 1 : 0),
        };
      }

      if (!cambioUsuario && !vuelveAIniciar) {
        // TOKEN_REFRESHED / INITIAL_SESSION del mismo usuario no deben
        // borrar el permiso ya confirmado.
        return { ...estado, session: accion.session };
      }

      return {
        ...estado,
        session: accion.session,
        userId: nuevaId,
        esAdministradora: false,
        cargando: true,
        error: "",
        versionVerificacion: estado.versionVerificacion + 1,
      };
    }

    case "INICIO_VERIFICACION":
      if (accion.userId !== estado.userId || accion.version !== estado.versionVerificacion) return estado;
      return { ...estado, cargando: true };

    case "RESULTADO_VERIFICACION":
      if (accion.userId !== estado.userId || accion.version !== estado.versionVerificacion) return estado;
      return {
        ...estado,
        esAdministradora: accion.esAdministradora,
        cargando: false,
        error: accion.error || (accion.esAdministradora ? "" : "Esta cuenta no tiene autorización de administración."),
      };

    case "ERROR_INICIO_SESION":
      return { ...estado, error: accion.error, cargando: false };

    case "LIMPIAR_ERROR":
      return { ...estado, error: "" };

    default:
      return estado;
  }
}
