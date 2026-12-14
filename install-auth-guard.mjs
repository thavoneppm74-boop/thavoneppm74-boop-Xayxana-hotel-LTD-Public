#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_KEYLEN = 32;
const PBKDF2_DIGEST = 'sha256';
const SESSION_TOKEN_TTL_MS = 10 * 60 * 1000;

function getInstallLockPath(rootDir) {
  return path.join(rootDir, 'src', 'lib', 'installLockConfig.json');
}

export function readInstallLockConfig(rootDir) {
  const lockPath = getInstallLockPath(rootDir);
  try {
    const parsed = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    return {
      enabled: Boolean(parsed?.enabled),
      installCodeHash: typeof parsed?.installCodeHash === 'string' ? parsed.installCodeHash.trim() : '',
      installCodeSalt: typeof parsed?.installCodeSalt === 'string' ? parsed.installCodeSalt.trim() : '',
      authorizedProjectId:
        typeof parsed?.authorizedProjectId === 'string' ? parsed.authorizedProjectId.trim() : '',
    };
  } catch {
    return {
      enabled: false,
      installCodeHash: '',
      installCodeSalt: '',
      authorizedProjectId: '',
    };
  }
}

export function writeInstallLockConfig(rootDir, config) {
  const lockPath = getInstallLockPath(rootDir);
  const payload = {
    enabled: Boolean(config.enabled),
    installCodeHash: String(config.installCodeHash || ''),
    installCodeSalt: String(config.installCodeSalt || ''),
    authorizedProjectId: String(config.authorizedProjectId || ''),
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  fs.writeFileSync(lockPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return payload;
}

export function hashSecretPBKDF2(secret, saltHex) {
  return crypto
    .pbkdf2Sync(String(secret), String(saltHex), PBKDF2_ITERATIONS, PBKDF2_KEYLEN, PBKDF2_DIGEST)
    .toString('hex');
}

export function verifySecretPBKDF2(secret, saltHex, expectedHashHex) {
  if (!secret || !saltHex || !expectedHashHex) return false;
  if (!/^[0-9a-f]+$/i.test(expectedHashHex) || expectedHashHex.length !== PBKDF2_KEYLEN * 2) {
    return false;
  }
  const computedHex = hashSecretPBKDF2(secret, saltHex);
  const a = Buffer.from(computedHex, 'hex');
  const b = Buffer.from(expectedHashHex, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function buildSessionToken(lockCfg, issuedAtMs, parentPid) {
  const mac = crypto
    .createHmac('sha256', `${lockCfg.installCodeHash}:${lockCfg.installCodeSalt}`)
    .update(`${issuedAtMs}:${parentPid}`)
    .digest('hex');
  return `${issuedAtMs}.${parentPid}.${mac}`;
}

function verifySessionToken(lockCfg, token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [tsRaw, pidRaw, macHex] = parts;
  const ts = Number(tsRaw);
  const pid = Number(pidRaw);
  if (!Number.isFinite(ts) || !Number.isFinite(pid)) return false;
  if (Math.abs(Date.now() - ts) > SESSION_TOKEN_TTL_MS) return false;
  if (pid !== process.ppid) return false;
  const expected = buildSessionToken(lockCfg, ts, pid).split('.')[2];
  if (!/^[0-9a-f]+$/i.test(macHex) || macHex.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(macHex, 'hex'), Buffer.from(expected, 'hex'));
}

async function promptLine(label) {
  const rl = readline.createInterface({ input, output });
  try {
    return (await rl.question(label)).trim();
  } finally {
    rl.close();
  }
}

async function promptMaskedSecret(label) {
  if (!input.isTTY || typeof input.setRawMode !== 'function') {
    return promptLine(label);
  }

  return new Promise((resolve, reject) => {
    output.write(label);
    const wasRaw = input.isRaw;
    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');

    let value = '';
    const cleanup = () => {
      input.removeListener('data', onData);
      input.setRawMode(Boolean(wasRaw));
      input.pause();
    };

    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          cleanup();
          output.write('\n');
          reject(new Error('ຍົກເລີກໂດຍຜູ້ໃຊ້'));
          return;
        }
        if (ch === '\r' || ch === '\n') {
          cleanup();
          output.write('\n');
          resolve(value.trim());
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            output.write('\b \b');
          }
          continue;
        }
        if (ch >= ' ') {
          value += ch;
          output.write('*');
        }
      }
    };

    input.on('data', onData);
  });
}

