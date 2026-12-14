#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync, spawnSync } from 'node:child_process';
import { verifyCreatorInstallAuthorization } from './install-auth-guard.mjs';

const rootDir = process.cwd();
const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';

const configPath = path.join(rootDir, 'firebase-applet-config.json');
const firebaseJsonPath = path.join(rootDir, 'firebase.json');
const hotelTypesPath = path.join(rootDir, 'src', 'types', 'hotel.ts');
const rulesPath = path.join(rootDir, 'firestore.rules');
const profilesDir = path.join(os.homedir(), '.model-app-hotel', 'profiles');

const HOTEL_TARGETS = {
  model: {
    key: 'model',
    projectId: 'model-apps-all-hotel',
    projectNumber: '124437418770',
    displayName: 'Model App Hotel',
    shortcutName: 'Model App Hotel',
    defaultDatabaseId: '(default)',
  },
  thavone: {
    key: 'thavone',
    projectId: 'the-grand-thavone-hotels',
    displayName: 'Thavone Grand Hotel',
    shortcutName: 'Thavone Grand Hotel',
    defaultDatabaseId: 'ai-studio-9a5fb7c8-5fc3-46ff-9978-dbd85b0aa0af',
  },
  xokxay: {
    key: 'xokxay',
    projectId: 'zokxay-hotel-sack-ltd-53523',
    displayName: 'Xokxay Hotel (zokxay-hotel-sack-ltd-53523)',
    shortcutName: 'Xokxay Hotel',
    defaultDatabaseId: '(default)',
  },
};

function parseCliArgs() {
  const args = process.argv.slice(2);
  let targetKey = '';
  let explicitProjectId = '';
  let explicitName = '';
  let rulesOnly = false;
  let setInstallLock = false;
  for (const arg of args) {
    if (arg.startsWith('--target=')) {
      targetKey = arg.slice('--target='.length).trim().toLowerCase();
    } else if (arg.startsWith('--project=')) {
      explicitProjectId = arg.slice('--project='.length).trim();
    } else if (arg.startsWith('--name=')) {
      explicitName = arg.slice('--name='.length).trim();
    } else if (arg === '--rules-only') {
      rulesOnly = true;
    } else if (arg === '--set-install-lock') {
      setInstallLock = true;
    }
  }
  return { targetKey, explicitProjectId, explicitName, rulesOnly, setInstallLock };
}

function readJsonSafe(filePath, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function getCurrentOwnerEmail() {
  try {
    const content = fs.readFileSync(hotelTypesPath, 'utf8');
    const match = content.match(/export const BOOTSTRAPPED_ADMIN_EMAIL = '([^']*)';/);
    if (match?.[1]) return match[1].trim().toLowerCase();
  } catch {
    // ignore
  }
  return 'designingwebappsalls@gmail.com';
}

function applyOwnerEmail(ownerEmail) {
  const cleanEmail = (ownerEmail || '').trim().toLowerCase();
  if (!cleanEmail) return;
  if (fs.existsSync(hotelTypesPath)) {
    const typesContent = fs.readFileSync(hotelTypesPath, 'utf8');
    const updatedTypes = typesContent.replace(
      /export const BOOTSTRAPPED_ADMIN_EMAIL = '[^']*';/,
      `export const BOOTSTRAPPED_ADMIN_EMAIL = '${cleanEmail.replace(/'/g, '')}';`
    );
    if (updatedTypes !== typesContent) {
      fs.writeFileSync(hotelTypesPath, updatedTypes, 'utf8');
    }
  }
  if (fs.existsSync(rulesPath)) {
    const rulesContent = fs.readFileSync(rulesPath, 'utf8');
    const updatedRules = rulesContent.replace(
      /request\.auth\.token\.email(?:\.lower\(\))? == '[^']*'/,
      `request.auth.token.email.lower() == '${cleanEmail.replace(/'/g, '')}'`
    );
    if (updatedRules !== rulesContent) {
      fs.writeFileSync(rulesPath, updatedRules, 'utf8');
    }
  }
}

