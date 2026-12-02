/** Hash 路由：#/styles | #/yarns | #/patterns | #/chart | #/preview | #/usage */
export type Route =
  | { name: 'styles' }
  | { name: 'yarns' }
  | { name: 'patterns'; patternId?: string }
  | { name: 'chart'; patternId?: string }
  | { name: 'preview'; styleId?: string }
  | { name: 'usage'; styleId?: string };

export type RouteName = Route['name'];

const ROUTES: RouteName[] = ['styles', 'yarns', 'patterns', 'chart', 'preview', 'usage'];

export function parseHash(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [name, param] = raw.split('/');
  const root = (ROUTES as string[]).includes(name) ? (name as RouteName) : 'styles';
  if (root === 'patterns' || root === 'chart') return { name: root, patternId: param || undefined };
  if (root === 'preview') return { name: 'preview', styleId: param || undefined };
  if (root === 'usage') return { name: 'usage', styleId: param || undefined };
  return { name: root };
}

export function navigate(hash: string): void {
  window.location.hash = hash.startsWith('#') ? hash : `#/${hash}`;
}

export function onRouteChange(fn: (r: Route) => void): () => void {
  const handler = () => fn(parseHash());
  window.addEventListener('hashchange', handler);
  return () => window.removeEventListener('hashchange', handler);
}
