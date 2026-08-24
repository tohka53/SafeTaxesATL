/**
 * Roles del sistema, de menor a mayor privilegio.
 *
 *  client      — sólo su propio expediente.
 *  preparer    — ve y edita expedientes de clientes.
 *  admin       — además edita el contenido del sitio (datos del despacho,
 *                reseñas) y ve los formularios externos.
 *  super_admin — además gestiona usuarios y asigna roles.
 *
 * El check constraint y los helpers is_staff() / is_admin() / is_super_admin()
 * viven en supabase/migration-admin-modules.sql; si añades un rol aquí,
 * añádelo también allá.
 */
export enum UserRole {
  Client = 'client',
  Preparer = 'preparer',
  Admin = 'admin',
  SuperAdmin = 'super_admin'
}

/** Puede ver expedientes de clientes (área /preparer). */
export const STAFF_ROLES: UserRole[] = [
  UserRole.Preparer,
  UserRole.Admin,
  UserRole.SuperAdmin
];

/** Puede editar el contenido público del sitio. */
export const ADMIN_ROLES: UserRole[] = [UserRole.Admin, UserRole.SuperAdmin];

export function isStaffRole(role: UserRole | null | undefined): boolean {
  return !!role && STAFF_ROLES.includes(role);
}

export function isAdminRole(role: UserRole | null | undefined): boolean {
  return !!role && ADMIN_ROLES.includes(role);
}

export function isSuperAdminRole(role: UserRole | null | undefined): boolean {
  return role === UserRole.SuperAdmin;
}
