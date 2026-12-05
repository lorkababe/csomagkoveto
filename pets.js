/* ==========================================================================
   Csomi kiskedvencek \u2013 anim\u00e1lt SVG-k (cica, kutya, f\u00f3ka, galamb)
   Az anim\u00e1ci\u00f3k a styles.css "pet-" oszt\u00e1lyaiban vannak; reduced-motion eset\u00e9n \u00e1llnak.
   ========================================================================== */
(function () {
  'use strict';

  const CAT = `
<svg class="pet pet-cat" viewBox="0 0 120 80" role="img" aria-label="cica">
  <g class="pet-body">
    <path class="pet-tail" d="M90 74 C108 70 110 48 100 36" fill="none" stroke="#f4a259" stroke-width="7" stroke-linecap="round"/>
    <g class="pet-ear pet-ear-l"><path d="M33 44 L38 16 L54 34 Z" fill="#f4a259"/><path d="M38.5 38 L40.5 23 L49 33 Z" fill="#fbcfe8"/></g>
    <g class="pet-ear pet-ear-r"><path d="M87 44 L82 16 L66 34 Z" fill="#f4a259"/><path d="M81.5 38 L79.5 23 L71 33 Z" fill="#fbcfe8"/></g>
    <ellipse cx="60" cy="52" rx="31" ry="25" fill="#f4a259"/>
    <path d="M47 34 q4 -4 8 0 M65 34 q4 -4 8 0" stroke="#d9822b" stroke-width="3" fill="none" stroke-linecap="round"/>
    <g class="pet-blink">
      <ellipse cx="48" cy="50" rx="4.4" ry="5.2" fill="#2b2118"/><ellipse cx="72" cy="50" rx="4.4" ry="5.2" fill="#2b2118"/>
      <circle cx="49.6" cy="48" r="1.5" fill="#fff"/><circle cx="73.6" cy="48" r="1.5" fill="#fff"/>
    </g>
    <path d="M57 58 h6 l-3 3.2 z" fill="#e8577a"/>
    <path d="M60 61 q-3 4 -7 2 M60 61 q3 4 7 2" stroke="#2b2118" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M33 56 h-15 M34 61 l-14 4 M87 56 h15 M86 61 l14 4" stroke="#2b2118" stroke-width="1.3" stroke-linecap="round"/>
    <ellipse cx="42" cy="77" rx="9" ry="5.5" fill="#f4a259"/><ellipse cx="78" cy="77" rx="9" ry="5.5" fill="#f4a259"/>
  </g>
</svg>`;

  const DOG = `
<svg class="pet pet-dog" viewBox="0 0 120 80" role="img" aria-label="kutya">
  <g class="pet-body">
    <path class="pet-wag" d="M90 72 q16 -6 17 -26" fill="none" stroke="#b9773f" stroke-width="7" stroke-linecap="round"/>
    <ellipse cx="60" cy="50" rx="28" ry="25" fill="#d9a066"/>
    <path d="M60 26 q8 2 10 12 q-6 -4 -10 -4 q-4 0 -10 4 q2 -10 10 -12z" fill="#f3dfc6"/>
    <g class="pet-earflop pet-earflop-l"><ellipse cx="35" cy="47" rx="9" ry="18" transform="rotate(22 35 47)" fill="#8a5a33"/></g>
    <g class="pet-earflop pet-earflop-r"><ellipse cx="85" cy="47" rx="9" ry="18" transform="rotate(-22 85 47)" fill="#8a5a33"/></g>
    <g class="pet-blink">
      <circle cx="50" cy="46" r="4" fill="#2b2118"/><circle cx="70" cy="46" r="4" fill="#2b2118"/>
      <circle cx="51.4" cy="44.6" r="1.4" fill="#fff"/><circle cx="71.4" cy="44.6" r="1.4" fill="#fff"/>
    </g>
    <ellipse cx="60" cy="60" rx="14" ry="10" fill="#f3dfc6"/>
    <ellipse cx="60" cy="55.5" rx="5.4" ry="3.8" fill="#2b2118"/>
    <path d="M60 59 v3 M60 62 q-4 3 -7 1 M60 62 q4 3 7 1" stroke="#2b2118" stroke-width="1.5" fill="none" stroke-linecap="round"/>
    <g class="pet-tongue"><path d="M56.5 63.5 h7 v5 a3.5 3.5 0 0 1 -7 0 z" fill="#f472a0"/><path d="M60 64 v5" stroke="#d94f86" stroke-width="1"/></g>
    <ellipse cx="44" cy="77" rx="9.5" ry="5.5" fill="#d9a066"/><ellipse cx="76" cy="77" rx="9.5" ry="5.5" fill="#d9a066"/>
  </g>
</svg>`;

  const SEAL = `
<svg class="pet pet-seal" viewBox="0 0 120 80" role="img" aria-label="f\u00f3ka">
  <g class="pet-bob">
    <g class="pet-box"><rect x="50" y="2" width="20" height="16" rx="3" fill="#c98b4f"/><rect x="58" y="2" width="4" height="16" fill="#f2c14e"/></g>
    <g class="pet-flip pet-flip-l"><path d="M26 70 q-14 4 -18 -5 q9 -3 20 -2 z" fill="#7f93a8"/></g>
    <g class="pet-flip pet-flip-r"><path d="M94 70 q14 4 18 -5 q-9 -3 -20 -2 z" fill="#7f93a8"/></g>
    <ellipse cx="60" cy="60" rx="38" ry="21" fill="#94a7bb"/>
    <circle cx="60" cy="40" r="19" fill="#a9bacb"/>
    <ellipse cx="60" cy="22.5" rx="6" ry="4" fill="#5b6b7c"/>
    <g class="pet-blink">
      <circle cx="52" cy="37" r="3.8" fill="#1f2630"/><circle cx="68" cy="37" r="3.8" fill="#1f2630"/>
      <circle cx="53.3" cy="35.5" r="1.3" fill="#fff"/><circle cx="69.3" cy="35.5" r="1.3" fill="#fff"/>
    </g>
    <ellipse cx="60" cy="46" rx="7.5" ry="5.4" fill="#d5dfe8"/>
    <ellipse cx="60" cy="44" rx="2.8" ry="1.9" fill="#1f2630"/>
    <path d="M50 47 h-11 M50 50 l-10 3 M70 47 h11 M70 50 l10 3" stroke="#1f2630" stroke-width="1.2" stroke-linecap="round"/>
    <circle cx="46.5" cy="44" r="2.8" fill="#f9a8c4" opacity=".7"/><circle cx="73.5" cy="44" r="2.8" fill="#f9a8c4" opacity=".7"/>
  </g>
</svg>`;

  const PIGEON = `
<svg class="pet pet-pigeon" viewBox="0 0 120 80" role="img" aria-label="galamb">
  <g class="pet-body">
    <path d="M92 60 l22 -6 l-4 10 l6 4 l-22 2 z" fill="#6b7689"/>
    <ellipse cx="66" cy="60" rx="31" ry="19" fill="#9aa5b8"/>
    <g class="pet-wing">
      <ellipse cx="76" cy="58" rx="20" ry="12" fill="#7d889c"/>
      <path d="M66 56 q10 4 22 0 M68 62 q9 3 20 0" stroke="#4b5566" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    </g>
    <path d="M58 79 v-5 M58 79 l-4 0 M66 79 v-5 M66 79 l-4 0" stroke="#e58a5a" stroke-width="2.4" stroke-linecap="round"/>
    <g class="pet-pigeon-head">
      <ellipse cx="44" cy="50" rx="12" ry="15" fill="#6f9c8c"/>
      <path d="M33 50 q11 9 22 0 q-2 8 -11 10 q-9 -2 -11 -10z" fill="#8a6fa8" opacity=".85"/>
      <circle cx="42" cy="31" r="12" fill="#9aa5b8"/>
      <g class="pet-blink"><circle cx="38.5" cy="29" r="3.3" fill="#f59e0b"/><circle cx="38.5" cy="29" r="1.6" fill="#1b1b1b"/></g>
      <ellipse cx="31.5" cy="32" rx="2.6" ry="1.6" fill="#eef1f5"/>
      <path d="M31 33.5 l-9 2 l9 2.2 z" fill="#3b3f4a"/>
    </g>
  </g>
</svg>`;

  window.CSOMI_PETS = { cat: CAT, dog: DOG, seal: SEAL, pigeon: PIGEON };
})();
