/* Rasterize the complete deforming sprite in one GPU pass. Canvas clip paths
 * antialias every triangle separately, leaving a translucent triangular grid. */
(() => {
  const cache = new WeakMap();
  const cols = 12, rows = 12;
  function create(image) {
    const surface = document.createElement('canvas');
    surface.width = image.width; surface.height = image.height;
    const gl = surface.getContext('webgl', {
      alpha: true, premultipliedAlpha: true, antialias: false,
      depth: false, stencil: false, preserveDrawingBuffer: false,
    });
    if (!gl) return null;
    const shader = (type, source) => {
      const result = gl.createShader(type);
      gl.shaderSource(result, source); gl.compileShader(result);
      if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(result));
      return result;
    };
    const vertex = shader(gl.VERTEX_SHADER, `
      attribute vec2 a_position;
      attribute vec2 a_uv;
      uniform vec2 u_size;
      varying vec2 v_uv;
      void main() {
        vec2 p = a_position / u_size;
        gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
        v_uv = a_uv;
      }
    `);
    const fragment = shader(gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform sampler2D u_image;
      varying vec2 v_uv;
      void main() { gl_FragColor = texture2D(u_image, v_uv); }
    `);
    const program = gl.createProgram();
    gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.deleteShader(vertex); gl.deleteShader(fragment); gl.useProgram(program);
    const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const data = new Float32Array((cols + 1) * (rows + 1) * 4);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (const [name, offset] of [['a_position', 0], ['a_uv', 8]]) {
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location); gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 16, offset);
    }
    // Shared indexed vertices give adjacent triangles exactly the same edge.
    const indices = new Uint16Array(cols * rows * 6);
    let index = 0;
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const a = row * (cols + 1) + col, b = a + 1, c = a + cols + 2, d = a + cols + 1;
      indices.set([a, b, c, a, c, d], index); index += 6;
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, 'u_image'), 0);
    gl.uniform2f(gl.getUniformLocation(program, 'u_size'), image.width, image.height);
    gl.disable(gl.BLEND); gl.disable(gl.DITHER);
    gl.viewport(0, 0, surface.width, surface.height);
    return { surface, gl, data, buffer, count: indices.length };
  }
  window.warpSprite = (image, deform, basis, ratio, k = 1) => {
    if (!cache.has(image)) {
      try { cache.set(image, create(image)); }
      catch (error) { console.warn('Sprite deformation unavailable; keeping the clean original sprite.', error); cache.set(image, null); }
    }
    const renderer = cache.get(image);
    // GPU failure must never reintroduce the clipped-triangle renderer.
    if (!renderer || renderer.gl.isContextLost()) return image;
    const { surface, gl, data, buffer, count } = renderer;
    let index = 0;
    for (let row = 0; row <= rows; row++) for (let col = 0; col <= cols; col++) {
      const sx = image.width * col / cols, sy = image.height * row / rows;
      const delta = deform((sx * k - basis.x) / basis.w, (sy * k - basis.y) / basis.h);
      data[index++] = sx + delta.x / (k * ratio);
      data[index++] = sy + delta.y / (k * ratio);
      data[index++] = col / cols; data[index++] = row / rows;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    return surface;
  };
})();
