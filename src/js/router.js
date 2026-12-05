export class Router {
  constructor(onChange) {
    this.onChange = onChange;
    this.onHashChange = () => this.navigate(location.hash.slice(1) || '/dashboard');
    window.addEventListener('hashchange', this.onHashChange);
  }
  start() {
    this.navigate(location.hash.slice(1) || '/dashboard');
  }
  destroy() {
    window.removeEventListener('hashchange', this.onHashChange);
  }
  navigate(path) {
    if (location.hash !== `#${path}`) history.replaceState(null, '', `#${path}`);
    this.onChange(path);
  }
}
