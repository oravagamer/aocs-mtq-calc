(function (root) {
  'use strict';
  const MU0 = 4e-7 * Math.PI;
  const defaults = {
    cylinder: {moment: 0.2, voltage: 3.3, rodRadius: 4, rodLength: 80, outerRadius: 6,
      windingLength: 55, fill: 0.6, permeability: 400, saturation: 0.38,
      resistivity: 1.775e-8, copperDensity: 8960, coreDensity: 4800},
    quad: {moment: 0.2, voltage: 3.3, sideA: 80, sideB: 80, width: 5, thickness: 5,
      fill: 0.6, permeability: 1, coreLength: 2, saturation: 0.38,
      resistivity: 1.775e-8, copperDensity: 8960, coreDensity: 4800}
  };
  function fail(message) { return {valid: false, error: message}; }
  // Aharoni (1998) axial demagnetization factor of a uniformly magnetized rectangular prism x × y × z, along z.
  function prismNd(x, y, z) {
    const a = x / 2, b = y / 2, c = z / 2;
    const r = Math.hypot(a, b, c), ab = Math.hypot(a, b), bc = Math.hypot(b, c), ac = Math.hypot(a, c);
    return ((b * b - c * c) / (2 * b * c) * Math.log((r - a) / (r + a))
      + (a * a - c * c) / (2 * a * c) * Math.log((r - b) / (r + b))
      + b / (2 * c) * Math.log((ab + a) / (ab - a)) + a / (2 * c) * Math.log((ab + b) / (ab - b))
      + c / (2 * a) * Math.log((bc - b) / (bc + b)) + c / (2 * b) * Math.log((ac - a) / (ac + a))
      + 2 * Math.atan(a * b / (c * r)) + (a ** 3 + b ** 3 - 2 * c ** 3) / (3 * a * b * c)
      + (a * a + b * b - 2 * c * c) / (3 * a * b * c) * r + c / (a * b) * (ac + bc)
      - (ab ** 3 + bc ** 3 + ac ** 3) / (3 * a * b * c)) / Math.PI;
  }
  function calculate(kind, p) {
    if (!['cylinder', 'quad'].includes(kind)) return fail('Choose a coil type.');
    for (const key of Object.keys(defaults[kind])) {
      if (!Number.isFinite(p[key]) || p[key] <= 0) return fail('Enter a positive value for every parameter.');
    }
    if (p.fill > 1) return fail('Winding fill factor must be greater than 0 and at most 1.');
    if (p.permeability < 1) return fail('Relative core permeability must be at least 1.');
    const cored = p.permeability > 1;
    let volume, turnLength, area, effectiveArea, gain = 1, coreVolume = 0, coreArea = 0, nd = null;
    const warnings = [];
    if (kind === 'cylinder') {
      const r = p.rodRadius / 1000, outer = p.outerRadius / 1000;
      const length = p.rodLength / 1000, winding = p.windingLength / 1000;
      if (outer <= r) return fail('Outer winding radius must be greater than the core radius.');
      // Turn area at the mean winding radius, as for the quadrilateral; the core adds (K − 1)·πr².
      const meanRadius = (outer + r) / 2;
      area = Math.PI * meanRadius * meanRadius;
      if (cored) {
        if (winding > length) return fail('Winding length must not exceed the core length.');
        const aspect = length / r;
        if (aspect <= Math.E) return fail('The supplied demagnetization formula requires L / r > e to give a positive factor.');
        nd = 4 * (Math.log(aspect) - 1) / (aspect * aspect - 4 * Math.log(aspect));
        if (!(nd > 0 && nd < 1)) return fail('The supplied demagnetization formula is outside its usable numerical range.');
        gain = 1 + (p.permeability - 1) / (1 + (p.permeability - 1) * nd);
        coreArea = Math.PI * r * r;
        coreVolume = coreArea * length;
        if (aspect < 10) warnings.push('Short core: the supplied demagnetization approximation has no validated accuracy range in the references.');
      }
      volume = Math.PI * (outer * outer - r * r) * winding * p.fill;
      turnLength = 2 * Math.PI * meanRadius;
    } else {
      const sa = p.sideA / 1000, sb = p.sideB / 1000, width = p.width / 1000, thickness = p.thickness / 1000;
      if (width >= Math.min(sa, sb)) return fail('In-plane winding width must be smaller than both mean coil sides.');
      turnLength = 2 * (sa + sb);
      area = sa * sb;
      volume = turnLength * width * thickness * p.fill;
      if (cored) {
        // Core fills the inner opening (a − w) × (b − w) and extends L along the coil axis.
        coreArea = (sa - width) * (sb - width);
        coreVolume = coreArea * p.coreLength / 1000;
        nd = prismNd(sa - width, sb - width, p.coreLength / 1000);
        if (!(nd > 0 && nd < 1)) return fail('The prism demagnetization factor is outside its usable numerical range.');
        gain = 1 + (p.permeability - 1) / (1 + (p.permeability - 1) * nd);
      }
    }
    effectiveArea = area + (gain - 1) * coreArea;
    const power = p.resistivity * p.moment ** 2 * turnLength ** 2 / (volume * effectiveArea ** 2);
    const wireArea = p.resistivity * p.moment * turnLength / (effectiveArea * p.voltage);
    const diameter = 2 * Math.sqrt(wireArea / Math.PI);
    const turns = volume / (turnLength * wireArea);
    const wireLength = volume / wireArea;
    const resistance = p.resistivity * wireLength / wireArea;
    const current = p.voltage / resistance;
    const copperMass = volume * p.copperDensity;
    const coreMass = coreVolume * p.coreDensity;
    const saturationMoment = cored ? p.saturation * coreVolume / MU0 : null;
    // N·I = m / S_eff does not depend on the supply voltage.
    const ampereTurns = turns * current;
    // Cored: H_a = N·I / L is the applied field that gives the core moment (K − 1)·N·I·A_c in S_eff, and
    // B = μ0 μr H_a / [1 + (μr − 1) Nd]; Φ is the flux through the core cross-section.
    // Air: field at the coil centre (finite solenoid, or rectangular loop of mean sides) and Φ ≈ B·S.
    let appliedField = null, induction, flux;
    if (cored) {
      appliedField = ampereTurns / ((kind === 'cylinder' ? p.rodLength : p.coreLength) / 1000);
      induction = MU0 * p.permeability * appliedField / (1 + (p.permeability - 1) * nd);
      flux = induction * coreArea;
    } else {
      induction = kind === 'cylinder'
        ? MU0 * ampereTurns / Math.hypot(p.windingLength / 1000, 2 * Math.sqrt(area / Math.PI))
        : 2 * MU0 * ampereTurns * Math.hypot(p.sideA, p.sideB) / (Math.PI * p.sideA * p.sideB) * 1000;
      flux = induction * area;
    }
    // Air-coil inductance: Wheeler long-coil form μ0 N² S_L / (L_w + 0.9 r_m), with S_L = π(r_o² + r_o r + r²)/3 the
    // turn area averaged over the thick winding (exact for a long solenoid), or a rectangular loop of mean sides with
    // the w × t bundle replaced by its geometric mean radius 0.2235(w + t).
    // A core adds μ0 (K − 1) N² A_c / L by reciprocity with the same applied field N·I / L as its moment.
    let airInductance;
    if (kind === 'cylinder') {
      const ro = p.outerRadius / 1000, ri = p.rodRadius / 1000, winding = p.windingLength / 1000;
      airInductance = MU0 * turns ** 2 * Math.PI * (ro * ro + ro * ri + ri * ri) / 3 / (winding + 0.9 * (ro + ri) / 2);
      if (winding < 0.8 * (ro + ri) / 2) warnings.push('Short winding (L_w < 0.8 r_m): the long-coil inductance formula loses accuracy.');
    } else {
      const a = p.sideA / 1000, b = p.sideB / 1000, d = Math.hypot(a, b), gmr = 0.2235 * (p.width + p.thickness) / 1000;
      airInductance = MU0 / Math.PI * turns ** 2 * (2 * (d - a - b) - a * Math.log((a + d) / b) - b * Math.log((b + d) / a)
        + a * Math.log(2 * a / gmr) + b * Math.log(2 * b / gmr));
    }
    const coreInductance = cored ? MU0 * (gain - 1) * turns ** 2 * coreArea / ((kind === 'cylinder' ? p.rodLength : p.coreLength) / 1000) : 0;
    let inductance = airInductance + coreInductance;
    if (!(airInductance > 0 && Number.isFinite(inductance))) {
      inductance = null;
      warnings.push('The winding cross-section is too large relative to the coil for the inductance formula; inductance is unavailable.');
    }
    const values = [power, wireArea, diameter, turns, wireLength, resistance, current, induction, flux, copperMass, coreMass];
    if (values.some(v => !Number.isFinite(v)) || values.slice(0, 10).some(v => v <= 0)) {
      return fail('These parameters exceed the numerical range. Use less extreme values.');
    }
    const depth = kind === 'cylinder' ? p.outerRadius - p.rodRadius : Math.min(p.width, p.thickness);
    if (diameter * 1000 > depth || (kind === 'cylinder' && diameter * 1000 > p.windingLength)) {
      warnings.push('The ideal bare wire is wider than the winding space. This geometry cannot accommodate that wire.');
    }
    if (turns < 1) warnings.push('The continuous model gives fewer than one turn; this is not a realizable winding.');
    const saturated = saturationMoment !== null && p.moment >= saturationMoment;
    if (saturated) warnings.push('Target reaches or exceeds the source saturation estimate. Linear power and wire-sizing results are unavailable.');    return {valid: true, kind, cored, power, wireArea, diameter, turns, wireLength, resistance, current,
      ampereTurns, appliedField, induction, flux, airInductance, coreInductance, inductance,
      copperMass, coreMass, mass: copperMass + coreMass, volume, coreVolume, coreArea, turnLength,
      area, effectiveArea, gain, nd, saturationMoment, saturated, warnings};
  }
  const api = {calculate, defaults, prismNd, MU0};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Magnetorquer = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
