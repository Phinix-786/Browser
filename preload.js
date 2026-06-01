const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // --- Tab Management ---
  newTab: (url) => ipcRenderer.send('new-tab', url),
  switchTab: (index) => ipcRenderer.send('switch-tab', index),
  closeTab: (index) => ipcRenderer.send('close-tab', index),

  // --- Navigation ---
  navigateToUrl: (url) => ipcRenderer.send('navigate-to-url', url),
  goBack: () => ipcRenderer.send('go-back'),
  goForward: () => ipcRenderer.send('go-forward'),

  // --- Downloads ---
  toggleDownloads: () => ipcRenderer.send('toggle-downloads'),

  // --- Extensions ---
  loadExtension: () => ipcRenderer.send('load-extension'),

  // --- Bookmarks ---
  addBookmark: (bookmark) => ipcRenderer.send('add-bookmark', bookmark),
  removeBookmark: (url) => ipcRenderer.send('remove-bookmark', url),
  getBookmarks: () => ipcRenderer.send('get-bookmarks'),

  // --- Event Listeners ---
  onUpdateUrl: (callback) => ipcRenderer.on('update-url', callback),
  onUpdateTabTitle: (callback) => ipcRenderer.on('update-tab-title', callback),
  onBookmarksUpdated: (callback) => ipcRenderer.on('bookmarks-updated', callback),
  onExtensionLoaded: (callback) => ipcRenderer.on('extension-loaded', callback),
  onExtensionError: (callback) => ipcRenderer.on('extension-error', callback),
  onDownloadStarted: (callback) => ipcRenderer.on('download-started', callback),
  onDownloadUpdated: (callback) => ipcRenderer.on('download-updated', callback),
  onDownloadCompleted: (callback) => ipcRenderer.on('download-completed', callback),
  onTabsUpdated: (callback) => ipcRenderer.on('tabs-updated', callback),
  onSetActiveTabIndex: (callback) => ipcRenderer.on('set-active-tab-index', callback),
  onLoadingProgress: (callback) => ipcRenderer.on('loading-progress', callback),
  onDidStartLoading: (callback) => ipcRenderer.on('did-start-loading', callback),
  onDidStopLoading: (callback) => ipcRenderer.on('did-stop-loading', callback),

  // --- Generic Safe Channel Listener (optional utility) ---
  on: (channel, callback) => {
    const validChannels = [
      'add-tab-button',
      'reload-page',
      'update-extensions',
      'loading-progress'
    ];
    if (validChannels.includes(channel)) {
      ipcRenderer.on(channel, callback);
    }
  }
});
