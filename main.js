// Import necessary Electron modules
const { app, BrowserWindow, BrowserView, ipcMain, session, dialog, protocol } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https'); // Use https for downloading extensions
//  ... (Existing imports and variables) ...
const { globalShortcut } = require('electron'); // Ensure globalShortcut is imported

// ... inside createWindow function ...
function createWindow() {
  // ... (Existing window creation code) ...

  // Register global shortcut for tab switching (Ctrl+Z)
  globalShortcut.register('CommandOrControl+Z', () => { // Changed to  Ctrl + Z
    if (mainWindow && !mainWindow.isDestroyed()) {
      let newIndex = currentTabIndex - 1;
      if (newIndex < 0) {
        newIndex = tabs.length - 1;
      }
      mainWindow.webContents.send('switch-to-previous-tab', newIndex);
    }
  });

  // ... (Existing code) ...
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll(); // Unregister shortcuts to prevent issues
});


// ... (Existing functions) ...
app.disableHardwareAcceleration();

// --- Global Variables ---
let mainWindow; // Main browser window
let tabs = []; // Array to hold BrowserView instances (tabs)
let currentTabIndex = 0; // Index of the currently active tab
let bookmarks = []; // Array to store bookmarks
let downloadsPanel = null; // BrowserView for the downloads panel
let downloadsPanelVisible = false; // Track visibility state of downloads panel

