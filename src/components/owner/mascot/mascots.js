// The floating agent's 8 characters (Owner Panel, "Floating agent"). Ported from the approved picker,
// owner-mascot-pack/mascot-reference.html: renderFace / renderBody are its face() / body() unchanged
// (same SVG shapes, gradients, colours, face parameters and mood rules); only the names changed and
// MC became MOOD_COLOR. Output: SVG markup for <svg viewBox="0 0 120 120">. Client-safe, no imports
// but the mood colours.
import { MOOD_COLOR as MC } from "../../../lib/owner/mascot/mood.js";

// face: { x, y, s (scale), ink (colour), glow (neon eyes, no highlights / blush), my (mouth offset) }
export const MASCOTS = [
  {
    "id": "orb",
    "name": "Orb",
    "description": "Kaanch ka chamakta gola. Shaant aur premium.",
    "face": {
      "x": 60,
      "y": 64,
      "s": 1,
      "ink": "#ffffff",
      "glow": false
    }
  },
  {
    "id": "robo",
    "name": "Robo",
    "description": "Metal ka robot, glass visor, antenna light mood ke rang mein.",
    "face": {
      "x": 60,
      "y": 62,
      "s": 0.8,
      "ink": "#5eead4",
      "glow": true
    }
  },
  {
    "id": "astro",
    "name": "Astro",
    "description": "Chhota astronaut, visor mein chamakti aankhein.",
    "face": {
      "x": 60,
      "y": 60,
      "s": 0.72,
      "ink": "#7dd3fc",
      "glow": true
    }
  },
  {
    "id": "cubie",
    "name": "Cubie",
    "description": "3D cube buddy, khilona jaisa.",
    "face": {
      "x": 52,
      "y": 70,
      "s": 0.8,
      "ink": "#431407",
      "glow": false
    }
  },
  {
    "id": "jelly",
    "name": "Jelly",
    "description": "Chamakdar jelly, dabta aur uchhalta hai.",
    "face": {
      "x": 60,
      "y": 68,
      "s": 0.95,
      "ink": "#042f2e",
      "glow": false
    }
  },
  {
    "id": "owl",
    "name": "Ullu",
    "description": "Mulayam plush ullu, samajhdaar advisor.",
    "face": {
      "x": 60,
      "y": 59,
      "s": 0.85,
      "ink": "#1e1b4b",
      "glow": false,
      "my": 6
    }
  },
  {
    "id": "cloud",
    "name": "Baadal",
    "description": "Naram cloud, halka sa shading.",
    "face": {
      "x": 62,
      "y": 70,
      "s": 0.85,
      "ink": "#1e293b",
      "glow": false
    }
  },
  {
    "id": "pixel",
    "name": "Pixel",
    "description": "Retro CRT screen, terminal green chehra.",
    "face": {
      "x": 60,
      "y": 56,
      "s": 0.72,
      "ink": "#6ee7b7",
      "glow": true
    }
  }
];
export const MASCOT_IDS = MASCOTS.map((m) => m.id);
export const mascotById = (id) => MASCOTS.find((m) => m.id === id) || MASCOTS.find((m) => m.id === "astro");

// A React useId() value (":r1:", "«r1»") as an SVG id prefix: letters, digits, _ and - only.
export const svgIdPrefix = (reactId) => `m${String(reactId).replace(/[^a-zA-Z0-9_-]/g, "")}_`;

