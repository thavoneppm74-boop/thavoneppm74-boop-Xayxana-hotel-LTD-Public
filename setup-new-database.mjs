#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { execSync } from 'node:child_process';
import { verifyCreatorInstallAuthorization } from './install-auth-guard.mjs';

const rootDir = process.cwd();
const configPath = path.join(rootDir, 'firebase-applet-config.json');
const hotelTypesPath = path.join(rootDir, 'src', 'types', 'hotel.ts');
const rulesPath = path.join(rootDir, 'firestore.rules');
const firebaseJsonPath = path.join(rootDir, 'firebase.json');

function readCurrentConfig() {
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch {
    return {};
  }
}

function saveHotelProfile(projectId, nextConfig, firestoreSection, ownerEmail) {
  try {
    const profilesDir = path.join(os.homedir(), '.model-app-hotel', 'profiles');
    fs.mkdirSync(profilesDir, { recursive: true });
    const profilePath = path.join(profilesDir, `${projectId}.json`);
    fs.writeFileSync(
      profilePath,
      JSON.stringify(
        {
          projectId,
          firebaseAppletConfig: nextConfig,
          firestore: firestoreSection,
          ownerEmail,
          savedAt: new Date().toISOString(),
        },
        null,
        2
      ) + '\n',
      'utf8'
    );
    console.log(`✔ ບັນທຶກໂປຣໄຟລ໌ສຳຮອງໄວ້ໃນເຄື່ອງແລ້ວ: ${profilePath}`);
  } catch {
    // ignore backup errors
  }
}