// --- Constants ---
// Using a very recent Chrome version string. This might need updating periodically.
const CHROME_VERSION = '125.0.6422.60'; // Updated hypothetical version for mid-2025
const CHROME_USER_AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_VERSION} Safari/537.36`;
const BOOKMARKS_FILE = path.join(app.getPath('userData'), 'bookmarks.json');

// Define Sec-CH-UA headers based on the CHROME_VERSION
// Note: Brands and versions might need adjustment based on the actual Chrome version used.
const SEC_CH_UA = `"Chromium";v="${CHROME_VERSION.split('.')[0]}", "Google Chrome";v="${CHROME_VERSION.split('.')[0]}", ";Not A Brand";v="99"`;
const SEC_CH_UA_MOBILE = '?0'; // Assuming desktop browser
const SEC_CH_UA_PLATFORM = '"Windows"'; // Assuming Windows

// --- Bookmark Management ---

// Load bookmarks from a JSON file
function loadBookmarks() {
  try {
    if (fs.existsSync(BOOKMARKS_FILE)) {
      const data = fs.readFileSync(BOOKMARKS_FILE, 'utf8');
      bookmarks = JSON.parse(data);
    } else {
      bookmarks = []; // Initialize if file doesn't exist
    }
  } catch (error) {
    console.error('Failed to load bookmarks:', error);
    bookmarks = []; // Reset on error
  }
}

// Save bookmarks to a JSON file
function saveBookmarks() {
  try {
    fs.writeFileSync(BOOKMARKS_FILE, JSON.stringify(bookmarks, null, 2)); // Pretty print JSON
  } catch (error) {
    console.error('Failed to save bookmarks:', error);
  }
}

// --- Performance Enhancements ---
// These flags can sometimes help, but can also cause instability. Use with caution.
// app.disableHardwareAcceleration();
// app.commandLine.appendSwitch('enable-gpu-rasterization');
// app.commandLine.appendSwitch('enable-zero-copy');
// app.commandLine.appendSwitch('ignore-gpu-blacklist');

// --- Main Window Creation ---
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), // Securely expose APIs to renderer
      nodeIntegration: false, // Disable Node.js integration in renderer for security
      contextIsolation: true, // Isolate Electron APIs from renderer code
      plugins: true, // Enable plugin support
      sandbox: false, // Be aware of security implications if true interferes
      webSecurity: false // WARNING: Significant security risk. Needed for some CWS interactions/protocols.
    }
  });

  // Load the main HTML file for the browser UI
  mainWindow.loadFile('index.html');

  // Load existing bookmarks
  loadBookmarks();

  // Send bookmarks to the renderer process once the UI is ready
  mainWindow.webContents.on('did-finish-load', () => {
    mainWindow.webContents.send('bookmarks-updated', bookmarks);
  });

  // Create the initial tab
  createNewTab('https://google.com'); // Start page

  // Handle window resizing to adjust tab and panel layouts
  mainWindow.on('resize', () => {
    resizeActiveTab();
    if (downloadsPanel && downloadsPanelVisible) {
      resizeDownloadsPanel();
    }
  });

  // Set up the global download handler (including extensions)
  // This is now set up after session modifications in app.whenReady
  // setupDownloadHandler(); // Moved to app.whenReady
}

// --- Download Handling (Including Extensions) ---
function setupDownloadHandler() {
  session.defaultSession.on('will-download', (event, item, webContents) => {
    const downloadUrl = item.getURL();
    const filename = item.getFilename();
    // More robust check for extensions, including initiator URL if available
    const isExtension = filename.endsWith('.crx') ||
                       (downloadUrl.includes('google.com/webstore/download') ||
                        downloadUrl.includes('clients2.google.com/service/update2/crx'));

    // Log initiator URL if available (useful for debugging)
    // const initiator = item.getURLChain()[0]; // First URL in chain
    // console.log(`Download initiated from: ${initiator}, Filename: ${filename}, URL: ${downloadUrl}`);


    if (isExtension) {
      // --- Handle Chrome Extension Download ---
      console.log('Detected extension download:', filename, downloadUrl);
      event.preventDefault(); // Prevent Electron's default download behavior

      // Extract extension ID
      let extensionId = '';
      // Try extracting from common URL patterns first
      let match = downloadUrl.match(/extension\/([a-z]{32})/); // From detail page URL often in chain
      if (match) extensionId = match[1];

      if (!extensionId) {
        match = downloadUrl.match(/id=([a-z]{32})/); // From CRX download URL
        if (match) extensionId = match[1];
      }

      if (!extensionId) {
         // Fallback: try to get ID from filename
         match = filename.match(/^([a-z]{32})/);
         if (match) extensionId = match[0];
      }


      if (!extensionId) {
        console.error('Could not determine extension ID for download:', downloadUrl, filename);
        mainWindow.webContents.send('extension-error', { error: 'Could not determine extension ID.' });
        return;
      }

      console.log(`Attempting to install extension ID: ${extensionId}`);

      // Construct the download URL for the CRX file
      const crxDownloadUrl = `https://clients2.google.com/service/update2/crx?response=redirect&acceptformat=crx2,crx3&prodversion=${CHROME_VERSION}&x=id%3D${extensionId}%26installsource%3Dondemand%26uc`;
      const downloadPath = path.join(app.getPath('temp'), `${extensionId}.crx`);

      console.log(`Downloading CRX from: ${crxDownloadUrl}`);
      console.log(`Saving CRX to: ${downloadPath}`);

      // Download the CRX file using 'https' module
      const request = https.get(crxDownloadUrl, {
          headers: {
             'User-Agent': CHROME_USER_AGENT, // Crucial: Use Chrome User Agent for the download request itself
             'Accept': '*/*' // Mimic Chrome's accept header for downloads
          }
      },(response) => {
        // Handle potential redirects (3xx status codes)
        if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
            console.log(`Redirected to: ${response.headers.location}`);
            // Follow redirect (simplified example, might need more robust handling)
            const redirectRequest = https.get(response.headers.location, { headers: { 'User-Agent': CHROME_USER_AGENT } }, (redirectResponse) => {
                 handleCrxResponse(redirectResponse, downloadPath, extensionId); // Use a helper function
            });
            redirectRequest.on('error', (err) => handleCrxDownloadError(err, 'Redirect request error'));
            return; // Stop processing original response
        }

        // Handle direct response or response after redirect
        handleCrxResponse(response, downloadPath, extensionId);

      });

      request.on('error', (err) => handleCrxDownloadError(err, 'Initial download request error'));

    } else {
      // --- Handle Regular File Download ---
      console.log('Detected regular file download:', filename);
      const savePath = dialog.showSaveDialogSync(mainWindow, {
          defaultPath: path.join(app.getPath('downloads'), filename)
      });

      if (!savePath) {
          console.log('Download cancelled by user.');
          item.cancel();
          return;
      }

      item.setSavePath(savePath);

      const downloadInfo = {
        id: item.getStartTime() + Math.random(), // Add random number to increase uniqueness
        filename: item.getFilename(),
        url: item.getURL(),
        totalBytes: item.getTotalBytes(),
        receivedBytes: 0,
        state: 'progressing',
        path: savePath
      };

      mainWindow.webContents.send('download-started', downloadInfo);

      item.on('updated', (event, state) => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        mainWindow.webContents.send('download-updated', {
          id: downloadInfo.id,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
          state: state
        });
      });

      item.on('done', (event, state) => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        mainWindow.webContents.send('download-completed', {
          id: downloadInfo.id,
          state: state,
          path: savePath
        });
        console.log(`Download ${state}: ${savePath}`);
      });
    }
  });
}

