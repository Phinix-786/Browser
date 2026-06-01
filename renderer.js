// DOM elements
const addressBar = document.getElementById('address');
const goButton = document.getElementById('go');
const backButton = document.getElementById('back');
const forwardButton = document.getElementById('forward');
const tabList = document.getElementById('tab-list');
const newTabBtn = document.getElementById('new-tab');
const bookmarksBar = document.getElementById('bookmarks-bar');
const bookmarksToggle = document.getElementById('bookmarks-toggle');
const downloadsButton = document.getElementById('downloads-button');
const extensionsButton = document.getElementById('extensions-button');
const extensionsList = document.getElementById('extensions-list');
const bookmarkModal = document.getElementById('bookmark-modal');
const bookmarkTitle = document.getElementById('bookmark-title');
const bookmarkUrl = document.getElementById('bookmark-url');
const saveBookmarkBtn = document.getElementById('save-bookmark');
const cancelBookmarkBtn = document.getElementById('cancel-bookmark');
const modalClose = document.querySelector('.modal-close');


// Track tabs
let tabCounter = 0;
let currentTabIndex = 0;
let tabTitles = [];

// Navigation controls - with improved performance
goButton.addEventListener('click', () => {
  const url = addressBar.value.trim();
  window.electronAPI.navigateToUrl(url);
});

// Use debounce for improved input performance
let navigationTimeout;
addressBar.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    clearTimeout(navigationTimeout);
    const url = addressBar.value.trim();
    
    // Small delay to prevent multiple rapid navigations
    navigationTimeout = setTimeout(() => {
      window.electronAPI.navigateToUrl(url);
    }, 50);
  }
});

backButton.addEventListener('click', () => {
  window.electronAPI.goBack();
});

forwardButton.addEventListener('click', () => {
  window.electronAPI.goForward();
});

// Tab management with improved UI
  function createTabButton(index, title) {
    const displayTitle = title || 'Tab';
    tabTitles[index] = displayTitle;
  
    const btn = document.createElement('button');
    btn.className = 'tab-button'; // Add a class for easier selection
    btn.innerText = displayTitle;
    btn.dataset.index = index;
  
    // Add close button
    const closeSpan = document.createElement('span');
    closeSpan.innerHTML = ' ✕';
    closeSpan.style.marginLeft = '5px';
    closeSpan.className = 'tab-close';
  
    btn.appendChild(closeSpan);
    tabList.appendChild(btn);
  
    // Make sure we handle click events properly - use mousedown instead of click for more responsive feel
    btn.addEventListener('mousedown', (e) => {
      // Don't switch tabs if clicking the close button
      if (e.target.classList.contains('tab-close')) {
        return;
      }
      
      const tabIndex = parseInt(btn.dataset.index);
      console.log(`Tab clicked: ${tabIndex}`);
      setActiveTab(tabIndex);
    });
  
    // Add close listener - use mousedown for better response
    closeSpan.addEventListener('mousedown', (e) => {
      e.stopPropagation(); // Prevent the tab click event
      const tabIndex = parseInt(btn.dataset.index);
      console.log(`Close button clicked for tab: ${tabIndex}`);
      closeTab(tabIndex);
    });
  
    return btn;
  }
  
  function setActiveTab(index) {
    // Convert index to number if it's not already
    index = parseInt(index);
    
    if (isNaN(index)) {
      console.error('Invalid tab index for switching:', index);
      return;
    }
    
    // Update UI to show the active tab
    Array.from(tabList.children).forEach((tab, i) => {
      if (i === index) {
        tab.classList.add('active');
      } else {
        tab.classList.remove('active');
      }
    });
    
    // Log for debugging
    console.log(`Switching to tab index: ${index}`);
    
    // Switch the tab in the main process
    window.electronAPI.switchTab(index);
    
    // Update the current tab index in our state
    currentTabIndex = index;
  }
  
  function closeTab(index) {
    // Make sure index is a number
    index = parseInt(index);
    
    if (isNaN(index)) {
      console.error('Invalid tab index for closing:', index);
      return;
    }
    
    console.log(`Closing tab at index: ${index}`);
  
    // Close the tab in the main process
    window.electronAPI.closeTab(index);
  
    // Get all tabs before removing any
    const tabs = Array.from(tabList.children);
    
    // Make sure the tab exists
    if (!tabs[index]) {
      console.error(`Tab at index ${index} not found!`);
      return;
    }
    
    // Remove only the specific tab element
    tabList.removeChild(tabs[index]);
    
    // Store current active tab info before reassigning indices
    const wasActive = currentTabIndex === index;
    
    // Update data-index attributes for remaining tabs
    const updatedTabs = Array.from(tabList.children);
    for (let i = 0; i < updatedTabs.length; i++) {
      // Update the data-index attribute
      const tab = updatedTabs[i];
      
      // Remove existing event listeners by cloning the element
      const newTab = tab.cloneNode(true);
      newTab.className = 'tab-button'; // Ensure class is preserved
      newTab.dataset.index = i;
      
      tab.parentNode.replaceChild(newTab, tab);
      
      // Add new event listener to the tab - use mousedown for better responsiveness
      newTab.addEventListener('mousedown', (e) => {
        if (e.target.classList.contains('tab-close')) return;
        setActiveTab(i);
      });
      
      // Add new event listener to the close button
      const closeBtn = newTab.querySelector('.tab-close');
      if (closeBtn) {
        closeBtn.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          closeTab(i);
        });
      }
    }
    
    // Update tabTitles array to match the new structure
    tabTitles = tabTitles.filter((_, i) => i !== index);
    
    // Adjust the active tab if needed
    if (wasActive) {
      // If we closed the active tab
      if (tabList.children.length > 0) {
        // Set the new active tab to be either the same index (now showing the next tab)
        // or the last tab if we closed the last tab
        const newActiveIndex = Math.min(index, tabList.children.length - 1);
        setTimeout(() => setActiveTab(newActiveIndex), 0); // Small delay to ensure DOM updated
      }
    } else if (currentTabIndex > index) {
      // If active tab was after the closed tab, its index needs to decrease
      currentTabIndex--;
      setTimeout(() => setActiveTab(currentTabIndex), 0); // Small delay to ensure DOM updated
    }
  }

