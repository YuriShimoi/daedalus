/** Draws a field in a recipe view's colors (adds DAE.Dom.fieldCanvas to the shared helpers). */
(DAE => {
  /** A canvas of the field's size with the field drawn in the view's colors. */
  DAE.Dom.fieldCanvas = (field, view, $canvas = null) => {
    const $c = $canvas ?? document.createElement('canvas');
    $c.width = field.w;
    $c.height = field.h;
    const ctx = $c.getContext('2d');
    const pixels = DAE.Recipe.pixels(field, view);
    ctx.putImageData(new ImageData(pixels, field.w, field.h), 0, 0);
    return $c;
  };
})(globalThis.DAE ??= {});
