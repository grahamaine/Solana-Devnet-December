// "Use less data", part one: decided before the page is drawn, so the art and fonts are never asked for.
// On by itself when the phone is set to save data or the signal is very weak. The rest is in light.ts.
export const LIGHT_KEY = "light";
export const LIGHT_SCRIPT = `(function(){var v=null;try{v=localStorage.getItem("${LIGHT_KEY}")}catch(e){}var c=navigator.connection||{};if(v==="1"||(v===null&&(c.saveData||/2g/.test(c.effectiveType||""))))document.documentElement.setAttribute("data-light","")})()`;
