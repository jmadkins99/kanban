/* The Play deck module: decides what a drag in the Play deck means. It never
 * touches the page or reads the clock. Needs no other module. The rules and
 * numbers are ported from gym-tracker's swipe rail, with one deliberate
 * difference: gym-tracker takes a sideways flick by its speed alone, while
 * here a flick must also move the same way as the drag (see commits()).
 *
 *   drag = { axis, dx, dy, vx, vy, width, index, count }
 *     axis     'x' or 'y': the axis the caller locked once the drag moved over
 *              10px; null (or absent) when it never did
 *     dx, dy   the drag's sideways and vertical movement in px (right and down are positive)
 *     vx, vy   its speed in px/ms (same signs)
 *     width    the stage's width in px
 *     index    the current Card's position from 0, count how many Cards there are
 *     stepOpen whether the current Card's Step card is open (absent: no)
 *
 * PlayDeck.gesture(drag)  'next' (a left drag), 'prev' (a right drag),
 *   'steplist' (a right drag on the first Card with its Step card open: the
 *   Step list opens), 'done' (an up drag), 'exit' (a down drag) or null for nothing. The page
 *   decides what 'done' and 'exit' do: reveal DONE or EXIT on a Card without a
 *   Checklist, a Step action (Checklist.swipe) on one with. Only the locked axis counts, whatever the other one did
 *   since; no axis is null. Sideways (axis 'x') commits past 18% of the
 *   width, or on a flick (over 0.45 px/ms and over 22px). Vertically (axis
 *   'y') it commits past 58px, or on a flick. A flick has to move the same
 *   way as the drag on its axis; the opposite way is no flick. 'next' on the
 *   last Card is null; 'prev' on the first is null, except that with stepOpen
 *   it is 'steplist'.
 *
 * PlayDeck.landing(index, remaining)  where the deck shows once the Card at
 *   index has been finished and left, with remaining Cards left in WIP: the
 *   same position (now the Card that was after it), the last one if the
 *   finished Card was the last, or 'closed' when none are left.
 */
(function () {
  var SIDE_FRACTION = 0.18, VERTICAL_PX = 58, FLICK_SPEED = 0.45, FLICK_MIN = 22;

  function commits(distance, speed, needed) {
    var d = Math.abs(distance);
    var flick = distance * speed > 0 && Math.abs(speed) > FLICK_SPEED && d > FLICK_MIN;
    return d > needed || flick;
  }

  function gesture(drag) {
    if (drag.axis === 'x') {
      if (! commits(drag.dx, drag.vx, drag.width * SIDE_FRACTION)) return null;
      if (drag.dx < 0) return drag.index < drag.count - 1 ? 'next' : null;
      if (drag.index > 0) return 'prev';
      return drag.stepOpen ? 'steplist' : null;
    }
    if (drag.axis === 'y') {
      if (! commits(drag.dy, drag.vy, VERTICAL_PX)) return null;
      return drag.dy < 0 ? 'done' : 'exit';
    }
    return null;
  }

  function landing(index, remaining) {
    if (remaining <= 0) return 'closed';
    return index < remaining ? index : remaining - 1;
  }

  window.PlayDeck = { gesture: gesture, landing: landing };
})();
