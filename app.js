/* UI uses the original Chamber optimizer classes and visual tokens. */
(function () {
  'use strict';
  const {calculate, defaults} = window.Magnetorquer;
  const $ = id => document.getElementById(id);
  const states = {cylinder: {...defaults.cylinder}, quad: {...defaults.quad}};
  let kind = location.hash === '#quad' ? 'quad' : 'cylinder';
  let frame;
  const specs = {
    moment: ['Target dipole moment', 'A·m²', 'any', 'Required magnetic dipole moment.'],
    voltage: ['Supply voltage', 'V', 'any', 'Used to size the ideal wire and turn count.'],
    rodRadius: ['Core radius', 'mm', 'any'], rodLength: ['Core length', 'mm', 'any'],
    outerRadius: ['Outer winding radius', 'mm', 'any', 'Measured from the core axis, including the core.'],
    windingLength: ['Winding length', 'mm', 'any'],
    fill: ['Winding fill factor', '—', 'any', 'Copper volume / winding-envelope volume (0 < k ≤ 1).'],
    permeability: ['Relative permeability μr', '—', 'any'],
    coreLength: ['Core thickness', 'mm', 'any', 'Core length along the coil axis.'],
    saturation: ['Saturation induction', 'T', 'any', 'Used for the rough saturation estimate in the supplied script.'],
    sideA: ['Mean coil side a', 'mm', 'any', 'Side length at the winding centreline.'],
    sideB: ['Mean coil side b', 'mm', 'any', 'Side length at the winding centreline.'],
    width: ['In-plane winding width', 'mm', 'any', 'Total copper-pack width across each side.'],
    thickness: ['Winding thickness', 'mm', 'any', 'Copper-pack thickness out of the coil plane.'],
    resistivity: ['Copper resistivity', 'Ω·m', 'any', 'Reference value: 1.775 × 10⁻⁸ Ω·m; no automatic temperature correction.'],
    copperDensity: ['Copper density', 'kg/m³', 'any'], coreDensity: ['Core density', 'kg/m³', 'any']
  };
  const fmt = (n, dp = 3) => !Number.isFinite(n) ? '—' : n !== 0 && (Math.abs(n) < 10 ** -dp || Math.abs(n) >= 1e8) ? n.toExponential(3) : n.toLocaleString('en-GB', {minimumFractionDigits: 0, maximumFractionDigits: dp});
  const mH = henry => henry === null ? NaN : henry * 1000;
  const val = (n, u, dp = 3) => Number.isFinite(n) ? `${fmt(n, dp)} ${u}` : '—';
  function field(key) {
    const [label, unit, step, help] = specs[key];
    return `<label class="field"><span class="field-label">${label}</span><span class="input-with-unit"><input id="input-${key}" data-key="${key}" type="number" min="${key === 'permeability' ? 1 : 0}" ${key === 'fill' ? 'max="1"' : ''} step="${step}" value="${Number.isFinite(states[kind][key]) ? states[kind][key] : ''}" required><span>${unit}</span></span>${help ? `<small>${help}</small>` : ''}</label>`;
  }
  const section = (title, description, keys) => `<section class="control-section"><div class="section-heading"><div><h2>${title}</h2><p>${description}</p></div></div><div class="field-grid two-columns">${keys.map(field).join('')}</div></section>`;
  function renderInputs() {
    $('inputSections').innerHTML = section('Design target', 'Size the winding for a target magnetic dipole moment.', ['moment', 'voltage']) +
      (kind === 'cylinder'
        ? section('Core geometry', 'Dimensions of the cylindrical magnetic core.', ['permeability', 'rodRadius', 'rodLength']) + section('Copper winding', 'Annular winding envelope around the core.', ['outerRadius', 'windingLength', 'fill'])
        : section('Quadrilateral coil geometry', 'Mean a × b rectangular path with a rectangular winding cross-section.', ['sideA', 'sideB', 'width', 'thickness', 'fill']) + section('Core', 'Rectangular core filling the inner opening.', ['permeability', 'coreLength'])) +
      `<details class="advanced-panel"><summary><span>Material properties</span></summary><div class="advanced-content">${field('saturation')}${field('coreDensity')}${field('resistivity')}${field('copperDensity')}</div></details>`;
    syncCoreFields();
    document.querySelectorAll('[data-tab]').forEach(button => {
      const active = button.dataset.tab === kind;
      button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1;
    });
    $('calculatorView').setAttribute('aria-labelledby', `tab-${kind}`);
    $('designTitle').textContent = kind === 'cylinder' ? 'Cylinder magnetorquer' : 'Quadrilateral magnetorquer';
    $('geometryCaption').textContent = kind === 'cylinder' ? 'Axial section; schematic, not to scale' : 'Plan view; schematic, not to scale';
    $('geometryMethod').textContent = kind === 'cylinder'
      ? 'r: core radius; rₒ: outer winding radius; L: core length; Lw: winding length. Mean turn radius r_m = (rₒ + r)/2, as in the supplied Python script. S = πr_m² (mean turn area); ℓ = 2πr_m; V = π(rₒ² − r²)Lw k; A_c = πr²; Vcore = A_c L. With μr = 1 there is no core: r is the bore radius and the core mass is zero.'
      : 'a, b: mean sides; w: in-plane winding width; t: out-of-plane thickness; L: core thickness. S = ab; ℓ = 2(a + b); V = 2(a + b)wtk. The copper volume follows a rectangular annular pack: outer sides a + w, b + w; inner sides a − w, b − w. The mean-area approximation is used for every turn. A core (μr > 1) fills the inner opening: A_c = (a − w)(b − w), Vcore = A_c L.';
    $('electricalMethod').textContent = kind === 'cylinder'
      ? 'Nd = 4[ln(L/r) − 1] / [(L/r)² − 4ln(L/r)] and K = 1 + (μr − 1) / [1 + (μr − 1)Nd] follow the rod PDF and Python script. S_eff = S + (K − 1)A_c: each turn links its own mean area plus the extra core flux. The sources use S_eff = A_c K, which omits the air annulus between core and mean turn (about 1 % in S_eff and 2.5 % in power for the defaults) and, without a core, would use the bore instead of the turn area. K = 1 and S_eff = S when μr = 1.'
      : 'Without a core K = 1, S_eff = S and P = 4ρm²(a + b)²/(Va²b²), which reduces to the square-coil PDF result 16ρm²/(VS) for a = b. With a core, Nd is the Aharoni (1998) axial factor of a uniformly magnetized (a − w) × (b − w) × L prism, K = 1 + (μr − 1)/[1 + (μr − 1)Nd] and S_eff = S + (K − 1)A_c.';
    $('limitationsMethod').textContent = kind === 'cylinder'
      ? 'The rod is treated as linear with a geometry-dependent demagnetization factor. The code rejects L/r ≤ e because the provided formula no longer gives a positive factor, and flags L/r < 10 as a caution, not a validated accuracy boundary. Saturation estimate msat = Bsat Vcore / μ₀ follows the Python script; it is not a nonlinear B–H model. Linear electrical outputs are suppressed at or above this estimate.'
      : 'Without a core this is the mean-turn model of the supplied air-coil PDF generalized to a rectangle. Finite winding width changes individual turn areas; that correction is not included. The cored variant is an extension not covered by the supplied references: the core is treated as linear and uniformly magnetized, adding (K − 1)A_c to the turn area. Saturation uses the same rough Bsat Vcore / μ₀ estimate. Example dimensions are editable starting values.';
    update();
  }
  // Core-only dimensions are disabled while μr = 1 (no core).
  function syncCoreFields() {
    const noCore = !(states[kind].permeability > 1);
    for (const key of ['coreLength', 'rodLength']) {
      const input = $(`input-${key}`); if (!input) continue;
      input.disabled = noCore; input.closest('.field').classList.toggle('is-disabled', noCore);
    }
  }
  function switchTab(next) {
    kind = next;
    history.replaceState(null, '', `${location.pathname}${location.search}#${kind}`);
    renderInputs();
  }
  $('tabList').addEventListener('click', event => { const button = event.target.closest('[data-tab]'); if (button) switchTab(button.dataset.tab); });
  $('tabList').addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'cylinder' : event.key === 'End' ? 'quad' : kind === 'cylinder' ? 'quad' : 'cylinder';
    switchTab(next); $(`tab-${next}`).focus();
  });
  window.addEventListener('hashchange', () => { kind = location.hash === '#quad' ? 'quad' : 'cylinder'; renderInputs(); });
  $('inputSections').addEventListener('input', event => {
    const input = event.target.closest('[data-key]'); if (!input) return;
    states[kind][input.dataset.key] = input.value.trim() === '' ? NaN : input.valueAsNumber;
    input.setAttribute('aria-invalid', String(!Number.isFinite(input.valueAsNumber) || input.valueAsNumber <= 0 || !input.validity.valid));
    if (input.dataset.key === 'permeability') syncCoreFields();
    $('resultStatus').textContent = 'Calculating'; $('resultStatusDot').className = 'status-dot';
    cancelAnimationFrame(frame); frame = requestAnimationFrame(update);
  });
  $('resetButton').addEventListener('click', () => { states[kind] = {...defaults[kind]}; renderInputs(); });
  // Native MathML builders for the design-equation table (no external renderer).
  const mi = s => `<mi>${s}</mi>`, mn = s => `<mn>${s}</mn>`, mo = s => `<mo>${s}</mo>`;
  const mrow = (...x) => `<mrow>${x.join('')}</mrow>`;
  const frac = (a, b) => `<mfrac>${mrow(a)}${mrow(b)}</mfrac>`;
  const sup = (b, e) => `<msup>${b}${e}</msup>`, sub = (b, s) => `<msub>${b}${s}</msub>`;
  const subt = (b, s) => sub(mi(b), `<mtext>${s}</mtext>`);
  const sqrt = (...x) => `<msqrt>${x.join('')}</msqrt>`;
  const paren = (...x) => mo('(') + x.join('') + mo(')');
  const eq = (lhs, ...rhs) => `<math displaystyle="true">${mrow(lhs, mo('='), ...rhs)}</math>`;
  const sym = {S: mi('S'), V: mi('V'), l: mi('ℓ'), K: mi('K'), m: mi('m'), U: mi('U'), q: mi('q'), N: mi('N'), R: mi('R'), I: mi('I'), P: mi('P'),
    rho: mi('ρ'), pi: mi('π'), r: mi('r'), L: mi('L'), k: mi('k'), a: mi('a'), b: mi('b'), w: mi('w'), t: mi('t'),
    ro: sub(mi('r'), mi('o')), Lw: sub(mi('L'), mi('w')), Nd: sub(mi('N'), mi('d')), Ac: subt('A', 'c'), Seff: subt('S', 'eff'),
    mur: sub(mi('μ'), mi('r')), Vcore: subt('V', 'core'), lwire: subt('l', 'wire'), Lr: mrow(mi('L'), mo('/'), mi('r'))};
  // Rows: [quantity, MathML, LaTeX, value, unit].
  function equations(r, p) {
    const s = sym, ln = (...x) => mi('ln') + mo('&#x2061;') + paren(...x);
    const gainRow = r.cored === false
      ? ['Core gain', eq(s.K, mn(1)), 'K = 1', r.gain, '—']
      : ['Core gain', eq(s.K, mn(1), mo('+'), frac(mrow(s.mur, mo('−'), mn(1)), mrow(mn(1), mo('+'), paren(s.mur, mo('−'), mn(1)), s.Nd))), 'K = 1 + \\frac{\\mu_r - 1}{1 + (\\mu_r - 1) N_d}', r.gain, '—'];
    const satRow = ['Saturation moment', eq(subt('m', 'sat'), frac(subt('B', 'sat') + s.Vcore, sub(mi('μ'), mn(0)))), 'm_\\mathrm{sat} = \\frac{B_\\mathrm{sat} V_\\mathrm{core}}{\\mu_0}', r.saturationMoment, 'A·m²'];
    let geometry, power;
    if (kind === 'cylinder') {
      geometry = [
        ['Mean turn area', eq(s.S, s.pi, sup(mrow(paren(frac(mrow(s.ro, mo('+'), s.r), mn(2)))), mn(2))), 'S = \\pi \\left(\\frac{r_o + r}{2}\\right)^2', r.area * 1e6, 'mm²'],
        ['Mean turn length', eq(s.l, mn(2), s.pi, frac(mrow(s.ro, mo('+'), s.r), mn(2))), '\\ell = 2\\pi \\frac{r_o + r}{2}', r.turnLength * 1000, 'mm'],
        ['Copper volume', eq(s.V, s.pi, paren(sup(s.ro, mn(2)), mo('−'), sup(s.r, mn(2))), s.Lw, s.k), 'V = \\pi (r_o^2 - r^2) L_w k', r.volume * 1e6, 'cm³'],
        ...(r.cored === false ? [] : [
          ['Core area', eq(s.Ac, s.pi, sup(s.r, mn(2))), 'A_\\mathrm{c} = \\pi r^2', r.coreArea * 1e6, 'mm²'],
          ['Core volume', eq(s.Vcore, s.Ac, s.L), 'V_\\mathrm{core} = A_\\mathrm{c} L', r.coreVolume * 1e6, 'cm³'],
          ['Demagnetization factor', eq(s.Nd, frac(mn(4) + mo('[') + ln(s.Lr) + mo('−') + mn(1) + mo(']'), sup(mrow(paren(s.Lr)), mn(2)) + mo('−') + mn(4) + ln(s.Lr))), 'N_d = \\frac{4\\left[\\ln(L/r) - 1\\right]}{(L/r)^2 - 4\\ln(L/r)}', r.nd, '—']]),
        gainRow,
        ['Effective area', eq(s.Seff, s.S, mo('+'), paren(s.K, mo('−'), mn(1)), s.Ac), 'S_\\mathrm{eff} = S + (K - 1) A_\\mathrm{c}', r.effectiveArea * 1e6, 'mm²'],
        ...(r.cored === false ? [] : [satRow])
      ];
      power = [eq(s.P, frac(s.rho + sup(s.m, mn(2)) + sup(s.l, mn(2)), s.V + sup(s.Seff, mn(2)))), 'P = \\frac{\\rho m^2 \\ell^2}{V S_\\mathrm{eff}^2}'];
    } else {
      geometry = [
        ['Mean turn area', eq(s.S, s.a, s.b), 'S = a b', r.area * 1e6, 'mm²'],
        ['Mean turn length', eq(s.l, mn(2), paren(s.a, mo('+'), s.b)), '\\ell = 2(a + b)', r.turnLength * 1000, 'mm'],
        ['Copper volume', eq(s.V, mn(2), paren(s.a, mo('+'), s.b), s.w, s.t, s.k), 'V = 2(a + b) w t k', r.volume * 1e6, 'cm³'],
        ...(r.cored === false ? [] : [
          ['Core area', eq(s.Ac, paren(s.a, mo('−'), s.w), paren(s.b, mo('−'), s.w)), 'A_\\mathrm{c} = (a - w)(b - w)', r.coreArea * 1e6, 'mm²'],
          ['Core volume', eq(s.Vcore, s.Ac, s.L), 'V_\\mathrm{core} = A_\\mathrm{c} L', r.coreVolume * 1e6, 'cm³'],
          ['Demagnetization factor', eq(s.Nd, subt('N', 'prism') + paren(s.a, mo('−'), s.w, mo(','), s.b, mo('−'), s.w, mo(','), s.L)), 'N_d = N_\\mathrm{prism}(a - w,\\ b - w,\\ L)', r.nd, '—']]),
        gainRow,
        ['Effective area', eq(s.Seff, s.S, mo('+'), paren(s.K, mo('−'), mn(1)), s.Ac), 'S_\\mathrm{eff} = S + (K - 1) A_\\mathrm{c}', r.effectiveArea * 1e6, 'mm²'],
        ...(r.cored === false ? [] : [satRow])
      ];
      power = r.cored
        ? [eq(s.P, frac(s.rho + sup(s.m, mn(2)) + sup(s.l, mn(2)), s.V + sup(s.Seff, mn(2)))), 'P = \\frac{\\rho m^2 \\ell^2}{V S_\\mathrm{eff}^2}']
        : [eq(s.P, frac(s.rho + sup(s.m, mn(2)) + sup(s.l, mn(2)), s.V + sup(s.Seff, mn(2))), mo('='), frac(mn(4) + s.rho + sup(s.m, mn(2)) + sup(mrow(paren(s.a, mo('+'), s.b)), mn(2)), s.V + sup(s.a, mn(2)) + sup(s.b, mn(2)))),
          'P = \\frac{\\rho m^2 \\ell^2}{V S_\\mathrm{eff}^2} = \\frac{4 \\rho m^2 (a + b)^2}{V a^2 b^2}'];
    }
    const electrical = [
      ['Electrical power', ...power, r.power * 1000, 'mW'],
      ['Bare conductor area', eq(s.q, frac(s.rho + s.m + s.l, s.Seff + s.U)), 'q = \\frac{\\rho m \\ell}{S_\\mathrm{eff} U}', r.wireArea * 1e6, 'mm²'],
      ['Bare wire diameter', eq(mi('d'), mn(2), sqrt(frac(s.q, s.pi))), 'd = 2\\sqrt{\\frac{q}{\\pi}}', r.diameter * 1000, 'mm'],
      ['Turn count', eq(s.N, frac(s.V, s.l + s.q)), 'N = \\frac{V}{\\ell q}', r.turns, '—'],
      ['Wire length', eq(s.lwire, s.N, s.l), 'l_\\mathrm{wire} = N \\ell', r.wireLength, 'm'],
      ['Resistance', eq(s.R, frac(s.rho + s.lwire, s.q)), 'R = \\frac{\\rho\\, l_\\mathrm{wire}}{q}', r.resistance, 'Ω'],
      ['Current', eq(s.I, frac(s.U, s.R)), 'I = \\frac{U}{R}', r.current * 1000, 'mA'],
      ['Ampere-turns', eq(mrow(s.N, s.I), frac(s.m, s.Seff)), 'N I = \\frac{m}{S_\\mathrm{eff}}', r.ampereTurns, 'A']
    ];
    const mu0 = sub(mi('μ'), mn(0)), Phi = mi('Φ'), Ha = subt('H', 'a');
    // Flux = centre (air) or core induction times the turn or core area, written out without a separate B row.
    const magnetic = r.cored === false ? [
      kind === 'cylinder'
        ? ['Magnetic flux', eq(Phi, frac(mu0 + s.N + s.I + s.S, sqrt(sup(s.Lw, mn(2)), mo('+'), sup(mrow(paren(s.ro, mo('+'), s.r)), mn(2))))), '\\Phi = \\frac{\\mu_0 N I S}{\\sqrt{L_w^2 + (r_o + r)^2}}', r.flux * 1e6, 'µWb']
        : ['Magnetic flux', eq(Phi, frac(mn(2) + mu0 + s.N + s.I + sqrt(sup(s.a, mn(2)), mo('+'), sup(s.b, mn(2))), s.pi)), '\\Phi = \\frac{2 \\mu_0 N I \\sqrt{a^2 + b^2}}{\\pi}', r.flux * 1e6, 'µWb']
    ] : [
      ['Applied field', eq(Ha, frac(mrow(s.N, s.I), s.L)), 'H_\\mathrm{a} = \\frac{N I}{L}', r.appliedField, 'A/m'],
      ['Core magnetic flux', eq(Phi, frac(mu0 + s.mur + Ha + s.Ac, mrow(mn(1), mo('+'), paren(s.mur, mo('−'), mn(1)), s.Nd))), '\\Phi = \\frac{\\mu_0 \\mu_r H_\\mathrm{a} A_\\mathrm{c}}{1 + (\\mu_r - 1) N_d}', r.flux * 1e6, 'µWb']
    ];
    const Lc = subt('L', 'coil'), Lair = subt('L', 'air'), Lcore = subt('L', 'core'), rm = sub(mi('r'), mi('m'));
    const where = (...x) => '<mspace width="1em"/>' + x.join(mo(',') + '<mspace width="0.5em"/>');
    const airRow = kind === 'cylinder'
      ? eq(r.cored === false ? Lc : Lair, frac(mu0 + sup(s.N, mn(2)) + s.pi + paren(sup(s.ro, mn(2)), mo('+'), s.ro, s.r, mo('+'), sup(s.r, mn(2))), mrow(mn(3), paren(s.Lw, mo('+'), mn('0.9'), rm))),
        where(rm + mo('=') + frac(mrow(s.ro, mo('+'), s.r), mn(2))))
      : eq(r.cored === false ? Lc : Lair, frac(mu0 + sup(s.N, mn(2)), s.pi), mo('['), s.a, ln(frac(mrow(mn(2), s.a), mi('g'))), mo('+'), s.b, ln(frac(mrow(mn(2), s.b), mi('g'))),
        mo('−'), s.a, ln(frac(mrow(s.a, mo('+'), mi('d')), s.b)), mo('−'), s.b, ln(frac(mrow(s.b, mo('+'), mi('d')), s.a)), mo('+'), mn(2), paren(mi('d'), mo('−'), s.a, mo('−'), s.b), mo(']'));
    // The loop formula is too wide to carry its definitions inline, so d and g get rows of their own.
    const loopTerms = kind === 'cylinder' ? [] : [
      ['Loop diagonal', eq(mi('d'), sqrt(sup(s.a, mn(2)), mo('+'), sup(s.b, mn(2)))), 'd = \\sqrt{a^2 + b^2}', Math.hypot(p.sideA, p.sideB), 'mm'],
      ['Bundle mean radius', eq(mi('g'), mn('0.2235'), paren(s.w, mo('+'), s.t)), 'g = 0.2235 (w + t)', 0.2235 * (p.width + p.thickness), 'mm']];
    const airLatex = (kind === 'cylinder'
      ? '= \\frac{\\mu_0 N^2 \\pi (r_o^2 + r_o r + r^2)}{3 (L_w + 0.9 r_m)}, \\quad r_m = \\frac{r_o + r}{2}'
      : '= \\frac{\\mu_0 N^2}{\\pi}\\left[a \\ln\\frac{2a}{g} + b \\ln\\frac{2b}{g} - a \\ln\\frac{a + d}{b} - b \\ln\\frac{b + d}{a} + 2(d - a - b)\\right]');
    const inductance = r.cored === false
      ? [['Inductance', airRow, 'L_\\mathrm{coil} ' + airLatex, mH(r.inductance), 'mH']]
      : [['Air-coil inductance', airRow, 'L_\\mathrm{air} ' + airLatex, r.airInductance * 1000, 'mH'],
        ['Core inductance', eq(Lcore, frac(mu0 + paren(s.K, mo('−'), mn(1)) + sup(s.N, mn(2)) + s.Ac, s.L)), 'L_\\mathrm{core} = \\frac{\\mu_0 (K - 1) N^2 A_\\mathrm{c}}{L}', r.coreInductance * 1000, 'mH'],
        ['Inductance', eq(Lc, Lair, mo('+'), Lcore), 'L_\\mathrm{coil} = L_\\mathrm{air} + L_\\mathrm{core}', mH(r.inductance), 'mH']];
    electrical.push(...inductance, ...magnetic);
    electrical.forEach(row => row.push(true));
    geometry.push(...loopTerms);
    const mass = [['Material mass', eq(mi('M'), sub(s.rho, '<mtext>Cu</mtext>'), s.V, ...(r.cored === false ? [] : [mo('+'), sub(s.rho, '<mtext>core</mtext>'), s.Vcore])),
      r.cored === false ? 'M = \\rho_\\mathrm{Cu} V' : 'M = \\rho_\\mathrm{Cu} V + \\rho_\\mathrm{core} V_\\mathrm{core}', r.mass * 1000, 'g']];
    return [...geometry, ...electrical, ...mass];
  }
  let latexRows = [];
  const icons = {
    copy: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5v-.5A1.5 1.5 0 0 0 9 1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5"/></svg>',
    done: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7"/></svg>',
    failed: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>'
  };
  function renderEquations(r, supported, p) {
    const rows = equations(r.valid ? r : {cored: p.permeability > 1 ? true : p.permeability === 1 ? false : undefined}, p);
    latexRows = rows.map(row => row[2]);
    $('equationBody').innerHTML = rows.map(([name, math, , number, unit, electrical], i) => {
      const shown = r.valid && (!electrical || supported) && Number.isFinite(number) ? fmt(number, 4) : '—';
      return `<tr><td>${name}</td><td class="equation-cell">${math}</td><td>${shown}</td><td>${unit}</td><td><button class="secondary-button copy-latex" type="button" data-latex="${i}" aria-label="Copy LaTeX for ${name}" title="Copy LaTeX">${icons.copy}</button></td></tr>`;
    }).join('');
  }
  async function copyText(value) {
    try { await navigator.clipboard.writeText(value); return true; } catch {
      const area = Object.assign(document.createElement('textarea'), {value});
      area.style.position = 'fixed'; area.style.opacity = '0'; document.body.append(area); area.select();
      const ok = document.execCommand('copy'); area.remove(); return ok;
    }
  }
  $('equationBody').addEventListener('click', async event => {
    const button = event.target.closest('[data-latex]'); if (!button) return;
    const ok = await copyText(latexRows[button.dataset.latex]);
    button.innerHTML = ok ? icons.done : icons.failed; button.title = ok ? 'Copied' : 'Copy failed';
    setTimeout(() => { button.innerHTML = icons.copy; button.title = 'Copy LaTeX'; }, 1400);
  });
  function update() {
    const p = states[kind], r = calculate(kind, p), supported = r.valid && !r.saturated;
    const cored = p.permeability > 1;
    $('designDescription').textContent = kind === 'cylinder'
      ? (cored ? 'Cylindrical magnetic core with a copper winding.' : 'Cylindrical winding without a magnetic core.')
      : (cored ? 'Rectangular a × b winding around a magnetic core.' : 'Rectangular a × b winding without a magnetic core.');
    $('modelFact').textContent = cored ? 'Core + copper' : 'Copper only';
    $('massNote').textContent = cored ? 'Copper + core' : 'Copper only';
    $('metricPower').textContent = supported ? val(r.power * 1000, 'mW', 2) : '—';
    $('metricMass').textContent = r.valid ? val(r.mass * 1000, 'g', 2) : '—';
    $('metricCurrent').textContent = supported ? val(r.current * 1000, 'mA', 2) : '—';
    $('metricDiameter').textContent = supported ? val(r.diameter * 1000, 'mm', 4) : '—';
    // Whole turns for winding; below one turn the continuous value is shown instead of a misleading 0.
    $('metricTurns').textContent = supported ? fmt(r.turns >= 1 ? Math.round(r.turns) : r.turns, 2) : '—';
    $('turnsNote').textContent = supported ? `Continuous N = ${fmt(r.turns, 2)}` : 'Rounded continuous estimate';
    const warnings = r.valid ? r.warnings : [r.error];
    $('resultStatus').textContent = !r.valid ? 'Check inputs' : r.saturated ? 'Saturation estimate exceeded' : warnings.length ? 'Review model limits' : 'Calculated';
    $('resultStatusDot').className = `status-dot ${!r.valid || r.saturated ? 'is-error' : warnings.length ? '' : 'is-good'}`;
    $('warningPanel').hidden = !warnings.length;
    $('warningPanel').classList.toggle('is-error', !r.valid || r.saturated);
    $('warningPanel').replaceChildren(...warnings.map(message => { const para = document.createElement('p'); para.textContent = message; return para; }));
    renderEquations(r, supported, p);
    if (!r.valid) {
      $('selectedDimensions').textContent = '—'; $('detailBody').innerHTML = '<tr><td colspan="3">Enter a valid set of parameters.</td></tr>';
      $('voltageBody').innerHTML = '<tr><td colspan="6">—</td></tr>';
      $('geometrySvg').innerHTML = '<text x="280" y="165" text-anchor="middle">Geometry unavailable: check inputs.</text>';
      $('tradeoffSvg').innerHTML = '<text x="280" y="165" text-anchor="middle">Plot unavailable: check inputs.</text>'; return;
    }
    $('selectedDimensions').textContent = kind === 'cylinder'
      ? (r.cored ? `Ø${fmt(p.rodRadius * 2)} × ${fmt(p.rodLength)} mm core` : `Ø${fmt(p.rodRadius * 2)} mm bore, no core`)
      : `${fmt(p.sideA)} × ${fmt(p.sideB)} mm mean sides${r.cored ? ', cored' : ''}`;
    const row = (name, number, unit, dp = 3, electrical = false) => [name, electrical && !supported ? '—' : fmt(number, dp), unit];
    const rows = [row('Copper mass', r.copperMass * 1000, 'g'), row('Core mass', r.coreMass * 1000, 'g'), row('Total material mass', r.mass * 1000, 'g'),
      row('Copper volume', r.volume * 1e6, 'cm³'), row('Mean turn length', r.turnLength * 1000, 'mm'), row('Mean turn area S', r.area * 1e6, 'mm²'),
      row('Effective area S_eff', r.effectiveArea * 1e6, 'mm²'),
      row('Turn count (continuous)', r.turns, 'turns', 2, true), row('Wire length', r.wireLength, 'm', 2, true), row('Resistance', r.resistance, 'Ω', 4, true),
      row('Inductance', mH(r.inductance), 'mH', 4, true), row('Time constant L/R', mH(r.inductance) / r.resistance, 'ms', 4, true),
      row('Ampere-turns N·I', r.ampereTurns, 'A', 3, true),
      row(r.cored ? 'Core magnetic flux Φ' : 'Magnetic flux Φ', r.flux * 1e6, 'µWb', 4, true)];
    if (r.cored) rows.push(row('Demagnetization factor Nd', r.nd, '—', 6), row('Core gain K', r.gain, '—', 3), row('Saturation moment (source estimate)', r.saturationMoment, 'A·m²', 3), row('Target / saturation estimate', 100 * p.moment / r.saturationMoment, '%', 2));
    $('detailBody').innerHTML = rows.map(([name, number, unit]) => `<tr><td>${name}</td><td>${number}</td><td>${unit}</td></tr>`).join('');
    const voltages = [...new Set([1.5, 2.5, 3.3, 5, 8, p.voltage])].sort((a, b) => a - b);
    $('voltageBody').innerHTML = voltages.map(voltage => {
      const option = calculate(kind, {...p, voltage});
      return `<tr${voltage === p.voltage ? ' class="is-selected"' : ''}><td>${fmt(voltage)}</td>${supported ? `<td>${fmt(option.diameter * 1000, 4)}</td><td>${fmt(option.turns, 2)}</td><td>${fmt(option.current * 1000, 2)}</td><td>${fmt(option.resistance, 4)}</td><td>${fmt(mH(option.inductance), 4)}</td>` : '<td>—</td><td>—</td><td>—</td><td>—</td><td>—</td>'}</tr>`;
    }).join('');
    drawGeometry(p, r); drawTradeoff(p, r);
  }
  const text = (x, y, content, cls = '', anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${content}</text>`;
  function dimension(x1, y1, x2, y2, label, tx, ty, anchor) {
    return `<path d="M${x1} ${y1}L${x2} ${y2}" class="coil-axis"/><path d="M${x1-4} ${y1-4}l8 8M${x2-4} ${y2-4}l8 8" class="coil-axis"/>${text(tx, ty, label, '', anchor)}`;
  }
  function drawGeometry(p, r) {
    let svg = '';
    if (kind === 'cylinder') {
      svg += '<path d="M35 160H525" class="coil-guide"/>';
      svg += r.cored ? '<rect x="75" y="140" width="410" height="40" rx="3" class="coil-core"/>' : '<rect x="145" y="140" width="270" height="40" class="coil-guide"/>';
      svg += '<rect x="145" y="98" width="270" height="42" class="coil-copper"/><rect x="145" y="180" width="270" height="42" class="coil-copper"/>';
      for (let x = 153; x < 414; x += 13) svg += `<path d="M${x} 100v38M${x} 182v38" class="coil-wire"/>`;
      if (r.cored) svg += dimension(75, 265, 485, 265, `Core length: ${fmt(p.rodLength)} mm`, 280, 287);
      svg += dimension(145, 66, 415, 66, `Winding: ${fmt(p.windingLength)} mm`, 280, 49);
      svg += dimension(440, 98, 440, 140, `Width: ${fmt(p.outerRadius - p.rodRadius)} mm`, 452, 123, 'start');
      svg += text(280, 164, r.cored ? `Core Ø${fmt(p.rodRadius*2)} mm · μr ${fmt(p.permeability)}` : `No core (μr = 1) · bore Ø${fmt(p.rodRadius*2)} mm`, r.cored ? '' : 'muted');
      svg += text(280, 244, `Winding outer Ø${fmt(p.outerRadius*2)} mm`, 'muted');
    } else {
      // Proportional a:b plan; the copper band is drawn at least 8 px wide so it stays visible.
      // The centre labels move to the left of the coil when they do not fit inside the inner opening.
      const labels = [[r.cored ? `Core μr ${fmt(p.permeability)} · ${fmt(p.coreLength)} mm thick` : 'No core (μr = 1)', r.cored ? '' : 'muted'],
        [`Thickness t: ${fmt(p.thickness)} mm`, ''], [`Inner: ${fmt(p.sideA-p.width)} × ${fmt(p.sideB-p.width)} mm`, 'muted']];
      const textW = Math.max(...labels.map(([label]) => label.length)) * 6.6, cy = 160;
      const layout = (cx, maxW) => {
        const scale = Math.min(maxW / (p.sideA + p.width), 190 / (p.sideB + p.width));
        const band = Math.max(p.width * scale, 8), hw = p.sideA * scale / 2, hh = p.sideB * scale / 2;
        return {cx, band, hw, hh, ox: hw + band / 2, oy: hh + band / 2, ix: hw - band / 2, iy: hh - band / 2};
      };
      let g = layout(280, 250);
      const inside = 2 * g.ix >= textW + 16 && 2 * g.iy >= 70;
      if (!inside) {
        const left = 20 + textW + 24;
        g = layout(0, 560 - left - 90);
        g.cx = left + g.ox;
      }
      const {cx, hw, hh, ox, oy, ix, iy} = g;
      svg += `<path d="M${cx-ox} ${cy-oy}H${cx+ox}V${cy+oy}H${cx-ox}Z M${cx-ix} ${cy-iy}V${cy+iy}H${cx+ix}V${cy-iy}Z" fill-rule="evenodd" class="coil-copper"/>`;
      if (r.cored) svg += `<rect x="${cx-ix}" y="${cy-iy}" width="${2*ix}" height="${2*iy}" class="coil-core"/>`;
      svg += `<rect x="${cx-hw}" y="${cy-hh}" width="${2*hw}" height="${2*hh}" class="coil-guide"/>`;
      svg += dimension(cx-hw, cy-oy-16, cx+hw, cy-oy-16, `a: ${fmt(p.sideA)} mm`, cx, cy-oy-24);
      svg += dimension(cx+ox+16, cy-hh, cx+ox+16, cy+hh, `b: ${fmt(p.sideB)} mm`, cx+ox+26, cy+4, 'start');
      svg += dimension(cx-ox, cy+oy+16, cx-ix, cy+oy+16, `Width w: ${fmt(p.width)} mm`, cx-ox, cy+oy+34, 'start');
      svg += labels.map(([label, cls], i) => inside ? text(cx, cy - 12 + 20 * i, label, cls) : text(20, cy - 12 + 20 * i, label, cls, 'start')).join('');
      svg += text(280, 318, `Copper fill: ${fmt(p.fill*100,1)}% · area S = ${fmt(r.area*1e6)} mm²`, 'muted');
    }
    $('geometrySvg').innerHTML = svg;
  }
  function drawTradeoff(p, r) {
    if (r.saturated) { $('tradeoffSvg').innerHTML = text(280, 165, 'Linear model unavailable at this target.'); return; }
    const samples = [];
    for (let i = 0; i <= 100; i++) {
      const scale = 0.4 + i * 0.016;
      const q = {...p};
      if (kind === 'cylinder') q.outerRadius = Math.sqrt(p.rodRadius ** 2 + scale * (p.outerRadius ** 2 - p.rodRadius ** 2));
      else { q.width = p.width * Math.sqrt(scale); q.thickness = p.thickness * Math.sqrt(scale); }
      const point = calculate(kind, q);
      if (point.valid) samples.push({x: point.copperMass * 1000, y: point.power * 1000});
    }
    if (!samples.length) { $('tradeoffSvg').innerHTML = text(280, 165, 'No valid plot range.'); return; }
    const minX = 0, maxX = Math.max(...samples.map(s => s.x))*1.05;
    const maxY = Math.max(...samples.map(s => s.y))*1.1;
    const x = value => 70 + (value-minX)/(maxX-minX)*455, y = value => 270 - value/maxY*230;
    let svg = '<path d="M70 40V270H525" class="coil-axis"/>';
    for (let i=0; i<=4; i++) {
      const vx = maxX*i/4, vy = maxY*i/4;
      svg += `<path d="M70 ${y(vy)}H525" class="coil-guide"/>` + text(60, y(vy)+4, fmt(vy,1), 'muted', 'end') + text(x(vx), 290, fmt(vx,1), 'muted');
    }
    svg += `<path d="${samples.map((s,i)=>(i?'L':'M')+x(s.x)+' '+y(s.y)).join(' ')}" class="coil-plot"/>`;
    svg += `<circle cx="${x(r.copperMass*1000)}" cy="${y(r.power*1000)}" r="5" class="coil-point"/>`;
    svg += text(78, 23, 'Power (mW)', 'muted', 'start') + text(300, 319, 'Copper mass (g)', 'muted');
    svg += text(515, 23, `Selected: ${fmt(r.copperMass*1000,2)} g / ${fmt(r.power*1000,2)} mW`, 'muted', 'end');
    $('tradeoffSvg').innerHTML = svg;
  }
  renderInputs();
})();
