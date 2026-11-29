import { appLocale } from '../i18n/locale';
import type { AuthProvider } from './client';

export type AccountLink = { kind: 'confirm' | 'reset'; token: string | null };
export type AccountDestination = 'account' | 'publications';
export type AccountReturn = { destination: AccountDestination } | { destination: 'save'; title?: string };
export type ProviderReturn = 'cancelled' | 'failed';

type ReturnMethod = 'email' | 'provider';
const returnKey = 'mathplatform.motion.account-return';
const expiryMs = 60 * 60 * 1000;

export function providerSignInUrl(provider: AuthProvider): string {
  const returnPath = appLocale() === 'en' ? '/motion/?lang=en' : '/motion/';
  return '/api/auth/' + provider + '?next=' + encodeURIComponent(returnPath);
}

export function readAccountLink(url: URL): AccountLink | undefined {
  if (url.pathname !== '/motion/') return;
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (!fragment.has('confirm') && !fragment.has('reset')) return;
  const kind = fragment.has('confirm') ? 'confirm' : 'reset';
  const token = fragment.get(kind);
  const singleParameter = [...fragment].length === 1;
  return { kind, token: singleParameter && token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null };
}

export function takeAccountLink(): AccountLink | undefined {
  const url = new URL(window.location.href);
  const link = readAccountLink(url);
  if (link) window.history.replaceState(window.history.state, '', url.pathname + url.search);
  return link;
}

export function rememberAccountReturn(via: ReturnMethod, returnTo: AccountReturn) {
  try {
    const title = returnTo.destination === 'save' ? returnTo.title : undefined;
    window.sessionStorage.setItem(returnKey, JSON.stringify({ via, destination: returnTo.destination, title, expires: Date.now() + expiryMs }));
  } catch {
    // The account panel is the fallback when browser storage is unavailable.
  }
}

function readAccountReturn() {
  const value: unknown = JSON.parse(window.sessionStorage.getItem(returnKey) ?? 'null');
  return value && typeof value === 'object' ? value : undefined;
}

export function discardPendingSaveReturn() {
  try {
    const value = readAccountReturn();
    if (value && 'destination' in value && value.destination === 'save') window.sessionStorage.removeItem(returnKey);
  } catch {
    // The current save form remains available when browser storage is unavailable.
  }
}

export function takeAccountReturn(via: ReturnMethod): AccountReturn | undefined {
  try {
    const value = readAccountReturn();
    if (!value || !('via' in value) || value.via !== via) return;
    window.sessionStorage.removeItem(returnKey);
    if (!('expires' in value) || typeof value.expires !== 'number' || value.expires <= Date.now()
      || !('destination' in value)) return;
    if (value.destination === 'save') {
      return { destination: 'save', title: 'title' in value && typeof value.title === 'string' ? value.title : undefined };
    }
    if (value.destination === 'account' || value.destination === 'publications') return { destination: value.destination };
  } catch {
    // The account panel is the fallback when browser storage is unavailable.
  }
}

export function takeProviderReturn(): (AccountReturn & { outcome?: ProviderReturn }) | undefined {
  const url = new URL(window.location.href);
  if (url.pathname !== '/motion/') return;
  const value = url.searchParams.get('auth');
  const outcome = value === 'cancelled' || value === 'failed' ? value : undefined;
  const returnTo = takeAccountReturn('provider');
  if (outcome) {
    url.searchParams.delete('auth');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    return { ...(returnTo ?? { destination: 'account' }), outcome };
  }
  return returnTo;
}
