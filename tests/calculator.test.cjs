const {test} = require('node:test');
const assert = require('node:assert/strict');
const {calculate, defaults, prismNd} = require('../calculator.js');
const near = (a, b, tolerance = 1e-11) => assert.ok(Math.abs(a-b) <= tolerance * Math.max(Math.abs(b), 1e-12), `${a} != ${b}`);

test('rod design agrees with the supplied Python functions (script default m = 0.25 A m^2)', () => {
  const r = calculate('cylinder', {...defaults.cylinder, moment: 0.25});
  assert.equal(r.valid, true);
  const reference = {copperMass: 0.018578122316268604, coreMass: 0.01930194526365569,
    gain: 44.32770650369886, nd: 0.020573654338404947, saturationMoment: 1.216};
  for (const [key, expected] of Object.entries(reference)) near(r[key], expected);
  // The script uses S_eff = A_c K; this calculator adds the air annulus up to the mean turn radius.
  // Power scales with S_eff^-2, wire area with S_eff^-1 and turns with S_eff.
  const ratio = Math.PI * 0.004 ** 2 * r.gain / r.effectiveArea;
  near(r.effectiveArea, Math.PI * 0.005 ** 2 + (r.gain - 1) * Math.PI * 0.004 ** 2);
  near(r.power, 0.1063638570912456 * ratio ** 2);
  near(r.diameter, 0.00015537088884176332 * Math.sqrt(ratio));
  near(r.turns, 3481.086008430192 / ratio);
});

test('cylinder without a core uses the mean turn area and is continuous with a weak core', () => {
  const p = {...defaults.cylinder, permeability: 1}, air = calculate('cylinder', p);
  near(air.effectiveArea, Math.PI * 0.005 ** 2);
  const weak = calculate('cylinder', {...p, permeability: 1 + 1e-9});
  assert.equal(weak.cored, true);
  near(weak.power, air.power, 1e-6); near(weak.turns, air.turns, 1e-6);
});

test('quad default (a = b, no core) reproduces P = 16 rho m^2 / (V S) and copper density mass', () => {
  const r = calculate('quad', defaults.quad);
  assert.equal(r.valid, true);
  near(r.volume, 4.8e-6);
  near(r.area, 0.0064);
  near(r.power, 16 * defaults.quad.resistivity * defaults.quad.moment ** 2 / (r.volume * r.area));
  near(calculate('quad', {...defaults.quad, moment: 0.25}).power, 0.5777994791666666);
  near(r.mass, 0.043008);
  assert.equal(r.coreMass, 0);
  assert.equal(r.gain, 1);
});

test('sized wire independently reconstructs target moment, copper volume and DC power', () => {
  for (const kind of ['cylinder', 'quad']) for (const voltage of [1.5, 3.3, 8, 12]) {
    const p = {...defaults[kind], voltage}, r = calculate(kind, p);
    near(r.turns * r.current * r.effectiveArea, p.moment);
    near(r.turns * r.turnLength * r.wireArea, r.volume);
    near(p.voltage * r.current, r.power);
    near(r.current ** 2 * r.resistance, r.power);
    near(r.diameter ** 2 * Math.PI / 4, r.wireArea);
  }
});

test('supply voltage resizes wire and turns without changing ideal power or mass', () => {
  for (const kind of ['cylinder', 'quad']) {
    const p = defaults[kind], base = calculate(kind, p), high = calculate(kind, {...p, voltage: p.voltage * 4});
    near(base.power, high.power); near(base.mass, high.mass);
    near(high.turns, base.turns * 4); near(high.diameter, base.diameter / 2);
  }
});

test('dipole target scales power quadratically, without changing mass', () => {
  for (const kind of ['cylinder', 'quad']) {
    const p = defaults[kind], base = calculate(kind, p), double = calculate(kind, {...p, moment: p.moment * 2});
    near(double.power, base.power * 4); near(double.mass, base.mass);
  }
});

test('copper fill scales copper mass and power reciprocally', () => {
  for (const kind of ['cylinder', 'quad']) {
    const p = defaults[kind], base = calculate(kind, p), half = calculate(kind, {...p, fill: p.fill / 2});
    near(half.copperMass, base.copperMass / 2); near(half.power, base.power * 2);
    near(half.coreMass, base.coreMass);
  }
});

test('invalid geometry and empty or nonfinite input are rejected', () => {
  for (const [kind, patch] of [['cylinder', {outerRadius: 4}], ['cylinder', {windingLength: 81}],
    ['cylinder', {rodLength: 8}], ['cylinder', {permeability: 0.5}], ['quad', {width: 80}], ['quad', {sideB: 4}],
    ['cylinder', {voltage: 0}], ['quad', {moment: NaN}], ['quad', {sideA: Infinity}], ['quad', {fill: 1.01}], ['quad', {permeability: 0.9}]]) {
    assert.equal(calculate(kind, {...defaults[kind], ...patch}).valid, false);
  }
});

test('source saturation estimate flags targets at and above the limit', () => {
  const r = calculate('cylinder', defaults.cylinder);
  for (const moment of [r.saturationMoment, r.saturationMoment * 1.1]) {
    const limited = calculate('cylinder', {...defaults.cylinder, moment});
    assert.equal(limited.saturated, true); assert.ok(limited.warnings.length);
  }
});

