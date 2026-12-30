'use strict';

const test = require('node:test');
const assert = require('node:assert');

const S = require('../public/js/scope.js');
const { TrackStore } = require('../src/acmi/TrackStore');

const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got}, want ${want}`);
const deg = (rad) => (rad * 180) / Math.PI;
/** direction on screen from a to b, as a clockwise rotation from screen-up */
const towards = (a, b) => deg(Math.atan2(b.x - a.x, a.y - b.y));

const MAX_NM = 12;
const GP_FT_PER_NM = Math.tan((3 * Math.PI) / 180) * 1852 * 3.28084;
const azimuth = S.parProjection({ left: 50, width: 800, maxNm: MAX_NM, baseY: 150, pxPerUnit: 45 });
const elevation = S.parProjection({ left: 50, width: 800, maxNm: MAX_NM, baseY: 220, pxPerUnit: 0.03 });

/* ---------- logarithmic range sweep ---------- */

test('scope: the range sweep is logarithmic and pinned at both ends', () => {
  assert.strictEqual(S.logRange(0, MAX_NM), 0);
  near(S.logRange(MAX_NM, MAX_NM), 1, 1e-12, 'far edge');

  // equal ratios of the distance to the antenna take equal lengths on the scope
  const x = (fromAntennaNm) => S.logRange(fromAntennaNm - S.SETBACK_NM, MAX_NM);
  near(x(2) - x(1), x(4) - x(2), 1e-12, 'octaves');
  near(x(4) - x(2), x(8) - x(4), 1e-12, 'octaves');

  for (let nm = 1; nm < MAX_NM; nm++) {
    const inner = S.logRange(nm, MAX_NM) - S.logRange(nm - 1, MAX_NM);
    const outer = S.logRange(nm + 1, MAX_NM) - S.logRange(nm, MAX_NM);
    assert.ok(inner > outer, `mile ${nm} must be wider than mile ${nm + 1}`);
  }
});

test('scope: an aircraft crossing the threshold does not jump', () => {
  for (const [project, offset] of [[azimuth, 0.05], [elevation, 50]]) {
    const before = project(0.001, offset);
    const after = project(-0.001, offset);
    near(after.x, before.x, 1.5, 'x');
    near(after.y, before.y, 0.5, 'y');
  }
  assert.ok(azimuth(-0.5, 0).x > 0, 'still in the left margin half a mile past touchdown');
});

test('scope: glidepath and degree marks stay straight', () => {
  const o = elevation(0, 0);
  const end = towards(o, elevation(MAX_NM, GP_FT_PER_NM * MAX_NM));
  for (const nm of [0.3, 1, 3, 7]) near(towards(o, elevation(nm, GP_FT_PER_NM * nm)), end, 1e-6, `GP at ${nm} nm`);

  const a = azimuth(0, 0);
  const t5 = Math.tan((5 * Math.PI) / 180);
  const mark = towards(a, azimuth(MAX_NM, t5 * MAX_NM));
  for (const nm of [0.3, 1, 3, 7]) near(towards(a, azimuth(nm, t5 * nm)), mark, 1e-6, `5 deg at ${nm} nm`);
});

/* ---------- which way the symbols point ---------- */

test('scope: seen from above, the nose points where it does in the air', () => {
  // touchdown is at the left edge, right of the centreline is up
  near(deg(S.planAngle(azimuth, 5, 0, 0)), -90, 0.01, 'inbound points left');
  near(Math.abs(deg(S.planAngle(azimuth, 5, 0, 180))), 90, 0.01, 'outbound is horizontal');
  assert.ok(S.planAngle(azimuth, 5, 0, 180) > 0, 'outbound points right');
  near(deg(S.planAngle(azimuth, 5, 0, 90)), 0, 0.01, 'crossing to the right points up');
  near(Math.abs(deg(S.planAngle(azimuth, 5, 0, -90))), 180, 0.01, 'crossing to the left points down');

  // aimed at touchdown in the air = aimed at touchdown on the scope
  for (const [along, cross] of [[8, 1], [3, 0.4], [1, -0.1]]) {
    const nose = -deg(Math.atan2(cross, along));
    near(deg(S.planAngle(azimuth, along, cross, nose)), towards(azimuth(along, cross), azimuth(0, 0)), 0.3, 'aimed at touchdown');
  }
});

test('scope: seen from the side, the symbol follows the climb or descent', () => {
  const at = (nm, agl, motion) => deg(S.profileAngle(elevation, nm, agl, motion));
  const onGp = { speedKt: 140, vsFpm: (-GP_FT_PER_NM * 140) / 60, noseDeg: 3 };
  for (const nm of [8, 3, 1]) {
    const p = elevation(nm, GP_FT_PER_NM * nm);
    near(at(nm, GP_FT_PER_NM * nm, onGp), towards(p, elevation(0, 0)), 0.1, `riding the glidepath at ${nm} nm`);
  }

  assert.ok(at(5, 1500, { speedKt: 200, vsFpm: 1500, noseDeg: 178 }) > 0, 'a departure points away from touchdown');
  // base leg: hardly any range is made good, but it must not look like a dive
  const base = at(7, 2500, { speedKt: 180, vsFpm: -600, noseDeg: -88 });
  assert.ok(Math.abs(base + 90) < 15, `base leg: ${base}`);
  // no speed yet, or standing still: level, facing the way the nose does
  near(at(5, 1500, { speedKt: null, vsFpm: null, noseDeg: 0 }), -90, 1e-9, 'no speed yet');
  near(at(0.5, 0, { speedKt: 0, vsFpm: 0, noseDeg: 170 }), 90, 1e-9, 'standing still');
});

/* ---------- the nose angle the server hands to the scope ---------- */

test('TrackStore: nose relative to the landing course, in the frame of the runway', () => {
  const store = new TrackStore({ gca: {} });
  const rwy = (threshold, headingDeg) => ({ threshold: { altFt: 0, ...threshold }, headingDeg, glidepathDeg: 3 });
  const nose = (t, r) => store.computeApproach({ u: -9000, v: 0, lat: 41, lon: 40.9, altM: 500, ...t }, r).noseDeg;
  const native = { x: 0, z: 0, lat: 41, lon: 41 };
  const geographic = { lat: 41, lon: 41 };

  assert.strictEqual(nose({ hdg: 88, yaw: 93.2 }, rwy(native, 88)), 0);
  assert.strictEqual(nose({ hdg: 92.4, yaw: 97.6 }, rwy(native, 88)), 4.4);
  // across north, both ways
  assert.strictEqual(nose({ hdg: 5 }, rwy(native, 355)), 10);
  assert.strictEqual(nose({ hdg: 355 }, rwy(native, 5)), -10);
  assert.strictEqual(nose({ hdg: 268 }, rwy(native, 88)), 180);

  // a hand-written lat/lon runway is measured against true north
  assert.strictEqual(nose({ hdg: 88, yaw: 93.2 }, rwy(geographic, 93.2)), 0);
  // no heading in the stream: ground course, then nothing
  assert.strictEqual(nose({ trkDeg: 90 }, rwy(native, 88)), 2);
  assert.strictEqual(nose({}, rwy(native, 88)), null);
});
