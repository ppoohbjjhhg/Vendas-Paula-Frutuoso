export class Router {
  constructor(onChange) {
    this.onChange = onChange;
    window.addEventListener('hashchange', () => this.navigate(location.hash.slice(1) || '/dashboard'));
  }
  start() {
    this.navigate(location.hash.slice(1) || '/dashboard');
  }
  navigate(path) {
    if (location.hash !== `#${path}`) history.replaceState(null, '', `#${path}`);
    this.onChange(path);
  }
}
