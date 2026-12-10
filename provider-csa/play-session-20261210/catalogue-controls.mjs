import {createDashboard as originalDashboard} from '/csa-assets-r3/dashboard-catalogue.mjs?v=original-20261210-fast-1';
export {createWinnersPanel} from '/csa-assets-r3/dashboard-catalogue.mjs?v=original-20261210-fast-1';

export function createDashboard(options) {
  const dashboard = originalDashboard(options);
  const root = dashboard.element;
  const link = root.querySelector('a[href="/csa-assets-r3/catalogue-directory.html"]');
  // The original results row is clipped for screen readers. Keep links in flow.
  link.classList.add('csa-full-catalogue');
  root.querySelector('.csa-studio-rail').before(link);
  return dashboard;
}
