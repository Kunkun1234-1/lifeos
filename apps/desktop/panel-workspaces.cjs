// Electron otherwise changes the whole macOS app into a UIElement, hiding
// LifeOS from the Dock and app switcher along with its floating panels.
function setPanelWorkspaces(panel, allWorkspaces) {
  panel.setVisibleOnAllWorkspaces(allWorkspaces, {
    visibleOnFullScreen: allWorkspaces,
    skipTransformProcessType: true,
  });
}

module.exports = { setPanelWorkspaces };