function syncFirebaseJsonDatabase(databaseId) {
  if (!fs.existsSync(firebaseJsonPath)) return { rules: 'firestore.rules' };
  const fbJson = readJsonSafe(firebaseJsonPath, {});
  fbJson.firestore = fbJson.firestore || {};
  fbJson.firestore.rules = 'firestore.rules';
  if (databaseId && databaseId !== '(default)') {
    fbJson.firestore.database = databaseId;
  } else {
    delete fbJson.firestore.database;
  }
  fs.writeFileSync(firebaseJsonPath, JSON.stringify(fbJson, null, 2) + '\n', 'utf8');
  return { ...fbJson.firestore };
}

function saveProfile(projectId, cfg, firestoreSection, ownerEmail) {
  try {
    fs.mkdirSync(profilesDir, { recursive: true });
    const profilePath = path.join(profilesDir, `${projectId}.json`);
    fs.writeFileSync(
      profilePath,
      JSON.stringify(
        {
          projectId,
          firebaseAppletConfig: cfg,
          firestore: firestoreSection,
          ownerEmail,
          savedAt: new Date().toISOString(),
        },
        null,
        2
      ) + '\n',
      'utf8'
    );
  } catch {
    // ignore backup failures
  }
}

function loadProfile(projectId) {
  return readJsonSafe(path.join(profilesDir, `${projectId}.json`), null);
}

function ensureTargetConfigured(target, installSessionToken = '') {
  const targetProjectId = target.projectId;
  const currentCfg = readJsonSafe(configPath, {});
  const currentProjectId = (currentCfg?.projectId || '').trim();

  // Case 1: Current folder already holds the matching hotel's config -> ensure firebase.json matches & back it up
  if (currentProjectId === targetProjectId && currentCfg?.apiKey && currentCfg?.appId) {
    const dbId = (currentCfg.firestoreDatabaseId || target.defaultDatabaseId || '(default)').trim();
    const firestoreSection = syncFirebaseJsonDatabase(dbId);
    const ownerEmail = getCurrentOwnerEmail();
    saveProfile(targetProjectId, currentCfg, firestoreSection, ownerEmail);
    console.log(`✔ ກວດສອບຄ່າຖານຂໍ້ມູນ ${targetProjectId} ພ້ອມສຳຮອງໂປຣໄຟລ໌ສຳເລັດ`);
    return currentCfg;
  }

  // Case 2: Folder was overwritten by a fresh download -> restore saved profile automatically
  const saved = loadProfile(targetProjectId);
  if (saved?.firebaseAppletConfig?.projectId === targetProjectId) {
    fs.writeFileSync(configPath, JSON.stringify(saved.firebaseAppletConfig, null, 2) + '\n', 'utf8');
    const dbId = (
      saved.firebaseAppletConfig.firestoreDatabaseId ||
      saved.firestore?.database ||
      target.defaultDatabaseId ||
      '(default)'
    ).trim();
    syncFirebaseJsonDatabase(dbId);
    if (saved.ownerEmail) {
      applyOwnerEmail(saved.ownerEmail);
    }
    console.log(`✔ ກູ້ຄືນຄ່າຖານຂໍ້ມູນຂອງ ${targetProjectId} ອັດຕະໂນມັດສຳເລັດ (ບໍ່ຕ້ອງຕັ້ງຄ່າໃໝ່)`);
    return saved.firebaseAppletConfig;
  }

  // Case 3: First time setting up this hotel on this PC -> prompt once via setup-new-database.mjs
  console.log(`\n▶ ຍັງບໍ່ພົບການຕັ້ງຄ່າສຳລັບໂຄງການ "${targetProjectId}" ໃນເຄື່ອງນີ້ (ຕັ້ງຄ່າຄັ້ງທຳອິດຄັ້ງດຽວ)...`);
  const res = spawnSync(process.execPath, [path.join(rootDir, 'setup-new-database.mjs')], {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      SETUP_DEFAULT_PROJECT_ID: targetProjectId,
      SETUP_SKIP_BUILD: '1',
      INSTALL_SKIP_LOCK_PROMPT: '1',
      ...(installSessionToken ? { INSTALL_AUTH_SESSION_TOKEN: installSessionToken } : {}),
    },
  });
  if (res.status !== 0) {
    throw new Error(`ການຕັ້ງຄ່າຖານຂໍ້ມູນສຳລັບ ${targetProjectId} ຖືກຍົກເລີກ ຫຼື ບໍ່ສຳເລັດ.`);
  }
  return readJsonSafe(configPath, {});
}

