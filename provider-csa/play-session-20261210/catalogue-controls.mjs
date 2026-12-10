import {createDashboard as originalDashboard} from '/csa-assets-r3/dashboard-catalogue.mjs?v=20261210';
export {createWinnersPanel} from '/csa-assets-r3/dashboard-catalogue.mjs?v=20261210';

export function createDashboard(options) {
  const dashboard = originalDashboard(options);
  const root = dashboard.element;
  const link = root.querySelector('a[href="/csa-assets-r3/catalogue-directory.html"]');
  // The original results row is clipped for screen readers. Keep links in flow.
  link.classList.add('csa-full-catalogue');
  root.querySelector('.csa-studio-rail').before(link);
  return dashboard;
}
export function demoForm(game) {
  const form = document.createElement('form');
  form.method = 'post';
  form.action = game.accountPath;
  form.className = 'csa-demo-form';
  const button = document.createElement('button');
  button.type = 'submit';
  button.name = 'mode';
  button.value = 'demo';
  button.textContent = 'Play demo';
  button.setAttribute('aria-label', 'Play demo · '+game.title);
  form.append(button);
  return form;
}