// Helper function to handle CRX download response
function handleCrxResponse(response, downloadPath, extensionId) {
    if (response.statusCode === 200) {
        const file = fs.createWriteStream(downloadPath);
        response.pipe(file);

        file.on('finish', () => {
            file.close(async () => {
                console.log(`Extension CRX downloaded successfully to: ${downloadPath}`);
                try {
                    const extension = await session.defaultSession.loadExtension(downloadPath, { allowFileAccess: true });
                    console.log(`Extension "${extension.name}" (ID: ${extension.id}) loaded successfully.`);
                    if (!mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('extension-loaded', { name: extension.name, id: extension.id });
                    }
                    // Clean up the temporary CRX file
                    fs.unlink(downloadPath, (err) => {
                        if (err) console.error(`Failed to delete temp CRX file (${downloadPath}): ${err}`);
                        else console.log(`Deleted temp CRX file: ${downloadPath}`);
                    });
                } catch (err) {
                    console.error(`Failed to load extension from ${downloadPath}:`, err);
                    if (!mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('extension-error', { error: `Failed to load extension: ${err.message}` });
                    }
                    // Optionally keep the CRX file for debugging in case of load error
                }
            });
        });
        file.on('error', (err) => {
            console.error('Error writing CRX file:', err);
            if (!mainWindow.isDestroyed()) {
                 mainWindow.webContents.send('extension-error', { error: `Error saving extension file: ${err.message}` });
            }
        });
    } else {
        console.error(`Failed to download extension CRX. Status code: ${response.statusCode}`);
        if (!mainWindow.isDestroyed()) {
            mainWindow.webContents.send('extension-error', { error: `Download failed (Status: ${response.statusCode})` });
        }
        // Log response body for non-200 status if possible (might contain error details)
        let body = '';
        response.on('data', chunk => body += chunk);
        response.on('end', () => {
            console.error('CRX Download Response Body:', body.substring(0, 500)); // Log first 500 chars
        });
    }
}

// Helper function to handle CRX download errors
function handleCrxDownloadError(err, context) {
     console.error(`${context}:`, err);
     if (!mainWindow.isDestroyed()) {
        mainWindow.webContents.send('extension-error', { error: `${context}: ${err.message}` });
     }
}


// --- Tab Management ---