test('unrealizable wire has an explicit warning', () => {
  const r = calculate('cylinder', {...defaults.cylinder, voltage: 0.001});
  assert.equal(r.valid, true);
  assert.ok(r.warnings.some(warning => warning.includes('wider than the winding space')));
});

test('cylinder with unit permeability has no core', () => {
  const r = calculate('cylinder', {...defaults.cylinder, permeability: 1, rodLength: 8});
  assert.equal(r.valid, true); assert.equal(r.cored, false);
  assert.equal(r.gain, 1); assert.equal(r.coreMass, 0); assert.equal(r.saturationMoment, null);
});

test('rectangular quad follows P = 4 rho m^2 (a+b)^2 / (V a^2 b^2)', () => {
  const p = {...defaults.quad, sideA: 90, sideB: 40}, r = calculate('quad', p);
  const a = 0.09, b = 0.04, V = 2 * (a + b) * 0.005 * 0.005 * p.fill;
  near(r.volume, V);
  near(r.power, 4 * p.resistivity * p.moment ** 2 * (a + b) ** 2 / (V * a * a * b * b));
});

test('prism demagnetization factors match known limits', () => {
  near(prismNd(1, 1, 1), 1 / 3, 1e-12);
  near(prismNd(1, 2, 3) + prismNd(2, 3, 1) + prismNd(3, 1, 2), 1, 1e-12);
  assert.ok(prismNd(1, 1, 100) < 0.01); assert.ok(prismNd(100, 100, 1) > 0.95);
});

test('cored quad adds core mass, gain and lowers power', () => {
  const air = calculate('quad', defaults.quad), cored = calculate('quad', {...defaults.quad, permeability: 1000});
  assert.equal(cored.cored, true); assert.ok(cored.gain > 1);
  near(cored.coreMass, 0.075 * 0.075 * 0.002 * defaults.quad.coreDensity);
  near(cored.effectiveArea, cored.area + (cored.gain - 1) * cored.coreArea);
  assert.ok(cored.power < air.power);
  near(cored.turns * cored.current * cored.effectiveArea, defaults.quad.moment);
});

test('induction and flux follow the coil model and do not depend on voltage', () => {
  const {MU0} = require('../calculator.js');
  for (const kind of ['cylinder', 'quad']) for (const permeability of [1, 400]) {
    const p = {...defaults[kind], permeability}, r = calculate(kind, p), high = calculate(kind, {...p, voltage: p.voltage * 4});
    near(r.ampereTurns, p.moment / r.effectiveArea);
    near(high.induction, r.induction); near(high.flux, r.flux);
    if (r.cored) {
      // Core magnetization M = B/μ0 − H_int with H_int = B/(μ0 μr) must carry the core moment (K − 1)·N·I·A_c.
      const M = r.induction / MU0 * (1 - 1 / permeability);
      near(M * r.coreVolume, (r.gain - 1) * r.ampereTurns * r.coreArea);
      near(r.flux, r.induction * r.coreArea);
    } else near(r.flux, r.induction * r.area);
  }
  const square = calculate('quad', defaults.quad);
  near(square.induction, 2 * Math.SQRT2 * MU0 * square.ampereTurns / (Math.PI * 0.08));
  const air = calculate('cylinder', {...defaults.cylinder, permeability: 1});
  near(air.induction, MU0 * air.ampereTurns / Math.hypot(0.055, 0.01));
});
test('inductance matches the air-coil formulas, adds the core term and scales with N^2', () => {
  const {MU0} = require('../calculator.js');
  // Long thin air solenoid tends to μ0 N² S / l.
  const long = calculate('cylinder', {...defaults.cylinder, permeability: 1, rodRadius: 4.9, outerRadius: 5.1, windingLength: 2000});
  near(long.inductance, MU0 * long.turns ** 2 * long.area / 2, 0.003);
  assert.ok(calculate('cylinder', {...defaults.cylinder, permeability: 1, windingLength: 3}).warnings.some(w => w.includes('Short winding')));
  // Square air loop: (2 μ0 N² a / π)[ln(a / g) − 0.774] for a = b.
  const square = calculate('quad', defaults.quad), g = 0.2235 * 0.01;
  near(square.inductance, 2 * MU0 * square.turns ** 2 * 0.08 / Math.PI * (Math.log(0.08 / g) + Math.SQRT2 - 2 - Math.log(1 + Math.SQRT2) + Math.log(2)));
  for (const kind of ['cylinder', 'quad']) {
    const p = {...defaults[kind], permeability: 400}, r = calculate(kind, p), high = calculate(kind, {...p, voltage: p.voltage * 2});
    const length = (kind === 'cylinder' ? p.rodLength : p.coreLength) / 1000;
    near(r.coreInductance, MU0 * (r.gain - 1) * r.turns ** 2 * r.coreArea / length);
    near(r.inductance, r.airInductance + r.coreInductance);
    near(high.inductance, r.inductance * 4);
  }
});