// mood: happy | attentive | worried | alarmed
export function renderFace(f,md){
 const c=f.ink,s=f.s,x=f.x,y=f.y,ex=13*s,ey=y-4*s,my=(f.my||0);
 const gl=f.glow?` style="filter:drop-shadow(0 0 3px ${c})"`:"";
 let e,b="",m="",xt="";
 if(md==="alarmed"){
  e=`<circle cx="${x-ex}" cy="${ey}" r="${8*s}" fill="#fff" stroke="${c}" stroke-width="2"/><circle cx="${x+ex}" cy="${ey}" r="${8*s}" fill="#fff" stroke="${c}" stroke-width="2"/><g class="look"><circle cx="${x-ex}" cy="${ey}" r="${3*s}" fill="#111"/><circle cx="${x+ex}" cy="${ey}" r="${3*s}" fill="#111"/></g>`;
  b=`<path d="M${x-22*s} ${y-18*s} L${x-7*s} ${y-22*s} M${x+7*s} ${y-22*s} L${x+22*s} ${y-18*s}" stroke="${c}" stroke-width="${3*s}" stroke-linecap="round"/>`;
  m=`<ellipse cx="${x}" cy="${y+(14+my)*s}" rx="${6*s}" ry="${7.5*s}" fill="${c}"/><ellipse cx="${x}" cy="${y+(16+my)*s}" rx="${3.5*s}" ry="${3*s}" fill="#f87171"/>`;
 }else{
  const ry=(md==="attentive"?7.5:6.5)*s;
  e=`<g class="look"><ellipse cx="${x-ex}" cy="${ey}" rx="${5.5*s}" ry="${ry}" fill="${c}"/><ellipse cx="${x+ex}" cy="${ey}" rx="${5.5*s}" ry="${ry}" fill="${c}"/>${f.glow?"":`<circle cx="${x-ex-1.6*s}" cy="${ey-2.6*s}" r="${1.9*s}" fill="#fff"/><circle cx="${x+ex-1.6*s}" cy="${ey-2.6*s}" r="${1.9*s}" fill="#fff"/>`}</g>`;
  if(md==="happy"){m=`<path d="M${x-11*s} ${y+(9+my)*s} Q${x} ${y+(20+my)*s} ${x+11*s} ${y+(9+my)*s}" fill="none" stroke="${c}" stroke-width="${3.2*s}" stroke-linecap="round"/>`;
   if(!f.glow)xt=`<ellipse cx="${x-21*s}" cy="${y+7*s}" rx="${5*s}" ry="${3*s}" fill="#fb7185" opacity=".45"/><ellipse cx="${x+21*s}" cy="${y+7*s}" rx="${5*s}" ry="${3*s}" fill="#fb7185" opacity=".45"/>`;}
  if(md==="attentive"){b=`<path d="M${x-19*s} ${y-16*s} L${x-8*s} ${y-16*s} M${x+8*s} ${y-20*s} Q${x+14*s} ${y-22*s} ${x+20*s} ${y-18*s}" stroke="${c}" stroke-width="${2.6*s}" stroke-linecap="round" fill="none"/>`;m=`<path d="M${x-6*s} ${y+(13+my)*s} Q${x} ${y+(15+my)*s} ${x+6*s} ${y+(12+my)*s}" stroke="${c}" stroke-width="${3*s}" stroke-linecap="round" fill="none"/>`;}
  if(md==="worried"){b=`<path d="M${x-21*s} ${y-14*s} L${x-8*s} ${y-20*s} M${x+8*s} ${y-20*s} L${x+21*s} ${y-14*s}" stroke="${c}" stroke-width="${2.6*s}" stroke-linecap="round"/>`;m=`<path d="M${x-9*s} ${y+(17+my)*s} Q${x} ${y+(9+my)*s} ${x+9*s} ${y+(17+my)*s}" fill="none" stroke="${c}" stroke-width="${3*s}" stroke-linecap="round"/>`;xt=`<path d="M${x+28*s} ${y-24*s} q${5*s} ${8*s} 0 ${11*s} q${-5*s} ${-3*s} 0 ${-11*s}z" fill="#93c5fd" stroke="#fff" stroke-width="1"/>`;}
 }
 return `<g${gl}><g class="eyes">${e}</g>${b}${m}</g>${xt}`;
}