// Resize the active tab BrowserView
function resizeActiveTab() {
  if (!mainWindow || tabs.length === 0 || !tabs[currentTabIndex] || mainWindow.isDestroyed()) return;

  try {
      const [width, height] = mainWindow.getContentSize();
      const headerHeight = 90; // Adjust based on your UI
      const tabContentHeight = Math.max(1, height - headerHeight); // Ensure positive height
      const effectiveWidth = Math.max(1, width); // Ensure positive width

      if (tabs[currentTabIndex] && !tabs[currentTabIndex].webContents.isDestroyed()) {
          tabs[currentTabIndex].setBounds({
              x: 0,
              y: headerHeight,
              width: effectiveWidth,
              height: tabContentHeight
          });
      }
  } catch (error) {
      console.error("Error resizing active tab:", error);
      // Handle potential errors if window or view is destroyed unexpectedly
  }
}


// Create a new tab (BrowserView)
function createNewTab(url) {
  if (!mainWindow || mainWindow.isDestroyed()) {
      console.warn("Cannot create new tab, main window is destroyed.");
      return;
  }

  const view = new BrowserView({
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      plugins: true,
      preload: path.join(__dirname, 'preload.js'),
      sandbox: false, // Inherit or set specifically
      webSecurity: false, // Inherit - Be careful!
      // Enable context menu (might be needed by some extensions/pages)
      nativeWindowOpen: false // Handle window.open via setWindowOpenHandler
    }
  });

  // Set the Chrome User Agent for compatibility
  view.webContents.setUserAgent(CHROME_USER_AGENT);

  // Initial bounds setup - will be adjusted by setActiveTab
  try {
      const [initialWidth, initialHeight] = mainWindow.getContentSize();
      view.setBounds({ x: 0, y: 90, width: Math.max(1, initialWidth), height: Math.max(1, initialHeight - 90) });
      view.setAutoResize({ width: true, height: true });
  } catch (error) {
      console.error("Error setting initial bounds for new tab:", error);
      // Fallback bounds
      view.setBounds({ x: 0, y: 90, width: 800, height: 600 });
  }


  // Load the requested URL or default
  view.webContents.loadURL(url || 'https://google.com');

  // --- Event Listeners for the new tab ---
  view.webContents.on('page-title-updated', (e, title) => {
    const tabIndex = tabs.findIndex(t => t === view);
    if (tabIndex !== -1 && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update-tab-title', { index: tabIndex, title });
    }
  });

  view.webContents.on('did-navigate', (e, navigatedUrl) => {
     const tabIndex = tabs.findIndex(t => t === view);
     if (tabIndex === currentTabIndex && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('update-url', navigatedUrl);
     }
  });

  // Handle new window requests (popups) - open in new tab
  view.webContents.setWindowOpenHandler(({ url }) => {
      console.log(`Window open request for URL: ${url}`);
      // Check if mainWindow exists and is not destroyed before creating tab
      if (mainWindow && !mainWindow.isDestroyed()) {
          createNewTab(url);
      }
      return { action: 'deny' }; // Prevent default Electron window creation
  });

  // Add the new view to the tabs array
  tabs.push(view);
  const newTabIndex = tabs.length - 1;

  // Send message to renderer to add a tab button
  if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send('add-tab-button', { index: newTabIndex, title: 'New Tab' });
      // Switch to the new tab
      setActiveTab(newTabIndex);
  }
}

