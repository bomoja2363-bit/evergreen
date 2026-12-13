# Evergreen Desktop Browser

Evergreen is a desktop browser-style app built with Electron (Chromium). Websites open inside Evergreen in a real browser view rather than an iframe in a regular webpage.

## Install and run on Windows
1. Extract the ZIP into a new folder.
2. Open the **evergreen-project** folder in VS Code. Make sure `package.json`, `main.js`, and `preload.js` are visible in the Explorer.
3. Open Terminal > New Terminal.
4. Run:
   ```powershell
   npm.cmd install
   npm.cmd start
   ```
5. The Evergreen desktop window should open.

The first install downloads Electron, so it may take a few minutes.

## Features
- Evergreen home dashboard with Games, Music, Movies & TV, AI, Shop, and Social collections.
- Website search/address bar, navigation controls, reload, home, multiple tabs, and collapsible sidebar.
- Websites are loaded by Electron's embedded Chromium browser engine. Third-party websites may still block certain features, require sign-in, or refuse to run in embedded/desktop contexts.
- Bookmarks and browsing history are stored locally in the app's browser storage.

## Important distinction
Evergreen is a desktop browser shell, **not an anonymizing proxy, VPN, or a way to bypass website/network restrictions**. It does not route traffic through a proxy server. Use only websites and services you are allowed to access.
