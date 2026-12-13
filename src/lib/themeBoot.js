// Server-safe: runs in <head> before first paint so a saved dark theme never flashes light.
// Keep in step with lib/theme.js (key "crm-theme", untouched paths "/" and "/onboarding/").
export const THEME_BOOT = `(function(){try{var p=location.pathname;if(p==="/"||p.indexOf("/onboarding/")===0)return;var t=JSON.parse(localStorage.getItem("crm-theme")||"{}");var d=t.mode==="dark"||(t.mode==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);var e=document.documentElement;if(d)e.setAttribute("data-mode","dark");}catch(_){}})();`;