function resolveTarget(cli) {
  if (cli.targetKey && HOTEL_TARGETS[cli.targetKey]) {
    return HOTEL_TARGETS[cli.targetKey];
  }
  const currentCfg = readJsonSafe(configPath, {});
  const projectId =
    cli.explicitProjectId ||
    (typeof currentCfg?.projectId === 'string' && currentCfg.projectId.trim()) ||
    'model-apps-all-hotel';

  if (projectId === HOTEL_TARGETS.model.projectId) {
    return HOTEL_TARGETS.model;
  }
  if (projectId === HOTEL_TARGETS.xokxay.projectId) {
    return HOTEL_TARGETS.xokxay;
  }
  if (projectId === HOTEL_TARGETS.thavone.projectId) {
    return HOTEL_TARGETS.thavone;
  }
  return {
    key: 'custom',
    projectId,
    displayName: cli.explicitName || 'Model App Hotel',
    shortcutName: cli.explicitName || 'Model App Hotel',
    defaultDatabaseId: currentCfg?.firestoreDatabaseId || '(default)',
  };
}

function runCommand(cmd, label) {
  console.log(`\n▶ ${label}...`);
  console.log(`  $ ${cmd}\n`);
  execSync(cmd, { stdio: 'inherit', cwd: rootDir });
}

function getFirebaseProjectIds() {
  try {
    const raw = execSync('npx firebase-tools projects:list --non-interactive --json', {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
    });
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed?.result) ? parsed.result : [];
    return {
      loggedIn: true,
      projectIds: list.map((p) => p?.projectId).filter((id) => typeof id === 'string'),
    };
  } catch {
    return { loggedIn: false, projectIds: [] };
  }
}

function getCurrentFirebaseAccounts() {
  try {
    return execSync('npx firebase-tools login:list', {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
    }).trim();
  } catch {
    return '';
  }
}

function getDesktopDir() {
  if (isWin) {
    try {
      const ps = execSync(
        'powershell -NoProfile -Command "[Environment]::GetFolderPath(\'Desktop\')"',
        { encoding: 'utf8' }
      ).trim();
      if (ps && fs.existsSync(ps)) return ps;
    } catch {
      // fall back
    }
    const oneDriveDesktop = path.join(os.homedir(), 'OneDrive', 'Desktop');
    if (fs.existsSync(oneDriveDesktop)) return oneDriveDesktop;
  }
  return path.join(os.homedir(), 'Desktop');
}

function findWindowsBrowserExe() {
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || '';
}