async function main() {
  const forcedProjectId = (process.env.SETUP_DEFAULT_PROJECT_ID || '').trim();
  const skipBuildPrompt = process.env.SETUP_SKIP_BUILD === '1';
  const forceSetLock = process.argv.includes('--set-install-lock');

  await verifyCreatorInstallAuthorization(rootDir, {
    projectId: forcedProjectId || readCurrentConfig().projectId || '',
    forceSetup: forceSetLock,
  });

  const rl = readline.createInterface({ input, output });

  try {
    const current = readCurrentConfig();
    const sameProjectAsCurrent =
      !forcedProjectId || (current.projectId || '').trim() === forcedProjectId;
    console.log('\n==============================================================');
    console.log('  ຕົວຕິດຕັ້ງ & ເຊື່ອມຕໍ່ຖານຂໍ້ມູນໃໝ່ — Model App Hotel');
    console.log('==============================================================');
    console.log('ໃຫ້ກະກຽມຂໍ້ມູນຈາກ Firebase Console -> Project Settings -> Your apps (Web):\n');

    const ask = async (label, defaultVal = '', required = true) => {
      const suffix = defaultVal ? ` [ຄ່າເດີມ: ${defaultVal}]` : '';
      while (true) {
        const ans = (await rl.question(`${label}${suffix}: `)).trim();
        const finalVal = ans || defaultVal;
        if (!required || finalVal) return finalVal;
        console.log('  * ກະລຸນາປ້ອນຂໍ້ມູນນີ້ກ່ອນ (ຫ້າມວ່າງ)');
      }
    };

    const projectId = await ask(
      '1. Project ID (ເຊັ່ນ: model-apps-all-hotel)',
      forcedProjectId || current.projectId || 'model-apps-all-hotel'
    );
    const apiKey = await ask(
      '2. Web API Key (apiKey)',
      sameProjectAsCurrent ? current.apiKey || '' : ''
    );
    const appId = await ask(
      '3. App ID (appId)',
      sameProjectAsCurrent ? current.appId || '' : ''
    );
    const messagingSenderId = await ask(
      '4. Messaging Sender ID (messagingSenderId)',
      sameProjectAsCurrent ? current.messagingSenderId || '124437418770' : '124437418770'
    );
    const authDomain = await ask(
      '5. Auth Domain (authDomain)',
      `${projectId}.firebaseapp.com`
    );
    const storageBucket = await ask(
      '6. Storage Bucket (storageBucket)',
      `${projectId}.firebasestorage.app`
    );
    const firestoreDatabaseId = await ask(
      '7. Firestore Database ID (ຖ້າໃຊ້ຖານຫຼັກໃຫ້ໃສ່ (default))',
      '(default)'
    );
    const ownerEmail = await ask(
      '8. ອີເມວເຈົ້າຂອງຫຼັກ / Owner Gmail',
      'designingwebappsalls@gmail.com'
    );

    console.log('\n--------------------------------------------------------------');
    console.log('ສະຫຼຸບຂໍ້ມູນທີ່ຈະຕິດຕັ້ງ:');
    console.log(`  - Project ID          : ${projectId}`);
    console.log(`  - Database ID         : ${firestoreDatabaseId}`);
    console.log(`  - Auth Domain         : ${authDomain}`);
    console.log(`  - Owner Gmail         : ${ownerEmail}`);
    console.log('--------------------------------------------------------------');

    const confirm = (await rl.question('ຢືນຢັນຕິດຕັ້ງ ແລະ ອັບເດດຄ່າຕັ້ງຄ່າ? (y/n) [y]: ')).trim().toLowerCase();
    if (confirm && confirm !== 'y' && confirm !== 'yes') {
      console.log('ຍົກເລີກການຕິດຕັ້ງແລ້ວ.');
      process.exit(1);
    }

    const nextConfig = {
      projectId,
      appId,
      apiKey,
      authDomain,
      firestoreDatabaseId,
      storageBucket,
      messagingSenderId,
      measurementId: '',
      oAuthClientId: '',
      recaptchaSiteKey: '',
    };

    fs.writeFileSync(configPath, JSON.stringify(nextConfig, null, 2) + '\n', 'utf8');
    console.log('✔ ບັນທຶກ firebase-applet-config.json ສຳເລັດ');

    let savedFirestoreSection = { rules: 'firestore.rules' };
    if (fs.existsSync(firebaseJsonPath)) {
      const fbJson = JSON.parse(fs.readFileSync(firebaseJsonPath, 'utf8'));
      fbJson.firestore = fbJson.firestore || {};
      fbJson.firestore.rules = 'firestore.rules';
      if (firestoreDatabaseId && firestoreDatabaseId !== '(default)') {
        fbJson.firestore.database = firestoreDatabaseId;
      } else {
        delete fbJson.firestore.database;
      }
      savedFirestoreSection = { ...fbJson.firestore };
      fs.writeFileSync(firebaseJsonPath, JSON.stringify(fbJson, null, 2) + '\n', 'utf8');
      console.log('✔ ອັບເດດ firebase.json ສຳເລັດ');
    }

    const cleanEmail = ownerEmail.trim().toLowerCase();
    if (cleanEmail && fs.existsSync(hotelTypesPath)) {
      const typesContent = fs.readFileSync(hotelTypesPath, 'utf8');
      const updatedTypes = typesContent.replace(
        /export const BOOTSTRAPPED_ADMIN_EMAIL = '[^']*';/,
        `export const BOOTSTRAPPED_ADMIN_EMAIL = '${cleanEmail.replace(/'/g, '')}';`
      );
      fs.writeFileSync(hotelTypesPath, updatedTypes, 'utf8');
      console.log('✔ ອັບເດດອີເມວ Owner ໃນ src/types/hotel.ts ສຳເລັດ');
    }

    if (cleanEmail && fs.existsSync(rulesPath)) {
      const rulesContent = fs.readFileSync(rulesPath, 'utf8');
      const updatedRules = rulesContent.replace(
        /request\.auth\.token\.email(?:\.lower\(\))? == '[^']*'/,
        `request.auth.token.email.lower() == '${cleanEmail.replace(/'/g, '')}'`
      );
      fs.writeFileSync(rulesPath, updatedRules, 'utf8');
      console.log('✔ ອັບເດດອີເມວ Owner ໃນ firestore.rules ສຳເລັດ');
    }

    saveHotelProfile(projectId, nextConfig, savedFirestoreSection, cleanEmail || 'designingwebappsalls@gmail.com');

    if (!skipBuildPrompt) {
      const runBuild = (await rl.question('\nຕ້ອງການ Build ແອບ (npm run build) ດຽວນີ້ເລີຍບໍ? (y/n) [y]: '))
        .trim()
        .toLowerCase();
      if (!runBuild || runBuild === 'y' || runBuild === 'yes') {
        console.log('ກຳລັງ Build ແອບ...');
        execSync('npm run build', { stdio: 'inherit', cwd: rootDir });
        console.log('✔ Build ສຳເລັດ (ຟາຍພ້ອມໃຊ້ຢູ່ໃນໂຟລເດີ dist/)');
      }

      console.log('\nຂັ້ນຕອນສຸດທ້າຍເພື່ອເປີດ Publish ເທິງ Firebase ໃໝ່:');
      console.log('  1. ເຂົ້າ Firebase Console -> Authentication -> Sign-in method -> ເປີດໃຊ້ Google');
      console.log(`  2. ລັນຄຳສັ່ງ: npx firebase-tools login`);
      console.log(`  3. ລັນຄຳສັ່ງ: npx firebase-tools use ${projectId}`);
      console.log(`  4. ລັນຄຳສັ່ງ: npx firebase-tools deploy`);
      console.log('\nຫຼັງຈາກນັ້ນທ່ານຈະໄດ້ລິ້ງ https://' + projectId + '.web.app ເປີດໃຊ້ງານທັນທີ!\n');
    }
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error('ເກີດຂໍ້ຜິດພາດ:', err);
  process.exit(1);
});
