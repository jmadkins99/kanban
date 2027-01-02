/* The terminal look of the Card editor's two text fields (the Card's name and
 * the Checklist box) and of the Play deck's Step list box: every
 * textarea.term-field. Its styles are in css/kanban.css, @section Terminal text fields.
 *
 * The textarea stays the real field: typing, selection, undo and keys are the
 * browser's own. Its text and caret are transparent, and a layer right after
 * it (.term-layer, aria-hidden, no pointer events) lays the same text out again
 * and draws it, with a chevron per line, the cursor, TEMP in pink where a line
 * is a Temp Step, and a bar on top. The textarea and the layer must keep the
 * same font, padding and wrapping, or the cursor drifts off the text. The bar
 * covers the textarea's transparent top border, so text never scrolls under it.
 *
 * The bar shows the textarea's data-list (the List the Card is in, set by the
 * page as it opens the field), "Card name" or "Checklist" (every term-field
 * that isn't a Card's .edit), and a Checklist's number of Steps.
 *
 * A layer appears at the field's first input or focus and goes once the field is
 * hidden or removed, before the next paint. It is drawn again on input,
 * a selection change, focus and a change of the field's size, and moved on scroll. Code that
 * sets a field's value while it is showing must trigger 'input' on it, or focus it
 * if it isn't focused yet. This file triggers 'input' on every drawn field when the
 * window's size changes and when the font loads, so the page can size
 * the Card editor's fields to their text again.
 */
(function () {
  var layers = new Map();  // textarea → { layer, view, text, where, count, drawn }
  var waiting = new Set(); // the fields to draw in the next frame
  var graphemes = new Intl.Segmenter();

  // Runs before the paint that follows a size change, so a field that was just
  // hidden never leaves its layer behind for a frame.
  var sizes = new ResizeObserver(function (entries) {
    entries.forEach(function (e) { draw(e.target); });
  });

  function el(cls, text)
  {
    var e = document.createElement('span');
    e.className = cls;
    e.textContent = text || '';
    return e;
  }

  function add(box)
  {
    var layer = document.createElement('div');
    layer.className = 'term-layer';
    layer.setAttribute('aria-hidden', 'true');
    var f = { layer: layer, view: el('term-view'), text: el('term-text'), where: el('term-where'), count: el('term-count'), drawn: null };
    var bar = el('term-bar');
    bar.append(f.where, el('term-what', isName(box) ? 'Card name' : 'Checklist'), f.count);
    f.view.append(f.text);
    layer.append(f.view, bar);
    box.after(layer);
    layers.set(box, f);
    sizes.observe(box);
    return f;
  }

  function drop(box)
  {
    var f = layers.get(box);
    if (! f)
      return;
    f.layer.remove();
    layers.delete(box);
    sizes.unobserve(box);
  }

  function isName(box)
  {
    return box.classList.contains('edit');
  }

  // One line of the field, with the cursor before its character `at` (-1: not
  // on this line). The cursor's span holds the whole character after it, so it
  // wraps to the next row with it; an empty one holds a zero-width space.
  function line(text, at, temp)
  {
    var row = el('term-line'), from = 0;
    function put(to, cls)
    {
      if (to > from)
        row.append(el(cls + (from < temp ? ' term-temp' : ''), text.slice(from, to)));
      from = Math.max(from, to);
    }
    if (at >= 0)
    {
      if (at > temp)
        put(temp, 'term-part');
      put(at, 'term-part');
      if (at < text.length)
        put(at + graphemes.segment(text.slice(at))[Symbol.iterator]().next().value.segment.length, 'term-cursor');
      else
        row.append(el('term-cursor', '\u200b'));
    }
    put(temp, 'term-part');
    put(text.length, 'term-part');
    if (! text && at < 0)
      row.append('\u200b'); // keeps an empty line's height
    return row;
  }

  function draw(box)
  {
    if (! box.offsetParent) // hidden, or gone from the page
      return drop(box);

    var f = layers.get(box) || add(box);
    var cs = getComputedStyle(box);
    Object.assign(f.layer.style, { left: box.offsetLeft + 'px', top: box.offsetTop + 'px', width: cs.width, height: cs.height });

    f.where.textContent = box.dataset.list || '';
    if (! isName(box))
    {
      var steps = Checklist.parse(box.value).length;
      f.count.textContent = steps + (steps == 1 ? ' step' : ' steps');
    }

    var start = box.selectionStart, one = start == box.selectionEnd, at = 0;
    f.text.replaceChildren.apply(f.text, box.value.split('\n').map(function (text) {
      var here = start >= at && start <= at + text.length;
      var indent = text.length - text.trimStart().length;
      var row = line(text, here && one ? start - at : -1, ! isName(box) && Checklist.isTemp(text.trim()) ? indent + 4 : 0);
      row.classList.toggle('term-now', here);
      at += text.length + 1;
      return row;
    }));

    // The browser scrolls the caret's letter into view, not all of the
    // cursor: scroll the rest, but only when the caret or text has changed, so a
    // reader can scroll away from it.
    var now = start + '|' + box.value, cursor = f.text.querySelector('.term-cursor');
    move(box, f);
    if (now != f.drawn && cursor && document.activeElement == box)
    {
      var c = cursor.getBoundingClientRect(), v = f.view.getBoundingClientRect();
      if (c.bottom + 4 > v.bottom)
        box.scrollTop += Math.ceil(c.bottom + 4 - v.bottom);
      else if (c.top - 4 < v.top)
        box.scrollTop -= Math.ceil(v.top - c.top + 4);
      move(box, f);
    }
    f.drawn = now;
  }

  function move(box, f)
  {
    f.text.style.transform = 'translateY(' + -box.scrollTop + 'px)';
  }

  // In the next frame, so a burst of events draws once, after the page's own
  // handlers have sized the field.
  function drawSoon(box)
  {
    if (! waiting.size)
      requestAnimationFrame(function () {
        var boxes = Array.from(waiting);
        waiting.clear();
        boxes.forEach(draw);
      });
    waiting.add(box);
  }

  // jQuery's, as the page triggers 'input' through it, which native listeners miss.
  $(document).on('input focusin', '.term-field', function () { drawSoon(this); });

  document.addEventListener('selectionchange', function () {
    var box = document.activeElement;
    if (box && box.matches('.term-field'))
      drawSoon(box);
  });

  document.addEventListener('scroll', function (ev) {
    if (layers.has(ev.target))
      move(ev.target, layers.get(ev.target));
  }, true);

  // iOS pads a textarea's text by 3px on each side, on top of its own padding,
  // and no property says so. So measure it: ten letters in a box 3px wider than
  // they are wrap only if there is such padding.
  function textareaInset()
  {
    var probe = document.createElement('textarea');
    probe.className = 'term-probe';
    probe.rows = 1;
    probe.value = '0000000000';
    document.body.append(probe);
    var wraps = probe.scrollHeight > probe.clientHeight * 1.5;
    probe.remove();
    return wraps ? 3 : 0;
  }

  document.documentElement.style.setProperty('--term-inset', textareaInset() + 'px');

  // The text may wrap differently at another width or in another font.
  function sizeAgain()
  {
    layers.forEach(function (f, box) { $(box).trigger('input'); });
  }

  window.addEventListener('resize', sizeAgain);

  // Loaded ahead of the first edit.
  document.fonts.load('500 18px "Fira Code"').then(sizeAgain);
}());
