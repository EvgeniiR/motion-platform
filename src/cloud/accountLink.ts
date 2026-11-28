export type AccountLink = { kind: 'confirm' | 'reset'; token: string | null };
export type AccountDestination = 'account' | 'publications' | 'save';
export type ProviderReturn = 'cancelled' | 'failed';

const returnKey = 'mathplatform.motion.account-return';
const expiryMs = 60 * 60 * 1000;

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

export function rememberAccountReturn(via: 'email' | 'provider', destination: AccountDestination) {
  try {
    window.sessionStorage.setItem(returnKey, JSON.stringify({ via, destination, expires: Date.now() + expiryMs }));
  } catch {
    // The account panel is the fallback when browser storage is unavailable.
  }
}

export function takeAccountReturn(via: 'email' | 'provider'): AccountDestination | undefined {
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(returnKey) ?? 'null');
    if (value && typeof value === 'object' && 'via' in value && value.via === via) {
      window.sessionStorage.removeItem(returnKey);
      if ('expires' in value && typeof value.expires === 'number' && value.expires > Date.now()
        && 'destination' in value && (value.destination === 'account' || value.destination === 'publications' || value.destination === 'save')) {
        return value.destination;
      }
    }
  } catch {
    // The account panel is the fallback when browser storage is unavailable.
  }
}

export function takeProviderReturn(): { destination: AccountDestination; outcome?: ProviderReturn } | undefined {
  const url = new URL(window.location.href);
  if (url.pathname !== '/motion/') return;
  const value = url.searchParams.get('auth');
  const outcome = value === 'cancelled' || value === 'failed' ? value : undefined;
  const destination = takeAccountReturn('provider');
  if (outcome) {
    url.searchParams.delete('auth');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    return { destination: destination ?? 'account', outcome };
  }
  if (destination) return { destination };
}