// New tabs updated listener
window.electronAPI.onTabsUpdated((event, tabCount) => {
  // Make sure UI and internal state match the main process
  if (tabList.children.length !== tabCount) {
    console.log(`Synchronizing tabs: UI has ${tabList.children.length}, main process has ${tabCount}`);
  }
});

newTabBtn.addEventListener('click', () => {
  // Create new tab in main process - Now labeled simply as "New tab"
  window.electronAPI.newTab('https://google.com');
  
  // Create tab button in UI
  const btn = createTabButton(tabCounter, 'New tab');
  
  // Set as active
  setActiveTab(tabCounter);
  
  tabCounter++;
});

// Bookmarks - improved rendering
function refreshBookmarks(bookmarks) {
  // Create a document fragment for better performance
  const fragment = document.createDocumentFragment();
  
  bookmarks.forEach(bookmark => {
    const bookmarkEl = document.createElement('a');
    bookmarkEl.className = 'bookmark';
    bookmarkEl.textContent = bookmark.title;
    bookmarkEl.href = '#';
    bookmarkEl.addEventListener('click', (e) => {
      e.preventDefault();
      window.electronAPI.navigateToUrl(bookmark.url);
    });
    
    // Add context menu (right-click) to remove bookmark
    bookmarkEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (confirm('Remove this bookmark?')) {
        window.electronAPI.removeBookmark(bookmark.url);
      }
    });
    
    fragment.appendChild(bookmarkEl);
  });
  
  // Add "Add bookmark" button
  const addBtn = document.createElement('button');
  addBtn.id = 'add-bookmark';
  addBtn.textContent = '+';
  addBtn.title = 'Add bookmark';
  addBtn.addEventListener('click', () => {
    showBookmarkModal();
  });
  fragment.appendChild(addBtn);
  
  // Clear and update in one operation for better performance
  bookmarksBar.innerHTML = '';
  bookmarksBar.appendChild(fragment);
}

// Show bookmark modal
function showBookmarkModal() {
  // Pre-fill with current page info
  bookmarkTitle.value = tabTitles[currentTabIndex] || '';
  bookmarkUrl.value = addressBar.value || '';
  bookmarkModal.style.display = 'block';
}

// Hide bookmark modal
function hideBookmarkModal() {
  bookmarkModal.style.display = 'none';
  bookmarkTitle.value = '';
  bookmarkUrl.value = '';
}

// Bookmark button
bookmarksToggle.addEventListener('click', () => {
  showBookmarkModal();
});

// Save bookmark
saveBookmarkBtn.addEventListener('click', () => {
  const title = bookmarkTitle.value.trim();
  const url = bookmarkUrl.value.trim();
  
  if (title && url) {
    window.electronAPI.addBookmark({ title, url });
    hideBookmarkModal();
  } else {
    alert('Please enter both title and URL');
  }
});

