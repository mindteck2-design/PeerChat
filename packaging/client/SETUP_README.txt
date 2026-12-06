PeerChat — install / update (Windows)
=====================================

Quick install (recommended)
---------------------------
1. Keep this whole folder together (do not move only the .exe or
   Configure-PeerChat-Firewall.ps1 — the installer copies both).
2. Double-click  Install-PeerChat.bat
3. Follow the prompts.
4. Start PeerChat from the Start Menu or Desktop shortcut.

Installing with Install-PeerChat.bat means you usually only see the Windows
SmartScreen prompt once; later updates reuse the same install location.

Where it installs
-----------------
- App:  %LOCALAPPDATA%\Programs\PeerChat\PeerChat.exe
- Start Menu: PeerChat
- Chat data is kept separately and is not wiped by updates.

Updates
-------
1. Get the new PeerChat-Setup-<version> folder (or zip).
2. Run Install-PeerChat.bat again.
3. Your chats stay put.
4. Check Settings inside PeerChat — the version number is shown there.

Uninstall
---------
Normal: Start Menu → PeerChat → Uninstall PeerChat
   or Settings → Apps → PeerChat → Uninstall

If uninstall does nothing: quit PeerChat (tray → Quit), then run:
  powershell -ExecutionPolicy Bypass -File Force-Uninstall-PeerChat.ps1
Or delete the folder: %LOCALAPPDATA%\Programs\PeerChat
Chat data stays in %APPDATA%\com.peerchat.app unless you delete it yourself.

Requirements
------------
PeerChat needs Microsoft Edge WebView2 Runtime.
Most Windows 10/11 PCs already have it.

Firewall / LAN chat
-------------------
Install-PeerChat.bat runs Configure-PeerChat-Firewall.ps1 (shipped in this
folder) to allow PeerChat through Windows Firewall on domain + private
profiles only (TCP 9876–9899 + UDP 41234). If Windows needs permission, you
get one UAC prompt — click Yes so peers can deliver messages. No temporary
scripts are written under %TEMP%.

PeerChat itself never elevates on startup. If LAN receive still fails after
install, open Settings → Network → Allow LAN through Firewall (one consent).
Corporate IT may prefer GPO/Intune rules instead — see SECURITY.md.

If people don't appear under People → refresh:
- Both PCs must be on the same LAN / VLAN with PeerChat running.
- Use Settings → Network → Allow LAN through Firewall (or Windows Security).
- On corporate Domain networks, an admin may need to allow the app.
- Click the refresh icon in the sidebar (People) after both apps are open.
- Turn off VPN tunnels if messages send but replies never arrive.

Start with Windows
------------------
PeerChat can launch in the system tray when you sign in to Windows (so it still
receives messages). Toggle this under Settings → Startup. First launch enables
it by default; you can turn it off anytime.

Optional NSIS installer
-----------------------
If this folder also contains PeerChat_*_x64-setup.exe, you may use that instead —
it is optional; Install-PeerChat.bat is enough for a normal install.
