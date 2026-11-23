import { APPEARANCE_KEY } from "./model";

/**
 * Runs in <head> before the first paint so the page never flashes the wrong theme. It only sets attributes and
 * two numbers; all colours live in CSS. Kept as a string (and unit-tested by executing it) because it can't import code.
 */
export const BOOT_SCRIPT = `(function(){try{
var d=document.documentElement,a={};try{a=JSON.parse(localStorage.getItem(${JSON.stringify(APPEARANCE_KEY)})||"{}")||{};}catch(e){}
var t=a.theme==="light"||a.theme==="dark"?a.theme:"system";
var dark=t==="dark"||(t==="system"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);
d.setAttribute("data-theme",dark?"dark":"light");d.style.colorScheme=dark?"dark":"light";
d.setAttribute("data-density",a.density==="compact"?"compact":"comfortable");
d.setAttribute("data-motion",a.motion==="reduce"||a.motion==="full"?a.motion:"system");
var c=a.accent;if(c&&typeof c.h==="number"&&typeof c.c==="number"){d.style.setProperty("--accent-h",String(c.h));d.style.setProperty("--accent-c",String(c.c));}
}catch(e){}})();`;
