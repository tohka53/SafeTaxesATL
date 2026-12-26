import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';

import { AuthService } from '@core/services/auth.service';
import { SupabaseService } from '@core/services/supabase.service';

const SESSION_WAIT_MS = 2500;

function stayOrGoToCrm(auth: AuthService, router: Router): true | UrlTree {
  return auth.isAuthenticated && auth.role
    ? router.createUrlTree([auth.homeRouteForRole(auth.role)])
    : true;
}

/**
 * Login, registro y olvidé mi contraseña: quien ya tiene sesión va a su CRM.
 *
 * Sólo redirige si se conoce el rol. Sin perfil cargado, roleGuard devuelve a
 * '/' y los dos guards se quedarían mandándose al usuario uno al otro.
 */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  await auth.ready;
  return stayOrGoToCrm(auth, router);
};

/**
 * /auth/reset es para quien llega desde el enlace del correo, que ya trae una
 * sesión de recuperación. Quien está dentro y no viene de ese enlace cambia su
 * contraseña en /auth/password, con el menú del CRM.
 */
export const recoveryLinkGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (inject(SupabaseService).fromRecoveryLink) {
    return true;
  }
  await auth.ready;
  return auth.isAuthenticated ? router.createUrlTree(['/auth/password']) : true;
};

/**
 * Páginas informativas del sitio (inicio, nosotros, servicios, contacto y
 * catálogo): sólo se ven sin sesión; con sesión se va al CRM.
 *
 * Los enlaces directos a un formulario (/formulario/:type, /formsc...) y la
 * página de privacidad no llevan este guard a propósito: los primeros están
 * impresos y en códigos QR, y un cliente con sesión los tiene que poder llenar.
 *
 * A diferencia de guestGuard no espera sin límite: si Supabase no contesta, el
 * sitio público se muestra igual en vez de quedarse cargando. Si la sesión se
 * confirma después de ese límite, el usuario pasa al CRM en ese momento.
 */
export const publicSiteGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const timeout = new Promise<void>((resolve) => setTimeout(resolve, SESSION_WAIT_MS));
  await Promise.race([auth.ready, timeout]);

  void auth.ready.then(() => {
    const target = stayOrGoToCrm(auth, router);
    if (target !== true && router.url === state.url) {
      void router.navigateByUrl(target);
    }
  });
  return stayOrGoToCrm(auth, router);
};
