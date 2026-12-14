import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const isFirebaseConfigIncomplete =
  !String(firebaseConfig.apiKey || '').trim() || !String(firebaseConfig.appId || '').trim();

const safeRuntimeConfig = isFirebaseConfigIncomplete
  ? {
      ...firebaseConfig,
      apiKey: 'AIzaSyPendingModelAppHotelWebConfig000000',
      appId: '1:124437418770:web:0000000000000000000000',
    }
  : firebaseConfig;

const app = initializeApp(safeRuntimeConfig);

function createPersistentDb(): Firestore {
  const dbId =
    firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
      ? firebaseConfig.firestoreDatabaseId
      : undefined;
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      dbId
    );
  } catch {
    return dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
}

export const db = createPersistentDb();
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithGoogleRedirect(): Promise<void> {
  await signInWithRedirect(auth, googleProvider);
}

export async function resolveGoogleRedirectResult(): Promise<User | null> {
  const result = await getRedirectResult(auth);
  return result?.user ?? null;
}

export async function deployFirestoreRulesFromBrowser(
  projectId: string,
  rulesContent: string,
  databaseId?: string
): Promise<{ rulesetName: string; releaseName: string; deployedByEmail: string }> {
  const rulesProvider = new GoogleAuthProvider();
  rulesProvider.addScope('https://www.googleapis.com/auth/firebase');
  rulesProvider.addScope('https://www.googleapis.com/auth/cloud-platform');
  rulesProvider.setCustomParameters({
    prompt: 'select_account consent',
    ...(auth.currentUser?.email ? { login_hint: auth.currentUser.email } : {}),
  });

  const result = await signInWithPopup(auth, rulesProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  if (!accessToken) {
    throw new Error(
      'ບໍ່ໄດ້ຮັບສິດ OAuth Access Token ຈາກ Google — ກະລຸນາອະນຸຍາດສິດ Firebase ໃນໜ້າຕ່າງ Google ແລ້ວລອງໃໝ່.'
    );
  }

  const cleanProject = projectId.trim();
  const baseUrl = `https://firebaserules.googleapis.com/v1/projects/${encodeURIComponent(cleanProject)}`;
  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  // 1. Create immutable ruleset from firestore.rules content
  const rulesetRes = await fetch(`${baseUrl}/rulesets`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      source: {
        files: [{ name: 'firestore.rules', content: rulesContent }],
      },
    }),
  });

  const rulesetJson = (await rulesetRes.json().catch(() => ({}))) as {
    name?: string;
    error?: { message?: string; status?: string };
  };

  if (!rulesetRes.ok || !rulesetJson.name) {
    const apiMsg = rulesetJson.error?.message || `HTTP ${rulesetRes.status}`;
    if (rulesetRes.status === 403) {
      throw new Error(
        `ບັນຊີ (${result.user.email || ''}) ຍັງບໍ່ມີສິດແກ້ໄຂໂຄງການ ${cleanProject} (${apiMsg}) — ກະລຸນາເລືອກບັນຊີເຈົ້າຂອງໂຄງການ (designingwebappsalls@gmail.com).`
      );
    }
    throw new Error(`ສ້າງ Ruleset ບໍ່ສຳເລັດ: ${apiMsg}`);
  }

  const rulesetName = rulesetJson.name;
  const cleanDb = (databaseId || '').trim();
  const releaseId =
    cleanDb && cleanDb !== '(default)' ? `cloud.firestore/${cleanDb}` : 'cloud.firestore';
  const fullReleaseName = `projects/${cleanProject}/releases/${releaseId}`;

  // 2. Patch existing Firestore release, or create it if brand new
  const patchRes = await fetch(`${baseUrl}/releases/${releaseId}`, {
    method: 'PATCH',
    headers: authHeaders,
    body: JSON.stringify({
      release: {
        name: fullReleaseName,
        rulesetName,
      },
    }),
  });

  if (patchRes.ok) {
    return {
      rulesetName,
      releaseName: fullReleaseName,
      deployedByEmail: result.user.email || '',
    };
  }

  if (patchRes.status === 404) {
    const createRes = await fetch(`${baseUrl}/releases`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        name: fullReleaseName,
        rulesetName,
      }),
    });
    const createJson = (await createRes.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    if (!createRes.ok) {
      throw new Error(
        `ເປີດນຳໃຊ້ Release ບໍ່ສຳເລັດ: ${createJson.error?.message || `HTTP ${createRes.status}`}`
      );
    }
    return {
      rulesetName,
      releaseName: fullReleaseName,
      deployedByEmail: result.user.email || '',
    };
  }

  const patchJson = (await patchRes.json().catch(() => ({}))) as {
    error?: { message?: string };
  };
  throw new Error(
    `ອັບເດດ Release ບໍ່ສຳເລັດ: ${patchJson.error?.message || `HTTP ${patchRes.status}`}`
  );
}

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/popup-blocked') {
    return 'ບຣາວເຊີບລັອກໜ້າຕ່າງ Pop-up ເຂົ້າສູ່ລະບົບ Google — ກະລຸນາອະນຸຍາດ Pop-up ໃນບຣາວເຊີ ຫຼື ໃຊ້ປຸ່ມ "ເຂົ້າສູ່ລະບົບແບບປ່ຽນໜ້າ" ດ້ານລຸ່ມ.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'ທ່ານປິດໜ້າຕ່າງ Google ກ່ອນເຂົ້າສູ່ລະບົບສຳເລັດ — ກະລຸນາກົດເຂົ້າສູ່ລະບົບອີກຄັ້ງ.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'ມີການກົດເປີດໜ້າຕ່າງເຂົ້າສູ່ລະບົບຊ້ຳ — ກະລຸນາລໍຖ້າແລ້ວກົດໃໝ່ອີກຄັ້ງ.';
  }
  if (code === 'auth/unauthorized-domain') {
    return `ໂດເມນ (${host}) ຍັງບໍ່ໄດ້ຮັບອະນຸຍາດໃນ Firebase Authentication (Authorized domains) — ກະລຸນາເພີ່ມໂດເມນນີ້ໃນ Firebase Console ຫຼື ເປີດຜ່ານລິ້ງຫຼັກ.`;
  }
  if (code === 'auth/operation-not-supported-in-this-environment') {
    return 'ອຸປະກອນ ຫຼື ໜ້າຈໍນີ້ບໍ່ຮອງຮັບ Pop-up — ກະລຸນາເປີດໃນ Chrome / Safari ໂດຍກົງ.';
  }
  if (code === 'auth/network-request-failed') {
    return 'ການເຊື່ອມຕໍ່ອິນເຕີເນັດຂັດຂ້ອງ — ກະລຸນາກວດສອບອິນເຕີເນັດແລ້ວລອງໃໝ່.';
  }
  return msg || 'ບໍ່ສາມາດເຂົ້າສູ່ລະບົບດ້ວຍ Google ໄດ້. ກະລຸນາລອງໃໝ່.';
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (!isFirebaseConfigIncomplete) {
  void testConnection();
}
