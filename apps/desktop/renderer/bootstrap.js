(async () => {
  try {
    if (window.desktopPet) {
      window.desktopInitial = await window.desktopPet.read();
      const { config, timer } = window.desktopInitial;
      if (timer) localStorage.setItem('lifeos.desktop-companion.timer.v1', JSON.stringify(timer));
      localStorage.setItem('lifeos.desktop-companion.size.v1', String(config.size));
    }
    for (const src of ['assets.js', 'countdown.js', 'sprite-warp.js', 'motion.js', 'assets/rig/rig-data.js', 'rig.js', 'companion.js', 'native.js']) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script'); script.src = src;
        script.onload = resolve; script.onerror = reject; document.body.append(script);
      });
    }
  } catch (error) {
    document.querySelector('#status').classList.remove('sr-only');
    document.querySelector('#status').textContent = '桌宠加载失败，请从菜单退出后重新打开。';
    console.error(error);
  }
})();
