const { app, BrowserWindow, BrowserView, ipcMain, shell } = require('electron');
const path = require('path');

let win;
let tabs = [];
let activeTabId = null;
let nextTabId = 1;
let sidebarCollapsed = false;

function activeTab() { return tabs.find(t => t.id === activeTabId); }
function sendState() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('tabs:state', tabs.map(t => ({ id: t.id, title: t.title, url: t.url, active: t.id === activeTabId })));
}
function boundsForView() {
  if (!win || win.isDestroyed()) return;
  const [width, height] = win.getContentSize();
  const side = sidebarCollapsed ? 58 : 184;
  const tab = activeTab();
  if (!tab) return;
  tab.view.setBounds({ x: side, y: 94, width: Math.max(100, width - side), height: Math.max(100, height - 94) });
}
function showActiveView() {
  for (const t of tabs) {
    if (t.id === activeTabId) {
      if (!win.getBrowserViews().includes(t.view)) win.addBrowserView(t.view);
      t.view.setAutoResize({ width: true, height: true });
    } else if (win.getBrowserViews().includes(t.view)) {
      win.removeBrowserView(t.view);
    }
  }
  boundsForView();
  sendState();
}
function normalizeUrl(input) {
  let value = String(input || '').trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) {
    value = value.includes('.') && !value.includes(' ') ? `https://${value}` : `https://www.google.com/search?q=${encodeURIComponent(value)}`;
  }
  try {
    const parsed = new URL(value);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    return parsed.href;
  } catch { return null; }
}
function createTab(url = null, switchTo = true) {
  const id = nextTabId++;
  const view = new BrowserView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const tab = { id, view, url: url || '', title: 'New Tab' };
  tabs.push(tab);
  view.webContents.setWindowOpenHandler(({ url: target }) => {
    const safe = normalizeUrl(target);
    if (safe) {
      const current = activeTab();
      if (current) current.view.webContents.loadURL(safe);
    }
    return { action: 'deny' };
  });
  view.webContents.on('page-title-updated', (_event, title) => { tab.title = title || 'New Tab'; sendState(); });
  view.webContents.on('did-navigate', (_event, urlNow) => { tab.url = urlNow; win?.webContents.send('browser:url', { id, url: urlNow }); sendState(); });
  view.webContents.on('did-navigate-in-page', (_event, urlNow) => { tab.url = urlNow; win?.webContents.send('browser:url', { id, url: urlNow }); sendState(); });
  view.webContents.on('will-navigate', (_event, target) => {
    if (!normalizeUrl(target)) return;
  });
  if (switchTo) activeTabId = id;
  if (url) view.webContents.loadURL(url);
  if (switchTo && win) showActiveView();
  return tab;
}
function createWindow() {
  win = new BrowserWindow({ width: 1420, height: 900, minWidth: 900, minHeight: 620, backgroundColor: '#080d0a', title: 'Evergreen', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.loadFile(path.join(__dirname, 'public', 'index.html'));
  win.on('resize', boundsForView);
  win.on('closed', () => { win = null; tabs = []; activeTabId = null; });
  createTab(null, true);
}
app.whenReady().then(() => {
  ipcMain.handle('browser:navigate', (_e, value) => { const url = normalizeUrl(value); if (!url) return { ok: false, error: 'Enter a valid website or search.' }; const tab = activeTab(); if (!tab) return { ok: false }; tab.url = url; tab.view.webContents.loadURL(url); showActiveView(); return { ok: true }; });
  ipcMain.handle('browser:new-tab', (_e, value) => { const url = value ? normalizeUrl(value) : null; const tab = createTab(url, true); return { ok: true, id: tab.id }; });
  ipcMain.handle('browser:switch-tab', (_e, id) => { if (!tabs.some(t => t.id === id)) return false; activeTabId = id; showActiveView(); return true; });
  ipcMain.handle('browser:close-tab', (_e, id) => { const index = tabs.findIndex(t => t.id === id); if (index < 0) return false; const [tab] = tabs.splice(index, 1); if (!tab.view.webContents.isDestroyed()) tab.view.webContents.destroy(); if (activeTabId === id) { activeTabId = tabs[Math.max(0, index - 1)]?.id ?? null; if (!activeTabId) createTab(null, true); else showActiveView(); } sendState(); return true; });
  ipcMain.handle('browser:action', (_e, action) => { const wc = activeTab()?.view.webContents; if (!wc) return false; if (action === 'back' && wc.canGoBack()) wc.goBack(); else if (action === 'forward' && wc.canGoForward()) wc.goForward(); else if (action === 'reload') wc.reload(); else if (action === 'home') { win.getBrowserViews().forEach(v => win.removeBrowserView(v)); } return true; });
  ipcMain.handle('browser:sidebar', (_e, collapsed) => { sidebarCollapsed = !!collapsed; boundsForView(); });
  ipcMain.handle('browser:external', (_e, value) => { const url = normalizeUrl(value); if (url) shell.openExternal(url); });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