// Set the active tab
function setActiveTab(index) {
  if (index < 0 || index >= tabs.length || !tabs[index] || mainWindow.isDestroyed()) {
      console.warn(`Invalid tab index or window destroyed: ${index}`);
      return;
  }

  // Check if the target tab's webContents is destroyed
  if (tabs[index].webContents.isDestroyed()) {
      console.warn(`WebContents for tab index ${index} is destroyed. Removing tab.`);
      closeTab(index, true); // Close without switching if destroyed
      return;
  }

  // Remove the current BrowserView(s) except downloads panel
  mainWindow.getBrowserViews().forEach(view => {
      if (view !== downloadsPanel) {
        mainWindow.removeBrowserView(view);
      }
  });

  // Add the selected tab's BrowserView
  mainWindow.addBrowserView(tabs[index]);

  // If downloads panel is visible, make sure it's on top
  if (downloadsPanel && downloadsPanelVisible) {
    // Ensure downloadsPanel is still valid
    if (mainWindow.getBrowserViews().includes(downloadsPanel)) {
        mainWindow.setTopBrowserView(downloadsPanel);
    } else {
        // It might have been removed, re-add it
        mainWindow.addBrowserView(downloadsPanel);
    }
    resizeDownloadsPanel();
  } else {
      // Ensure the main tab is the top view if downloads panel is not visible
      mainWindow.setTopBrowserView(tabs[index]);
  }


  currentTabIndex = index;

  // Resize the newly activated tab to fit
  resizeActiveTab();

  // Update the URL bar in the renderer
  const activeUrl = tabs[index].webContents.getURL();
  mainWindow.webContents.send('update-url', activeUrl);

  // Tell renderer which tab is now active (for UI styling)
  mainWindow.webContents.send('set-active-tab-index', index);
}

// Close a specific tab
function closeTab(index, isBeingRemovedDueToError = false) {
    if (index < 0 || index >= tabs.length || !tabs[index]) {
        console.warn(`Attempted to close invalid tab index: ${index}`);
        return;
    }

    const viewToClose = tabs[index];

    // Only remove from window if it's currently attached
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.getBrowserViews().includes(viewToClose)) {
        mainWindow.removeBrowserView(viewToClose);
    }

    // Destroy the WebContents associated with the view
    if (viewToClose.webContents && !viewToClose.webContents.isDestroyed()) {
        viewToClose.webContents.destroy();
        console.log(`Destroyed webContents for tab index: ${index}`);
    }

    // Remove from the tabs array
    tabs.splice(index, 1);
    console.log(`Removed tab at index: ${index}. Remaining tabs: ${tabs.length}`);


    // Inform the renderer that tabs have changed (if window exists)
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('tabs-updated', {
            tabCount: tabs.length,
            closedIndex: index
        });
    }

    // Adjust currentTabIndex if necessary
    if (tabs.length === 0) {
        if (mainWindow && !mainWindow.isDestroyed()) {
             app.quit(); // Quit app if last tab closed
             console.log("Last tab closed, quitting application.");
        }
    } else {
        // If the closed tab was the active one, or before the active one
        if (currentTabIndex >= index && !isBeingRemovedDueToError) {
            currentTabIndex = Math.max(0, currentTabIndex - 1);
        }
        // Ensure the index is valid before setting active
        if (currentTabIndex >= tabs.length) {
            currentTabIndex = tabs.length - 1;
        }
        // Only switch if not closing due to an error during switch
        if (!isBeingRemovedDueToError && mainWindow && !mainWindow.isDestroyed()) {
             setActiveTab(currentTabIndex);
        } else if (mainWindow && !mainWindow.isDestroyed()){
             // If closed due to error, ensure *some* tab is active
             setActiveTab(Math.max(0, tabs.length - 1));
        }
    }
}


// --- Downloads Panel ---

// Resize the downloads panel
function resizeDownloadsPanel() {
  if (!mainWindow || !downloadsPanel || mainWindow.isDestroyed()) return;

  try {
      const [width, height] = mainWindow.getContentSize();
      const panelWidth = 300;
      const headerHeight = 90;
      const panelHeight = Math.max(1, height - headerHeight);
      const panelX = Math.max(0, width - panelWidth);

       if (downloadsPanel.webContents && !downloadsPanel.webContents.isDestroyed()) {
           downloadsPanel.setBounds({
               x: panelX,
               y: headerHeight,
               width: panelWidth,
               height: panelHeight
           });
       }
  } catch(error) {
      console.error("Error resizing downloads panel:", error);
  }
}

