/* Adapter for the native shell. The artwork and countdown renderer also work offline in a browser. */
const bridge = window.desktopPet;
(async () => {
if (bridge) {
  document.documentElement.classList.add('native');
  const initial = await bridge.read();
  let nativeConfig = initial.config;
  const message = document.querySelector('#native-message');
  function report(error) { message.textContent = error.message || '设置未能保存，请重试。'; }
  function syncSettings(config, updateTimer = true, persist = false) {
    nativeConfig = config;
    setSize(config.size);
    for (const [id, key] of [['always-on-top','alwaysOnTop'], ['all-workspaces','allWorkspaces'], ['click-through','clickThrough'], ['launch-at-login','launchAtLogin']]) {
      document.getElementById(id).checked = config[key];
    }
    if (updateTimer) {
      const before = countdown.snapshot();
      countdown.configureDurations({work: config.workMinutes, rest: config.restMinutes});
      const s = countdown.snapshot();
      document.querySelector('#timer-minutes').value = s.durations[s.phase];
      if (persist && (before.durations.work !== s.durations.work || before.durations.rest !== s.durations.rest)) persistTimer();
      timerUI();
    }
  }
  if (initial.timer) window.__petApplyExternalTimer?.(initial.timer);
  syncSettings(nativeConfig, !initial.timer, false);
  bridge.onConfig(config => syncSettings(config, true, false));
  bridge.onTimerSync(external => window.__petApplyExternalTimer?.(external));
  let noticeTimer;
  bridge.onEnergy?.(notice => {
    const bubble = document.getElementById('energy-bubble');
    clearTimeout(noticeTimer);
    const previous = mode;
    const close = () => {
      clearTimeout(noticeTimer);
      bubble.hidden = true;
      if (mode === notice.action && states[previous]) play(previous);
    };
    if (Object.hasOwn(states,notice.action)) play(notice.action);
    bubble.hidden = false;
    bubble.replaceChildren(document.createTextNode(notice.text));
    const add = (text, action) => {
      const button = document.createElement('button');
      button.textContent = text;
      button.onclick = () => { close(); action?.(); };
      bubble.appendChild(button);
    };
    if (notice.kind === 'work') {
      for (const [label,value] of [['顺手','great'],['正常','normal'],['吃力','tired']]) {
        add(label, () => bridge.energyFeedback(value).catch(report));
      }
    } else if (notice.kind === 'peak' || notice.kind === 'rest') {
      add('开始专注', () => {
        document.querySelector('button[data-phase="work"]').click();
        document.querySelector('#timer-start').click();
      });
    } else if (notice.kind === 'close') add('打开 LifeOS', () => bridge.openProject());
    add('稍后');
    noticeTimer = setTimeout(close, notice.kind === 'work' ? 4000 : 14000);
  });
  bridge.onReward(info => window.__petCelebrate?.(info));
  document.querySelector('#ai-translate')?.addEventListener('click', () => bridge.openAI('translate').catch(report));
  document.querySelector('#ai-open').onclick = () => bridge.openAI('chat').catch(report);
  document.querySelector('#settings-open').onclick = () => bridge.openSettings().catch(report);
  for (const [id, key] of [['always-on-top','alwaysOnTop'], ['all-workspaces','allWorkspaces'], ['click-through','clickThrough'], ['launch-at-login','launchAtLogin']]) {
    document.getElementById(id).onchange = async event => {
      try { await bridge.configure({ [key]: event.target.checked }); message.textContent = '设置已保存'; }
      catch (error) { event.target.checked = nativeConfig[key]; report(error); }
    };
  }
  document.querySelector('#widget-size').oninput = async event => {
    try { await bridge.configure({ size: Number(event.target.value) }); } catch (error) { report(error); }
  };
  document.querySelector('#reset-position').onclick = () => bridge.resetPosition().catch(report);
  document.querySelector('#open-project').onclick = () => bridge.openProject().catch(report);
  let aiBorrowedTyping = false;
  bridge.onCommand(name => {
    if (name === 'settings') bridge.openSettings().catch(report);
    if (name === 'reset-timer') document.querySelector('#timer-reset').click();
    if (name === 'toggle-animation') document.querySelector('#pause').click();
    if (name === 'ai-thinking') {
      if (window.companionPreview?.state === 'idle') {
        aiBorrowedTyping = true;
        play('typing');
      }
      return;
    }
    if (name === 'ai-done' || name === 'ai-idle') {
      if (aiBorrowedTyping && window.companionPreview?.state === 'typing') {
        aiBorrowedTyping = false;
        play('idle');
      }
      return;
    }
    if (Object.hasOwn(states, name)) {
      aiBorrowedTyping = false;
      play(name);
    }
    if (name === 'work' || name === 'rest') document.querySelector(`button[data-phase="${name}"]`).click();
    if (name === 'toggle-timer') document.querySelector('#timer-start').click();
    if (name === 'resume') timerUI();
  });
  document.addEventListener('contextmenu', event => { event.preventDefault(); bridge.menu(); });
  // Forward cursor events through empty pixels, then restore hit testing on artwork and controls.
  let lastIgnore = false;
  function setIgnore(value) { if (lastIgnore !== value) { lastIgnore = value; bridge.ignoreMouse(value); } }
  // getImageData forces a GPU readback; sample at most once per animation frame.
  let pendingMove = null, moveScheduled = false;
  document.addEventListener('mousemove', event => {
    if (drag || document.querySelector('dialog[open]')) { setIgnore(false); pendingMove = null; return; }
    if (event.target.closest('button, #clock, #clock-announcement, #energy-bubble')) { setIgnore(false); pendingMove = null; return; }
    if (!nativeConfig.clickThrough) { setIgnore(false); return; }
    pendingMove = event;
    if (moveScheduled) return;
    moveScheduled = true;
    requestAnimationFrame(() => {
      moveScheduled = false;
      const e = pendingMove;
      pendingMove = null;
      if (!e) return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor((e.clientX - rect.left) / rect.width * canvas.width);
      const y = Math.floor((e.clientY - rect.top) / rect.height * canvas.height);
      const opaque = x >= 0 && y >= 0 && x < canvas.width && y < canvas.height && ctx.getImageData(x,y,1,1).data[3] > 16;
      setIgnore(!opaque);
    });
  });
  document.addEventListener('mouseleave', () => { if (!drag && !document.querySelector('dialog[open]')) setIgnore(nativeConfig.clickThrough); });
  window.addEventListener('blur', () => { bridge.drag('end'); drag = null; liftTarget = 0; dragVX = 0; });
  // Timers still complete while the pet is hidden or its animations are paused.
  setInterval(timerUI, 250);
}

})();
