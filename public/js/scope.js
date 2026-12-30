'use strict';

/* Geometry of the approach scopes (GCA azimuth / elevation, LSO).
 *
 * An approach scope is not a map: touchdown sits at the left edge, the final
 * runs off to the right, and the vertical axis is stretched. So neither a
 * position nor a direction can be put on it with a compass bearing; both go
 * through the functions below. Pure maths without a canvas, so the unit tests
 * can load this file too.
 *
 * `along` is miles to touchdown, + on final. `offset` is whatever the vertical
 * axis shows: miles right of the centreline, or feet above the threshold.
 */
const ScopeGeometry = (() => {
  /* The range sweep is logarithmic, as on the AN/MPN-13/14 PAR indicator: the
   * last miles get most of the scope. The antenna of a real PAR stands beside
   * the runway, so its sweep does not start at touchdown but this far beyond
   * it, and that setback is what keeps the logarithm finite at touchdown. */
  const SETBACK_NM = 0.5;

  /** range -> 0 at touchdown .. 1 at maxNm */
  function logRange(along, maxNm) {
    // over the runway there is no guidance left to magnify: carry on linearly
    // so the aircraft stays in the margin for a moment instead of jumping away
    if (along < 0) return along / maxNm;
    return Math.log1p(along / SETBACK_NM) / Math.log1p(maxNm / SETBACK_NM);
  }

  /** how much an offset is magnified at this range, 1 at maxNm */
  function offsetGain(along, maxNm) {
    if (along < 1e-6) return maxNm / (SETBACK_NM * Math.log1p(maxNm / SETBACK_NM));
    return (maxNm * logRange(along, maxNm)) / along;
  }

  /**
   * PAR projection. The sweep fans out from touchdown, so range compression
   * applies to the offset as well as to the range. That is what keeps lines of
   * constant angle straight: glidepath, course line and the degree marks.
   *
   * @param {object} o left / baseY: pixel position of touchdown at offset 0;
   *   width: pixels from touchdown to maxNm; pxPerUnit: pixels per unit of
   *   offset at maxNm
   */
  function parProjection({ left, width, maxNm, baseY, pxPerUnit }) {
    return (along, offset) => ({
      x: left + logRange(along, maxNm) * width,
      y: baseY - offset * offsetGain(along, maxNm) * pxPerUnit,
    });
  }

  /**
   * Canvas rotation (radians, clockwise from screen-up) of something at
   * (along, offset) heading for (along + dAlong, offset + dOffset). Going
   * through the projection is what makes a symbol point where its blip is
   * going, whatever the axes do to the angle. Null when it goes nowhere.
   */
  function screenAngle(project, along, offset, dAlong, dOffset) {
    const a = project(along, offset);
    const b = project(along + dAlong, offset + dOffset);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return Math.hypot(dx, dy) < 1e-6 ? null : Math.atan2(dx, -dy);
  }

  const STEP_NM = 0.01;

  /** symbol rotation seen from above: along the nose */
  function planAngle(project, along, crossNm, noseDeg) {
    const nose = ((noseDeg || 0) * Math.PI) / 180;
    return screenAngle(project, along, crossNm, -Math.cos(nose) * STEP_NM, Math.sin(nose) * STEP_NM);
  }

  const isInbound = (noseDeg) => Math.abs(noseDeg || 0) <= 90;

  /**
   * Symbol rotation seen from the side: towards or away from touchdown, tilted
   * by the climb or descent. Two things it deliberately is not:
   *  - the pitch: an aircraft on approach flies nose-up while it descends, and
   *    on an axis stretched this much it would seem to climb away;
   *  - the bare motion of the blip: that of an aircraft crossing on base leg is
   *    all descent and no range, so it would seem to dive. Hence speedKt is the
   *    whole ground speed, not just the part along the course.
   */
  function profileAngle(project, along, altFt, { speedKt, vsFpm, noseDeg }) {
    const dir = isInbound(noseDeg) ? -1 : 1;
    // one second of flight; without a speed yet there is no slope to show
    const angle = speedKt > 0
      ? screenAngle(project, along, altFt, (dir * speedKt) / 3600, (vsFpm || 0) / 60)
      : null;
    return angle ?? (dir * Math.PI) / 2;
  }

  return { SETBACK_NM, logRange, offsetGain, parProjection, screenAngle, isInbound, planAngle, profileAngle };
})();

if (typeof module !== 'undefined') module.exports = ScopeGeometry;