// Toggle the downloads panel
function toggleDownloadsPanel() {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  if (!downloadsPanel || (downloadsPanel.webContents && downloadsPanel.webContents.isDestroyed())) {
    // Recreate the panel if it doesn't exist or its contents are destroyed
    console.log("Creating new downloads panel.");
    downloadsPanel = new BrowserView({
      webPreferences: {
        preload: path.join(__dirname, 'preloadDownloads.js'), // Use a dedicated preload
        nodeIntegration: false,
        contextIsolation: true,
      }
    });
    downloadsPanel.webContents.loadFile(path.join(__dirname, 'downloads.html'));
    mainWindow.addBrowserView(downloadsPanel);
    resizeDownloadsPanel();
    downloadsPanelVisible = true;
  } else {
    // Toggle visibility
    if (downloadsPanelVisible) {
      console.log("Hiding downloads panel.");
      mainWindow.removeBrowserView(downloadsPanel);
      downloadsPanelVisible = false;
    } else {
      console.log("Showing downloads panel.");
      // Ensure it's added back if it was somehow removed
      if (!mainWindow.getBrowserViews().includes(downloadsPanel)) {
          mainWindow.addBrowserView(downloadsPanel);
      }
      resizeDownloadsPanel(); // Ensure position is correct
      downloadsPanelVisible = true;
    }
  }

   // Ensure the correct view is on top
   if (downloadsPanelVisible && tabs[currentTabIndex]) {
       mainWindow.setTopBrowserView(downloadsPanel);
   } else if (!downloadsPanelVisible && tabs[currentTabIndex] && !tabs[currentTabIndex].webContents.isDestroyed()) {
       mainWindow.setTopBrowserView(tabs[currentTabIndex]);
   } else if (!downloadsPanelVisible && tabs.length > 0) {
       // Fallback if current tab is somehow invalid
       const lastValidTab = tabs.find(t => t && !t.webContents.isDestroyed());
       if (lastValidTab) mainWindow.setTopBrowserView(lastValidTab);
   }
}

// --- Load Local Extension ---
async function loadLocalExtension() {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Select Unpacked Extension Directory'
  });

  if (!result.canceled && result.filePaths.length > 0) {
    const extensionPath = result.filePaths[0];
    try {
      console.log(`Attempting to load local extension from: ${extensionPath}`);
      const extension = await session.defaultSession.loadExtension(extensionPath, { allowFileAccess: true });
      console.log(`Local extension "${extension.name}" loaded successfully.`);
      if (!mainWindow.isDestroyed()) {
          mainWindow.webContents.send('extension-loaded', { name: extension.name, id: extension.id });
      }
    } catch (err) {
      console.error(`Error loading local extension from ${extensionPath}:`, err);
       if (!mainWindow.isDestroyed()) {
           mainWindow.webContents.send('extension-error', { error: `Failed to load local extension: ${err.message}` });
           dialog.showErrorBox('Extension Load Error', `Failed to load extension from ${extensionPath}.\n\n${err.message}`);
       }
    }
  }
}


