/* The Play deck module: decides what a drag in the Play deck means. It never
 * touches the page or reads the clock. The rules and numbers are ported from
 * gym-tracker's swipe rail.
 *
 *   drag = { dx, dy, vx, vy, width, index, count }
 *     dx, dy   the drag's sideways and vertical movement in px (right and down are positive)
 *     vx, vy   its speed in px/ms (same signs)
 *     width    the stage's width in px
 *     index    the current Card's position from 0, count how many Cards there are
 *
 * PlayDeck.gesture(drag)  'next' (a left drag), 'prev' (a right drag),
 *   'done' (an up drag: reveal DONE), 'exit' (a down drag: reveal EXIT) or
 *   null for nothing. Nothing until the drag has moved over 10px; then the
 *   larger of dx and dy locks the axis. Sideways commits past 18% of the
 *   width, or on a flick (over 0.45 px/ms and over 22px). Vertically it
 *   commits past 58px, or on a flick. 'next' on the last Card and 'prev' on
 *   the first are null.
 *
 * PlayDeck.landing(index, count)  where the deck shows once the Card at
 *   index (of count Cards, counted before it left) has been finished: the same
 *   position (now the Card that was after it), the previous one if the
 *   finished Card was the last, or 'closed' when it was the only one.
 */
(function () {
  var AXIS_LOCK = 10, SIDE_FRACTION = 0.18, VERTICAL_PX = 58, FLICK_SPEED = 0.45, FLICK_MIN = 22;

  function commits(distance, speed, needed) {
    var d = Math.abs(distance);
    return d > needed || (Math.abs(speed) > FLICK_SPEED && d > FLICK_MIN);
  }

  function gesture(drag) {
    if (Math.hypot(drag.dx, drag.dy) <= AXIS_LOCK) return null;
    if (Math.abs(drag.dx) > Math.abs(drag.dy)) {
      if (! commits(drag.dx, drag.vx, drag.width * SIDE_FRACTION)) return null;
      if (drag.dx < 0) return drag.index < drag.count - 1 ? 'next' : null;
      return drag.index > 0 ? 'prev' : null;
    }
    if (! commits(drag.dy, drag.vy, VERTICAL_PX)) return null;
    return drag.dy < 0 ? 'done' : 'exit';
  }

  function landing(index, count) {
    if (count <= 1) return 'closed';
    return index < count - 1 ? index : index - 1;
  }

  window.PlayDeck = { gesture: gesture, landing: landing };
})();
