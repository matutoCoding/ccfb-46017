/** 应用外壳：侧边导航 + 路由分发 + 启动 hydration */
import { appStore } from '../core/store';
import { hydrate } from '../core/data-service';
import { onRouteChange, parseHash, type Route } from './router';
import { tag, clear } from './dom';
import { renderStylesPage } from './pages/styles-page';
import { renderYarnsPage } from './pages/yarns-page';
import { renderPatternsPage } from './pages/patterns-page';
import { renderChartPage } from './pages/chart-page';
import { renderPreviewPage } from './pages/preview-page';
import { renderUsagePage } from './pages/usage-page';

const NAV: { route: Route['name']; label: string; icon: string; hash: string }[] = [
  { route: 'styles', label: '款式', icon: '🧥', hash: 'styles' },
  { route: 'yarns', label: '毛线库', icon: '🧶', hash: 'yarns' },
  { route: 'patterns', label: '花型编辑', icon: '✏️', hash: 'patterns' },
  { route: 'chart', label: '针织图', icon: '📋', hash: 'chart' },
  { route: 'preview', label: '三维预览', icon: '🧍', hash: 'preview' },
  { route: 'usage', label: '用量核算', icon: '🧮', hash: 'usage' },
];

export async function boot(root: HTMLElement): Promise<void> {
  root.append(tag('div', { class: 'boot' }, [tag('div', { class: 'spinner' }), tag('p', { text: '正在载入织间工作室…' })]));
  await hydrate();
  clear(root);

  const nav = tag('nav', { class: 'side-nav' }, [
    tag('div', { class: 'brand' }, [tag('span', { class: 'brand-mark', text: '🧶' }), tag('div', {}, [tag('strong', { text: '织间' }), tag('small', { class: 'muted', text: '针织设计工作室' })])]),
    tag('div', { class: 'nav-items' }, NAV.map((n) => tag('a', { class: 'nav-link', href: `#/${n.hash}`, 'data-route': n.route }, [
      tag('span', { class: 'nav-icon', text: n.icon }), tag('span', { text: n.label }),
    ]))),
  ]);

  const main = tag('main', { class: 'page' });
  const layout = tag('div', { class: 'app-layout' }, [nav, main]);
  root.append(layout);

  const render = (route: Route) => {
    // 高亮导航
    nav.querySelectorAll('.nav-link').forEach((a) => {
      a.classList.toggle('active', (a as HTMLElement).dataset.route === route.name);
    });
    if (!appStore.getState().hydrated) return;
    switch (route.name) {
      case 'styles': renderStylesPage(main); break;
      case 'yarns': renderYarnsPage(main); break;
      case 'patterns': renderPatternsPage(main, route.patternId); break;
      case 'chart': renderChartPage(main, route.patternId); break;
      case 'preview': renderPreviewPage(main, route.styleId); break;
      case 'usage': renderUsagePage(main, route.styleId); break;
    }
    main.scrollTop = 0;
  };

  onRouteChange(render);
  render(parseHash());
}