// --- Chrome Compatibility Setup ---
function setupChromeCompatibility() {
  // --- Protocol Handlers ---
  protocol.registerFileProtocol('chrome-extension', (request, callback) => {
    try {
        const url = request.url;
        const urlParts = url.split('://');
        if (urlParts.length !== 2 || urlParts[0] !== 'chrome-extension') {
            throw new Error('Invalid chrome-extension URL format');
        }
        const pathParts = urlParts[1].split('/');
        const extensionId = pathParts[0];
        const relativePath = pathParts.slice(1).join('/');
        if (!extensionId || !relativePath) throw new Error('Missing extension ID or path');

        // Find the loaded extension by ID from the default session
        const loadedExtensions = session.defaultSession.getAllExtensions();
        const loadedExtension = Object.values(loadedExtensions).find(ext => ext.id === extensionId);


        if (!loadedExtension || !loadedExtension.path) {
             // Check if it's loaded in any partitioned session (more complex scenario)
             // For now, assume default session only.
            throw new Error(`Extension with ID ${extensionId} not found or path is missing.`);
        }

        const absolutePath = path.normalize(path.join(loadedExtension.path, relativePath));

        // Security check: Ensure the resolved path is still within the extension's directory
        if (!absolutePath.startsWith(path.normalize(loadedExtension.path))) {
             throw new Error('Attempted to access file outside extension directory.');
        }

        // Check if file exists before calling back
        fs.access(absolutePath, fs.constants.R_OK, (err) => {
            if (err) {
                 console.error(`File not found or not readable: ${absolutePath}`, err);
                 callback({ error: -6 }); // net::ERR_FILE_NOT_FOUND
            } else {
                 callback({ path: absolutePath });
            }
        });

    } catch (error) {
        console.error(`Error handling chrome-extension protocol for ${request.url}:`, error);
        callback({ error: -2 }); // net::ERR_FAILED
    }
  });

  protocol.registerStringProtocol('chrome', (request, callback) => {
    const url = request.url.substring(9);
    let pageTitle = 'Internal Page';
    let pageContent = `<p>The page <strong>chrome://${url}</strong> is not fully implemented.</p>`;

    if (url.startsWith('extensions')) {
      pageTitle = 'Extensions';
      let extensionsListHtml = '<li>No extensions loaded or session unavailable.</li>';
      try {
          const loadedExtensions = session.defaultSession.getAllExtensions();
          extensionsListHtml = Object.values(loadedExtensions)
                                   .map(ext => `<li>${ext.name} (ID: ${ext.id}, Version: ${ext.version})</li>`)
                                   .join('') || '<li>No extensions loaded.</li>';
      } catch (err) {
          console.error("Error getting extensions for chrome://extensions:", err);
      }

      pageContent = `
        <h1>Extensions</h1>
        <p>Manage your extensions through the toolbar button or load unpacked extensions below.</p>
        <p><strong>Loaded Extensions:</strong></p>
        <ul>${extensionsListHtml}</ul>
        <button id="load-unpacked-btn">Load Unpacked Extension</button>
        <script>
          document.getElementById('load-unpacked-btn').addEventListener('click', () => {
            window.electronAPI.loadExtension(); // Use the exposed API
          });
        </script>
      `;
    } else if (url.startsWith('settings')) {
      pageTitle = 'Settings';
      pageContent = '<h1>Settings</h1><p>Browser settings are not available via this page.</p>';
    } else if (url.startsWith('downloads')) {
        pageTitle = 'Downloads';
        pageContent = '<h1>Downloads</h1><p>Use the Downloads button/panel to view downloads.</p>';
    }

    callback({
      mimeType: 'text/html',
      charset: 'utf-8',
      data: `<!DOCTYPE html><html><head><title>${pageTitle}</title><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:20px;background:#f0f0f0;}h1{color:#333;border-bottom:1px solid #ccc;padding-bottom:5px;}button{padding:8px 15px;margin-top:10px;cursor:pointer;}ul{list-style:none;padding:0;}li{background:#fff;margin-bottom:5px;padding:8px;border-radius:4px;box-shadow:0 1px 2px rgba(0,0,0,0.1); font-size: 0.9em;}</style></head><body>${pageContent}</body></html>`
    });
  });
}


// --- IPC Event Handlers ---
ipcMain.on('new-tab', (event, url) => createNewTab(url));
ipcMain.on('switch-tab', (event, index) => setActiveTab(index));
ipcMain.on('close-tab', (event, index) => closeTab(index));

ipcMain.on('navigate-to-url', (event, url) => {
  if (tabs[currentTabIndex] && !tabs[currentTabIndex].webContents.isDestroyed()) {
    let targetUrl = url.trim();
    if (!targetUrl) return; // Ignore empty input

    // Basic URL validation/correction
    if (!/^(https?|file|chrome|about):/i.test(targetUrl)) {
        if (targetUrl.includes('.') && !targetUrl.includes(' ') || targetUrl === 'localhost') {
             targetUrl = 'https://' + targetUrl;
        } else {
             targetUrl = `https://www.google.com/search?q=${encodeURIComponent(targetUrl)}`;
        }
    }
    console.log(`Navigating tab ${currentTabIndex} to: ${targetUrl}`);
    tabs[currentTabIndex].webContents.loadURL(targetUrl);
  } else {
      console.warn("Cannot navigate, current tab is invalid or destroyed.");
  }
});