// id: a MASCOTS id; u: the unique id prefix (gradient ids are `${u}a`, `${u}b`…); md: the mood.
export function renderBody(id,u,md){
 const mc=MC[md];
 switch(id){
 case"orb":return`<defs><radialGradient id="${u}a" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#bfdbfe"/><stop offset=".35" stop-color="#3b82f6"/><stop offset="1" stop-color="#1e1b6b"/></radialGradient><radialGradient id="${u}b" cx="50%" cy="100%" r="60%"><stop offset="0" stop-color="${mc}" stop-opacity=".55"/><stop offset="1" stop-color="${mc}" stop-opacity="0"/></radialGradient></defs>
  <circle cx="60" cy="62" r="45" fill="url(#${u}a)"/><circle cx="60" cy="62" r="45" fill="url(#${u}b)"/><circle cx="60" cy="62" r="44" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/>
  <ellipse cx="43" cy="38" rx="15" ry="8" fill="#fff" opacity=".6" transform="rotate(-28 43 38)"/><circle cx="80" cy="88" r="4" fill="#fff" opacity=".25"/>`;
 case"robo":return`<defs><linearGradient id="${u}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8fafc"/><stop offset=".6" stop-color="#cbd5e1"/><stop offset="1" stop-color="#64748b"/></linearGradient><linearGradient id="${u}e" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#475569"/><stop offset=".5" stop-color="#cbd5e1"/><stop offset="1" stop-color="#475569"/></linearGradient><radialGradient id="${u}v" cx="45%" cy="35%" r="75%"><stop offset="0" stop-color="#1e293b"/><stop offset="1" stop-color="#020617"/></radialGradient><radialGradient id="${u}l" cx="40%" cy="35%" r="65%"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="${mc}"/><stop offset="1" stop-color="${mc}" stop-opacity=".7"/></radialGradient></defs>
  <rect x="57.5" y="12" width="5" height="18" rx="2" fill="url(#${u}e)"/><circle class="gb" cx="60" cy="12" r="10" fill="${mc}" opacity=".35"/><circle cx="60" cy="12" r="6.5" fill="url(#${u}l)"/>
  <rect x="11" y="48" width="14" height="26" rx="6" fill="url(#${u}e)"/><rect x="95" y="48" width="14" height="26" rx="6" fill="url(#${u}e)"/>
  <rect x="20" y="27" width="80" height="70" rx="22" fill="url(#${u}a)"/><rect x="20" y="27" width="80" height="70" rx="22" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.5"/>
  <rect x="29" y="37" width="62" height="48" rx="14" fill="url(#${u}v)"/><path d="M35 44 Q48 38 66 40 L60 46 Q46 45 37 50 Z" fill="#fff" opacity=".13"/>`;
 case"astro":return`<defs><radialGradient id="${u}h" cx="35%" cy="28%" r="80%"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#e2e8f0"/><stop offset="1" stop-color="#94a3b8"/></radialGradient><radialGradient id="${u}v" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="#334155"/><stop offset=".7" stop-color="#0f172a"/><stop offset="1" stop-color="#020617"/></radialGradient></defs>
  <rect x="34" y="90" width="52" height="14" rx="7" fill="#94a3b8"/><rect x="34" y="90" width="52" height="6" rx="3" fill="#cbd5e1"/>
  <circle cx="60" cy="56" r="44" fill="url(#${u}h)"/><circle cx="16" cy="58" r="6" fill="${mc}"/><circle cx="104" cy="58" r="6" fill="${mc}"/>
  <rect x="26" y="34" width="68" height="50" rx="25" fill="url(#${u}v)"/><path d="M34 46 Q46 34 70 36 Q56 42 40 56 Z" fill="#fff" opacity=".2"/><circle cx="82" cy="74" r="3" fill="#fff" opacity=".25"/><ellipse cx="44" cy="22" rx="10" ry="5" fill="#fff" opacity=".7" transform="rotate(-20 44 22)"/>`;
 case"cubie":return`<defs><linearGradient id="${u}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdba74"/><stop offset="1" stop-color="#f97316"/></linearGradient><linearGradient id="${u}t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffedd5"/><stop offset="1" stop-color="#fed7aa"/></linearGradient><linearGradient id="${u}r" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c2410c"/><stop offset="1" stop-color="#9a3412"/></linearGradient></defs>
  <path d="M22 38 L40 22 L104 22 L86 38 Z" fill="url(#${u}t)"/><path d="M86 38 L104 22 L104 86 L86 102 Z" fill="url(#${u}r)"/><rect x="22" y="38" width="64" height="64" rx="6" fill="url(#${u}f)"/>
  <path d="M28 44 L52 44 L28 66 Z" fill="#fff" opacity=".22"/><rect x="22" y="38" width="64" height="64" rx="6" fill="none" stroke="#fff" stroke-opacity=".35"/>
  <circle cx="98" cy="30" r="4" fill="${mc}"/>`;
 case"jelly":return`<defs><radialGradient id="${u}j" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="#99f6e4"/><stop offset=".45" stop-color="#14b8a6"/><stop offset="1" stop-color="#115e59"/></radialGradient></defs>
  <g class="sq"><path d="M60 20 Q96 20 102 60 Q106 100 72 102 L48 102 Q14 100 18 60 Q24 20 60 20 Z" fill="url(#${u}j)"/>
  <ellipse cx="42" cy="38" rx="13" ry="8" fill="#fff" opacity=".55" transform="rotate(-25 42 38)"/><circle cx="84" cy="84" r="5" fill="#fff" opacity=".22"/><path d="M28 92 Q60 108 92 92" stroke="${mc}" stroke-width="3" fill="none" opacity=".7"/></g>`;
 case"owl":return`<defs><radialGradient id="${u}o" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="#c4b5fd"/><stop offset=".55" stop-color="#7c3aed"/><stop offset="1" stop-color="#3b0764"/></radialGradient><radialGradient id="${u}w" cx="45%" cy="35%" r="70%"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#ddd6fe"/></radialGradient><linearGradient id="${u}k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fcd34d"/><stop offset="1" stop-color="#d97706"/></linearGradient></defs>
  <path d="M28 36 L36 14 L48 32 Z M72 32 L84 14 L92 36 Z" fill="#5b21b6"/><ellipse cx="60" cy="64" rx="42" ry="44" fill="url(#${u}o)"/>
  <ellipse cx="60" cy="84" rx="24" ry="20" fill="url(#${u}w)" opacity=".85"/><circle cx="49" cy="55" r="14" fill="url(#${u}w)"/><circle cx="71" cy="55" r="14" fill="url(#${u}w)"/>
  <path d="M55 64 L65 64 L60 72 Z" fill="url(#${u}k)"/><ellipse cx="46" cy="106" rx="8" ry="4" fill="#f59e0b"/><ellipse cx="74" cy="106" rx="8" ry="4" fill="#f59e0b"/><ellipse cx="40" cy="34" rx="9" ry="5" fill="#fff" opacity=".35" transform="rotate(-25 40 34)"/>`;
 case"cloud":return`<defs><radialGradient id="${u}c" cx="40%" cy="25%" r="85%"><stop offset="0" stop-color="#ffffff"/><stop offset=".65" stop-color="#eef2ff"/><stop offset="1" stop-color="#a5b4fc"/></radialGradient></defs>
  <path d="M30 98 Q8 98 10 78 Q12 60 30 60 Q30 36 52 34 Q68 22 84 38 Q104 36 106 58 Q118 64 114 82 Q110 98 92 98 Z" fill="url(#${u}c)"/>
  <ellipse cx="50" cy="44" rx="12" ry="6" fill="#fff" opacity=".9"/><path d="M24 96 Q60 106 96 96" stroke="${mc}" stroke-width="3" fill="none" opacity=".6"/>`;
 case"pixel":return`<defs><linearGradient id="${u}m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3f4f6"/><stop offset="1" stop-color="#9ca3af"/></linearGradient><radialGradient id="${u}s" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#065f46"/><stop offset="1" stop-color="#022c22"/></radialGradient><pattern id="${u}p" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="2" fill="#000" opacity=".25"/></pattern></defs>
  <rect x="48" y="88" width="24" height="12" fill="#6b7280"/><rect x="34" y="98" width="52" height="8" rx="4" fill="url(#${u}m)"/>
  <rect x="14" y="20" width="92" height="72" rx="14" fill="url(#${u}m)"/><rect x="14" y="20" width="92" height="72" rx="14" fill="none" stroke="#fff" stroke-opacity=".8"/>
  <rect x="23" y="29" width="74" height="54" rx="10" fill="url(#${u}s)"/><rect x="23" y="29" width="74" height="54" rx="10" fill="url(#${u}p)"/><path d="M28 34 Q50 30 70 32 L64 38 Q46 37 30 42 Z" fill="#fff" opacity=".12"/><circle cx="96" cy="88" r="3" fill="${mc}"/>`;
 }
}