async function configureNewInstallLock(rootDir, projectId) {
  console.log('\n--------------------------------------------------------------');
  console.log('  ຕັ້ງລະຫັດລັບອະນຸຍາດຕິດຕັ້ງແອັບ (ປ້ອງກັນການລັກຕິດຕັ້ງເອງ)');
  console.log('  * ລະບົບຈະເກັບສະເພາະຄ່າເຂົ້າລະຫັດ (PBKDF2-SHA256) ບໍ່ເກັບລະຫັດຈິງ');
  console.log('--------------------------------------------------------------');

  while (true) {
    const code1 = await promptMaskedSecret('ປ້ອນລະຫັດລັບອະນຸຍາດຕິດຕັ້ງໃໝ່ (ຢ່າງໜ້ອຍ 4 ຕົວ): ');
    if (code1.length < 4) {
      console.log('  ⚠ ລະຫັດຕ້ອງມີຢ່າງໜ້ອຍ 4 ຕົວອັກສອນ ຫຼື ຕົວເລກ.');
      continue;
    }
    const code2 = await promptMaskedSecret('ຢືນຢັນລະຫັດລັບອະນຸຍາດຕິດຕັ້ງອີກຄັ້ງ: ');
    if (code1 !== code2) {
      console.log('  ⚠ ລະຫັດທັງ 2 ຊ່ອງບໍ່ຕົງກັນ ກະລຸນາປ້ອນໃໝ່.');
      continue;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashSecretPBKDF2(code1, salt);
    const saved = writeInstallLockConfig(rootDir, {
      enabled: true,
      installCodeHash: hash,
      installCodeSalt: salt,
      authorizedProjectId: projectId || '',
    });
    console.log('✔ ບັນທຶກລະຫັດລັບອະນຸຍາດຕິດຕັ້ງສຳເລັດ (src/lib/installLockConfig.json)');
    console.log('  ຕໍ່ໄປນີ້ ໃຜທີ່ເອົາຟາຍໄປຕິດຕັ້ງເອງໂດຍບໍ່ມີລະຫັດນີ້ ຈະບໍ່ສາມາດຕິດຕັ້ງ ຫຼື ເປີດແອັບໄດ້.\n');
    return saved;
  }
}

/**
 * Verifies the creator's Install Authorization Code before running installer/setup scripts.
 * Returns `{ sessionToken }` so a parent installer can authorize child `setup-new-database.mjs`
 * without asking the creator to type the code twice.
 */
export async function verifyCreatorInstallAuthorization(rootDir, options = {}) {
  const { projectId = '', forceSetup = false } = options;
  let lockCfg = readInstallLockConfig(rootDir);
  const hasLock = Boolean(lockCfg.enabled && lockCfg.installCodeHash && lockCfg.installCodeSalt);

  // If child process received a valid short-lived HMAC session token from parent installer
  if (hasLock && !forceSetup && verifySessionToken(lockCfg, process.env.INSTALL_AUTH_SESSION_TOKEN)) {
    return {
      authorized: true,
      sessionToken: process.env.INSTALL_AUTH_SESSION_TOKEN,
    };
  }

  if (hasLock) {
    console.log('\n==============================================================');
    console.log('  🔐 ລະບົບປ້ອງກັນການລັກຕິດຕັ້ງ (Creator Install Authorization)');
    console.log('==============================================================');

    const envCode = (process.env.INSTALL_AUTH_CODE || '').trim();
    if (envCode) {
      if (!verifySecretPBKDF2(envCode, lockCfg.installCodeSalt, lockCfg.installCodeHash)) {
        throw new Error('ລະຫັດອະນຸຍາດຕິດຕັ້ງ (INSTALL_AUTH_CODE) ບໍ່ຖືກຕ້ອງ! ບໍ່ອະນຸຍາດໃຫ້ຕິດຕັ້ງ.');
      }
      console.log('✔ ຢືນຢັນລະຫັດລັບຜູ້ສ້າງສຳເລັດ — ອະນຸຍາດໃຫ້ຕິດຕັ້ງໄດ້');
    } else {
      let verified = false;
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        const entered = await promptMaskedSecret(
          `ປ້ອນລະຫັດລັບອະນຸຍາດຕິດຕັ້ງແອັບຈາກຜູ້ສ້າງ (ຄັ້ງທີ ${attempt}/3): `
        );
        if (verifySecretPBKDF2(entered, lockCfg.installCodeSalt, lockCfg.installCodeHash)) {
          verified = true;
          break;
        }
        console.log('  ❌ ລະຫັດບໍ່ຖືກຕ້ອງ!');
      }
      if (!verified) {
        throw new Error(
          'ລະຫັດອະນຸຍາດຕິດຕັ້ງບໍ່ຖືກຕ້ອງຄົບ 3 ຄັ້ງ! ຍົກເລີກການຕິດຕັ້ງເພື່ອປ້ອງກັນການລັກຕິດຕັ້ງແອັບ.'
        );
      }
      console.log('✔ ຢືນຢັນລະຫັດລັບຜູ້ສ້າງສຳເລັດ — ອະນຸຍາດໃຫ້ຕິດຕັ້ງໄດ້\n');
    }

    if (forceSetup) {
      lockCfg = await configureNewInstallLock(rootDir, projectId || lockCfg.authorizedProjectId);
    } else if (projectId && lockCfg.authorizedProjectId && projectId !== lockCfg.authorizedProjectId) {
      console.log(
        `ℹ ກຳລັງຕິດຕັ້ງໃສ່ໂຄງການໃໝ່ "${projectId}" (ຄ່າເດີມ: "${lockCfg.authorizedProjectId}") — ອັບເດດສິດໂຄງການແລ້ວ.`
      );
      lockCfg = writeInstallLockConfig(rootDir, {
        ...lockCfg,
        authorizedProjectId: projectId,
      });
    }

    return {
      authorized: true,
      sessionToken: buildSessionToken(lockCfg, Date.now(), process.pid),
    };
  }

  // Not locked yet: allow creator to set an Install Authorization Code if requested or offered interactively
  if (forceSetup) {
    lockCfg = await configureNewInstallLock(rootDir, projectId);
    return {
      authorized: true,
      sessionToken: buildSessionToken(lockCfg, Date.now(), process.pid),
    };
  }

  if (input.isTTY && !process.env.INSTALL_SKIP_LOCK_PROMPT) {
    console.log('\nℹ ຍັງບໍ່ທັນໄດ້ເປີດ "ລະຫັດລັບອະນຸຍາດຕິດຕັ້ງແອັບ" (ປ້ອງກັນຄົນລັກຟາຍໄປຕິດຕັ້ງເອງ).');
    const wantLock = (
      await promptLine('  ຕ້ອງການຕັ້ງລະຫັດລັບອະນຸຍາດຕິດຕັ້ງດຽວນີ້ບໍ? (y/n) [n]: ')
    ).toLowerCase();
    if (wantLock === 'y' || wantLock === 'yes') {
      lockCfg = await configureNewInstallLock(rootDir, projectId);
      return {
        authorized: true,
        sessionToken: buildSessionToken(lockCfg, Date.now(), process.pid),
      };
    }
  }

  return { authorized: true, sessionToken: '' };
}