ipcMain.on('go-back', () => {
  const currentView = tabs[currentTabIndex];
  if (currentView && !currentView.webContents.isDestroyed() && currentView.webContents.canGoBack()) {
    currentView.webContents.goBack();
  }
});

ipcMain.on('go-forward', () => {
  const currentView = tabs[currentTabIndex];
  if (currentView && !currentView.webContents.isDestroyed() && currentView.webContents.canGoForward()) {
    currentView.webContents.goForward();
  }
});

ipcMain.on('reload-tab', () => {
    const currentView = tabs[currentTabIndex];
    if (currentView && !currentView.webContents.isDestroyed()) {
        currentView.webContents.reload();
    }
});

ipcMain.on('toggle-downloads', () => toggleDownloadsPanel());
ipcMain.on('load-extension', () => loadLocalExtension());

ipcMain.on('add-bookmark', (event, bookmark) => {
  if (bookmark && bookmark.url && bookmark.title && !mainWindow.isDestroyed()) {
      if (!bookmarks.some(b => b.url === bookmark.url)) {
          bookmarks.push(bookmark);
          saveBookmarks();
          mainWindow.webContents.send('bookmarks-updated', bookmarks);
      }
  }
});

ipcMain.on('remove-bookmark', (event, urlToRemove) => {
  const initialLength = bookmarks.length;
  bookmarks = bookmarks.filter(b => b.url !== urlToRemove);
  if (bookmarks.length < initialLength && !mainWindow.isDestroyed()) {
      saveBookmarks();
      mainWindow.webContents.send('bookmarks-updated', bookmarks);
  }
});

ipcMain.on('get-bookmarks', () => {
  if (!mainWindow.isDestroyed()) {
      mainWindow.webContents.send('bookmarks-updated', bookmarks);
  }
});


// --- Application Lifecycle Events ---

app.whenReady().then(() => {
  // --- Setup Session Headers BEFORE creating window ---
  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        '*://*.google.com/*', // Apply broadly to Google domains
        // Can add more specific patterns if needed
      ]
    },
    (details, callback) => {
      const requestHeaders = details.requestHeaders;
      // Set/Override User-Agent for all requests to these domains
      requestHeaders['User-Agent'] = CHROME_USER_AGENT;
      // Ensure Accept-Language is present
      if (!requestHeaders['Accept-Language']) {
        requestHeaders['Accept-Language'] = 'en-US,en;q=0.9';
      }
      // Add Sec-CH-UA headers (Client Hints)
      requestHeaders['sec-ch-ua'] = SEC_CH_UA;
      requestHeaders['sec-ch-ua-mobile'] = SEC_CH_UA_MOBILE;
      requestHeaders['sec-ch-ua-platform'] = SEC_CH_UA_PLATFORM;

      // Add Origin header for Web Store requests specifically if needed
      // (Be cautious, might break things if not correct)
      // if (details.url.includes('chrome.google.com/webstore')) {
      //    requestHeaders['Origin'] = 'https://chrome.google.com';
      // }

      // Remove Electron/Node specific headers if they exist
      delete requestHeaders['X-Electron-Version'];

      callback({ requestHeaders });
    }
  );

  // Setup protocol handlers
  setupChromeCompatibility();

  // Setup download handler
  setupDownloadHandler();

  // Create the main browser window
  createWindow();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  console.log('Browser closing...');
  // Optional: Perform cleanup, e.g., ensure bookmarks are saved
  saveBookmarks();
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  // Optionally show an error dialog or log to file
});