// Cancel bookmark
cancelBookmarkBtn.addEventListener('click', () => {
  hideBookmarkModal();
});

// Modal close button
modalClose.addEventListener('click', () => {
  hideBookmarkModal();
});

// Downloads
downloadsButton.addEventListener('click', () => {
  window.electronAPI.toggleDownloads();
});

// Extensions with improved Chrome Web Store integration
extensionsButton.addEventListener('click', () => {
  // Toggle extensions list
  if (extensionsList.style.display === 'block') {
    extensionsList.style.display = 'none';
  } else {
    extensionsList.style.display = 'block';
    
    // Clear previous content
    extensionsList.innerHTML = '';
    
    // Create fragment for better performance
    const fragment = document.createDocumentFragment();
    
    // Add "Visit Chrome Web Store" option with fix for Chrome Web Store access
    const visitStore = document.createElement('div');
    visitStore.className = 'extension-item';
    visitStore.innerHTML = '<strong>🏪 Visit Chrome Web Store</strong>';
    visitStore.addEventListener('click', () => {
      window.electronAPI.navigateToUrl('https://chrome.google.com/webstore/category/extensions');
      extensionsList.style.display = 'none';
    });
    fragment.appendChild(visitStore);
    
    // Add "Load local extension" option
    const loadNew = document.createElement('div');
    loadNew.className = 'extension-item';
    loadNew.innerHTML = '<strong>📂 Load Local Extension...</strong>';
    loadNew.addEventListener('click', () => {
      window.electronAPI.loadExtension();
      extensionsList.style.display = 'none';
    });
    fragment.appendChild(loadNew);
    
    // Add separator
    const separator = document.createElement('div');
    separator.style.borderBottom = '1px solid #555';
    separator.style.margin = '5px 0';
    fragment.appendChild(separator);
    
    // Add "Manage Extensions" option
    const manageExtensions = document.createElement('div');
    manageExtensions.className = 'extension-item';
    manageExtensions.innerHTML = '<strong>⚙️ Manage Extensions</strong>';
    manageExtensions.addEventListener('click', () => {
      // Navigate to a custom extension management page
      window.electronAPI.navigateToUrl('chrome://extensions/');
      extensionsList.style.display = 'none';
    });
    fragment.appendChild(manageExtensions);
    
    // Add the fragment to the DOM in one operation
    extensionsList.appendChild(fragment);
  }
});

// Hide extensions list when clicking elsewhere - using event delegation
document.addEventListener('click', (e) => {
  if (e.target !== extensionsButton && !extensionsList.contains(e.target)) {
    extensionsList.style.display = 'none';
  }
});

// Hide bookmark modal when clicking outside
window.onclick = (e) => {
  if (e.target === bookmarkModal) {
    hideBookmarkModal();
  }
};

// IPC events
window.electronAPI.onUpdateUrl((_, url) => {
  addressBar.value = url;
});

window.electronAPI.onUpdateTabTitle((_, data) => {
  const { index, title } = data;
  tabTitles[index] = title;
  
  // Update tab button text
  const tabs = Array.from(tabList.children);
  if (tabs[index]) {
    // Keep the close button
    const closeBtn = tabs[index].querySelector('span');
    tabs[index].textContent = title;
    tabs[index].appendChild(closeBtn);
  }
});

window.electronAPI.onBookmarksUpdated((_, bookmarks) => {
  refreshBookmarks(bookmarks);
});

window.electronAPI.onExtensionLoaded((_, extension) => {
  alert(`Extension "${extension.name}" loaded successfully!`);
});

window.electronAPI.onExtensionError((_, data) => {
  alert(`Error loading extension: ${data.error}`);
});

// Request bookmarks on startup
window.electronAPI.getBookmarks();

// Create first tab and set up global event delegation
window.addEventListener('DOMContentLoaded', () => {
  console.log('Futuristic browser loaded!');
  
  // Create initial tab
  createTabButton(0, 'New tab');
  setActiveTab(0);
  
  // Set up global event delegation for tab list
  // This helps with reliability by handling events at a parent level
  tabList.addEventListener('mousedown', (e) => {
    // Find closest tab button if clicked within tab list but not directly on a button
    const tabButton = e.target.closest('.tab-button');
    if (tabButton && !e.target.classList.contains('tab-close')) {
      const tabIndex = parseInt(tabButton.dataset.index);
      if (!isNaN(tabIndex)) {
        setActiveTab(tabIndex);
      }
    }
  });
});