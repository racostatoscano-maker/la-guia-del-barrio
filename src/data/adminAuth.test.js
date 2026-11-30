import test from "node:test";
import assert from "node:assert/strict";
import { estadoInicialAdminAuth, reducirAdminAuth } from "./adminAuth.js";

const sesion = (id, token) => ({
  access_token: token,
  user: { id },
});

test("conserva el permiso cuando Supabase renueva el token del mismo usuario", () => {
  let estado = reducirAdminAuth(estadoInicialAdminAuth, {
    tipo: "SESION", evento: "SIGNED_IN", session: sesion("admin-uuid", "token-1"),
  });
  estado = reducirAdminAuth(estado, {
    tipo: "RESULTADO_VERIFICACION", userId: "admin-uuid", version: estado.versionVerificacion, esAdministradora: true,
  });

  const renovado = reducirAdminAuth(estado, {
    tipo: "SESION", evento: "TOKEN_REFRESHED", session: sesion("admin-uuid", "token-2"),
  });

  assert.equal(renovado.esAdministradora, true);
  assert.equal(renovado.cargando, false);
  assert.equal(renovado.session.access_token, "token-2");
});

test("vuelve a verificar si cambia el usuario y descarta una respuesta vieja", () => {
  let estado = reducirAdminAuth(estadoInicialAdminAuth, {
    tipo: "SESION", evento: "SIGNED_IN", session: sesion("admin-uuid", "token-1"),
  });
  const versionAnterior = estado.versionVerificacion;
  estado = reducirAdminAuth(estado, {
    tipo: "RESULTADO_VERIFICACION", userId: "admin-uuid", version: versionAnterior, esAdministradora: true,
  });
  estado = reducirAdminAuth(estado, {
    tipo: "SESION", evento: "SIGNED_IN", session: sesion("otro-uuid", "token-2"),
  });

  assert.equal(estado.esAdministradora, false);
  assert.equal(estado.cargando, true);
  assert.equal(reducirAdminAuth(estado, {
    tipo: "RESULTADO_VERIFICACION", userId: "admin-uuid", version: versionAnterior, esAdministradora: true,
  }), estado);
});

test("limpia autorización al cerrar sesión", () => {
  const autenticado = reducirAdminAuth(estadoInicialAdminAuth, {
    tipo: "SESION", evento: "SIGNED_IN", session: sesion("admin-uuid", "token-1"),
  });
  const cerrado = reducirAdminAuth(autenticado, {
    tipo: "SESION", evento: "SIGNED_OUT", session: null,
  });

  assert.equal(cerrado.userId, null);
  assert.equal(cerrado.esAdministradora, false);
  assert.equal(cerrado.cargando, false);
});