function escapePsSingleQuote(str) {
  return String(str).replace(/'/g, "''");
}

function createDesktopShortcut(appUrl, shortcutName) {
  const desktopDir = getDesktopDir();
  if (!fs.existsSync(desktopDir)) {
    fs.mkdirSync(desktopDir, { recursive: true });
  }

  const iconSrc = path.join(rootDir, 'public', 'app-icon.ico');
  const homeIconDir = path.join(os.homedir(), '.model-app-hotel');
  const appProfileDir = path.join(homeIconDir, 'app-profile');
  fs.mkdirSync(homeIconDir, { recursive: true });
  fs.mkdirSync(appProfileDir, { recursive: true });
  const savedIconPath = path.join(homeIconDir, 'app-icon.ico');
  if (fs.existsSync(iconSrc)) {
    fs.copyFileSync(iconSrc, savedIconPath);
  }

  const safeShortcutName = shortcutName.replace(/[\\/:*?"<>|]/g, '-');

  if (isWin) {
    const browserExe = findWindowsBrowserExe();
    const lnkPath = path.join(desktopDir, `${safeShortcutName}.lnk`);
    const oldUrlPath = path.join(desktopDir, `${safeShortcutName}.url`);
    const startMenuDir = path.join(
      process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs'
    );
    const startMenuLnkPath = path.join(startMenuDir, `${safeShortcutName}.lnk`);

    // Remove stale older shortcuts so Desktop & Start Menu stay clean
    const staleNames = [`${safeShortcutName}.url`];
    for (const stale of staleNames) {
      for (const dir of [desktopDir, startMenuDir]) {
        const candidate = path.join(dir, stale);
        if (fs.existsSync(candidate)) {
          try {
            fs.unlinkSync(candidate);
          } catch {
            // ignore
          }
        }
      }
    }

    if (browserExe) {
      try {
        const appArgs = `--app=${appUrl} --start-maximized --user-data-dir="${appProfileDir}" --no-first-run --no-default-browser-check`;
        const makeLnkPs = (targetLnk) =>
          `$ws = New-Object -ComObject WScript.Shell; ` +
          `$sc = $ws.CreateShortcut('${escapePsSingleQuote(targetLnk)}'); ` +
          `$sc.TargetPath = '${escapePsSingleQuote(browserExe)}'; ` +
          `$sc.Arguments = '${escapePsSingleQuote(appArgs)}'; ` +
          `$sc.WorkingDirectory = '${escapePsSingleQuote(path.dirname(browserExe))}'; ` +
          `$sc.Description = '${escapePsSingleQuote(shortcutName)}'; ` +
          `$sc.WindowStyle = 3; ` +
          (fs.existsSync(savedIconPath)
            ? `$sc.IconLocation = '${escapePsSingleQuote(savedIconPath)},0'; `
            : '') +
          `$sc.Save();`;

        execSync(`powershell -NoProfile -Command "${makeLnkPs(lnkPath)}"`, { stdio: 'ignore' });
        if (fs.existsSync(startMenuDir)) {
          try {
            execSync(`powershell -NoProfile -Command "${makeLnkPs(startMenuLnkPath)}"`, {
              stdio: 'ignore',
            });
          } catch {
            // optional Start Menu shortcut
          }
        }
        console.log(`✔ ສ້າງໄອຄ້ອນໂປຣແກຣມ Windows (Desktop + Start Menu + Taskbar ເຕັມຈໍ) ສຳເລັດ: ${lnkPath}`);
        return lnkPath;
      } catch {
        // fallback to .url below
      }
    }

    const lines = [
      '[InternetShortcut]',
      `URL=${appUrl}`,
      fs.existsSync(savedIconPath) ? `IconFile=${savedIconPath}` : '',
      fs.existsSync(savedIconPath) ? 'IconIndex=0' : '',
    ]
      .filter(Boolean)
      .join('\r\n');
    fs.writeFileSync(oldUrlPath, lines + '\r\n', 'utf8');
    console.log(`✔ ສ້າງໄອຄ້ອນເທິງໜ້າຈໍ (Desktop) ສຳເລັດ: ${oldUrlPath}`);
    return oldUrlPath;
  }

  if (isMac) {
    const weblocPath = path.join(desktopDir, `${safeShortcutName}.webloc`);
    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>URL</key>
  <string>${appUrl}</string>
</dict>
</plist>
`;
    fs.writeFileSync(weblocPath, plist, 'utf8');
    console.log(`✔ ສ້າງໄອຄ້ອນເທິງໜ້າຈໍ (Desktop) ສຳເລັດ: ${weblocPath}`);
    return weblocPath;
  }

  const fileBase = safeShortcutName.replace(/\s+/g, '-');
  const desktopEntryPath = path.join(desktopDir, `${fileBase}.desktop`);
  const svgSrc = path.join(rootDir, 'public', 'icon.svg');
  const savedSvgPath = path.join(homeIconDir, 'icon.svg');
  if (fs.existsSync(svgSrc)) {
    fs.copyFileSync(svgSrc, savedSvgPath);
  }
  const entry = `[Desktop Entry]
Version=1.0
Type=Application
Name=${shortcutName}
Comment=ລະບົບບໍລິຫານຈັດການໂຮງແຮມ & ບັນຊີ
Exec=xdg-open ${appUrl}
Icon=${fs.existsSync(savedSvgPath) ? savedSvgPath : 'web-browser'}
Terminal=false
Categories=Office;
`;
  fs.writeFileSync(desktopEntryPath, entry, 'utf8');
  fs.chmodSync(desktopEntryPath, 0o755);
  console.log(`✔ ສ້າງໄອຄ້ອນເທິງໜ້າຈໍ (Desktop) ສຳເລັດ: ${desktopEntryPath}`);
  return desktopEntryPath;
}

function openInBrowser(appUrl) {
  try {
    if (isWin) {
      const browserExe = findWindowsBrowserExe();
      const appProfileDir = path.join(os.homedir(), '.model-app-hotel', 'app-profile');
      if (browserExe) {
        execSync(
          `start "" /MAX "${browserExe}" --app="${appUrl}" --start-maximized --user-data-dir="${appProfileDir}" --no-first-run --no-default-browser-check`,
          {
            shell: 'cmd.exe',
            stdio: 'ignore',
          }
        );
        return;
      }
      execSync(`start "" "${appUrl}"`, { shell: 'cmd.exe', stdio: 'ignore' });
    } else if (isMac) {
      execSync(`open "${appUrl}"`, { stdio: 'ignore' });
    } else {
      execSync(`xdg-open "${appUrl}"`, { stdio: 'ignore' });
    }
  } catch {
    // ignore if headless
  }
}

async function main() {
  const cli = parseCliArgs();
  const target = resolveTarget(cli);

  console.log('==============================================================');
  console.log(`  ຕິດຕັ້ງ & ອັບເດດອອນລາຍ — ${target.displayName}`);
  console.log('==============================================================');

  const authResult = await verifyCreatorInstallAuthorization(rootDir, {
    projectId: target.projectId,
    forceSetup: cli.setInstallLock,
  });

  const finalCfg = ensureTargetConfigured(target, authResult.sessionToken);
  const projectId = (finalCfg?.projectId || target.projectId).trim();
  const appUrl = `https://${projectId}.firebaseapp.com`;
  const altUrl = `https://${projectId}.web.app`;

  console.log(`  Firebase Project : ${projectId}`);
  console.log(`  Database ID      : ${finalCfg?.firestoreDatabaseId || target.defaultDatabaseId}`);
  console.log(`  ລິ້ງແອບອອນລາຍ  : ${appUrl}`);
  console.log(`  ລິ້ງສຳຮອງ        : ${altUrl}`);
  console.log('==============================================================');

  if (!cli.rulesOnly) {
    runCommand('npm install', '1/4 ກຳລັງຕິດຕັ້ງແພັກເກັດ (npm install)');
    runCommand('npm run build', '2/4 ກຳລັງສ້າງຟາຍເວັບ (npm run build)');
  }

  console.log('\n▶ 3/4 ກວດສອບການເຂົ້າລະບົບ Firebase CLI...');
  let authCheck = getFirebaseProjectIds();
  if (!authCheck.loggedIn) {
    console.log('  ກະລຸນາເຂົ້າລະບົບ Google Account ທີ່ເປັນເຈົ້າຂອງໂຄງການ Firebase ໃນບຣາວເຊີ...');
    runCommand('npx firebase-tools login', 'ເຂົ້າລະບົບ Firebase (firebase login)');
    authCheck = getFirebaseProjectIds();
  }

  if (!authCheck.projectIds.includes(projectId)) {
    const accountsInfo = getCurrentFirebaseAccounts();
    const expectedOwnerEmail = getCurrentOwnerEmail();
    console.log(`\n⚠ ບັນຊີ Google ທີ່ Login ໃນເຄື່ອງນີ້ຍັງບໍ່ມີສິດເຂົ້າເຖິງໂຄງການ "${projectId}"`);
    if (accountsInfo) {
      console.log(`  ບັນຊີປັດຈຸບັນ:\n${accountsInfo}`);
    }
    console.log(
      `  ໂຄງການທີ່ບັນຊີນີ້ເຫັນ: ${
        authCheck.projectIds.length > 0 ? authCheck.projectIds.join(', ') : '(ບໍ່ມີ)'
      }`
    );
    console.log(
      `  ▶ ກຳລັງອອກຈາກລະບົບບັນຊີເກົ່າ ແລະ ເປີດໃຫ້ Login ໃໝ່ — ກະລຸນາເລືອກ Google Account ທີ່ເປັນເຈົ້າຂອງ "${projectId}" (ເຊັ່ນ: ${expectedOwnerEmail})...`
    );
    try {
      execSync('npx firebase-tools logout', { stdio: 'inherit', cwd: rootDir });
    } catch {
      // ignore if already logged out
    }
    runCommand(
      'npx firebase-tools login',
      `ເຂົ້າລະບົບໃໝ່ດ້ວຍບັນຊີເຈົ້າຂອງໂຄງການ (${expectedOwnerEmail})`
    );
    authCheck = getFirebaseProjectIds();
    if (!authCheck.projectIds.includes(projectId)) {
      throw new Error(
        `ບັນຊີທີ່ Login ຍັງບໍ່ເຫັນໂຄງການ "${projectId}" (ເຫັນສະເພາະ: ${
          authCheck.projectIds.length > 0 ? authCheck.projectIds.join(', ') : 'ບໍ່ມີ'
        }). ກະລຸນາກວດວ່າໃຊ້ Google Account (${expectedOwnerEmail}) ທີ່ສ້າງ "${projectId}" ແລ້ວຫຼືບໍ່.`
      );
    }
  }
  console.log(`✔ ຢືນຢັນສິດເຂົ້າເຖິງໂຄງການ ${projectId} ແລ້ວ`);

  runCommand(
    `npx firebase-tools deploy --only firestore:rules --project ${projectId}`,
    `4/4 (ຂັ້ນທີ 1) ກຳລັງອັບໂຫຼດ Firestore Rules ຂຶ້ນ ${projectId}`
  );
  if (cli.rulesOnly) {
    console.log(`\n✔ Deploy firestore.rules ຂຶ້ນ ${projectId} ສຳເລັດແລ້ວ!\n`);
    return;
  }
  runCommand(
    `npx firebase-tools deploy --only hosting --project ${projectId}`,
    `4/4 (ຂັ້ນທີ 2) ກຳລັງອັບໂຫຼດ Web App ຂຶ້ນ ${projectId}`
  );

  createDesktopShortcut(appUrl, target.shortcutName);

  console.log('\n==============================================================');
  console.log('  ສຳເລັດສົມບູນ!');
  console.log(`  ໂຮງແຮມ           : ${target.displayName}`);
  console.log(`  ລິ້ງແອບຖາວອນ (ໃຊ້ຟຣີ): ${appUrl}`);
  console.log(`  ລິ້ງສຳຮອງ               : ${altUrl}`);
  console.log(`  - ດັບເບີ້ນຄລິກໄອຄ້ອນ "${target.shortcutName}" ເທິງໜ້າຈໍ Desktop`);
  console.log('    ເພື່ອເປີດໃຊ້ງານໄດ້ທຸກເວລາ.');
  console.log('==============================================================\n');

  openInBrowser(appUrl);
}

main().catch((err) => {
  console.error('\n❌ ເກີດຂໍ້ຜິດພາດລະຫວ່າງການຕິດຕັ້ງ:', err?.message || err);
  process.exit(1);
});
