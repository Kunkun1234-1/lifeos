// The quick Q&A window has no account credentials. Only a mounted LifeOS chat
// may receive a draft. While login or startup is pending remember just "open".
function createAssistantBridge({ ipcMain, trustedMain, openMainWindow }) {
  let receiver;
  let openUntil = 0;
  const valid = target => target && !target.sender.isDestroyed() &&
    target.senderFrame === target.sender.mainFrame && trustedMain(target);

  ipcMain.on('app:assistant-listen', (event, listening) => {
    const target = { sender: event.sender, senderFrame: event.senderFrame };
    if (!valid(target)) return;
    receiver = listening === true ? target : undefined;
    if (receiver && openUntil > Date.now()) {
      openUntil = 0;
      receiver.senderFrame.send('app:assistant-open', '');
    }
  });

  return (draft = '') => {
    if (typeof draft !== 'string' || draft.length > 2000) {
      throw new Error('请把问题缩短到 2000 字以内。');
    }
    if (!valid(receiver)) {
      receiver = undefined;
      openUntil = Date.now() + 120000;
      openMainWindow('/notes');
      if (draft) throw new Error('请先在 LifeOS 主窗口登录或等待加载，再点一次带入草稿。');
      return;
    }
    openMainWindow();
    receiver.senderFrame.send('app:assistant-open', draft.trim());
  };
}

module.exports = { createAssistantBridge };
