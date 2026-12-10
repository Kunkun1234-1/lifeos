/* Open tests/sprite-warp.html through a local static server. These pixel checks
 * catch translucent seams that ordinary screenshots against white conceal. */
(async () => {
  try {
    const source = document.createElement('canvas'); source.width = 192; source.height = 192;
    const context = source.getContext('2d');
    const readback = document.createElement('canvas'); readback.width = 192; readback.height = 192;
    const target = readback.getContext('2d', { willReadFrequently: true });
    const basis = { x: 0, y: 0, w: 192, h: 192 };
    let checked = 0;
    for (const alpha of [1, .5]) {
      // Separate source objects also exercise texture cache initialization.
      context.clearRect(0,0,192,192); context.fillStyle = `rgba(200,120,50,${alpha})`; context.fillRect(0,0,192,192);
      const image = new Image(); image.src = source.toDataURL(); await image.decode();
      for (const deform of [() => ({x:0,y:0}), (u,v) => ({x:3*Math.sin(u*6)*Math.sin(v*3),y:4*Math.sin(v*5)})]) {
        const output = window.warpSprite(image, deform, basis, 1);
        if (output === image) throw new Error('WebGL fallback: cannot verify GPU path');
        target.clearRect(0,0,192,192); target.drawImage(output,0,0);
        const data = target.getImageData(16,16,160,160).data;
        for (let i=3;i<data.length;i+=4) {
          if (Math.abs(data[i]-Math.round(alpha*255))>1) throw new Error(`Mesh seam: alpha ${data[i]}`);
          checked++;
        }
      }
    }
    document.querySelector('#result').textContent = `PASS: ${checked} pixels; opaque / translucent, still / deformed. No internal alpha seams.`;
  } catch (error) { document.querySelector('#result').textContent = `FAIL: ${error.message}`; throw error; }
})();
