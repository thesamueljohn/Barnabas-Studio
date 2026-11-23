/** Lets non-React code (commands, the palette) navigate with the app router. Registered once from the root layout. */
let navigator: ((href: string) => void) | null = null;
export const setNavigator = (fn: ((href: string) => void) | null) => {
  navigator = fn;
};
export const navigateTo = (href: string) => (navigator ? navigator(href) : window.location.assign(href));
