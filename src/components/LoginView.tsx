import { useState } from 'react';
import { Building2, Clock, Globe, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import { isFirebaseConfigIncomplete } from '../lib/firebase';
import { OnlineBookingView } from './OnlineBookingView';

interface LoginViewProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  authError: string | null;
  pendingUser?: User | null;
  onSignOut?: () => Promise<void>;
}

const LOBBY_IMAGE = '/src/assets/images/hotel_lobby_hero_1795515484333.jpg';
const SUITE_IMAGE = '/src/assets/images/hotel_suite_preview_1795515485368.jpg';

export function LoginView({
  onSignIn,
  signingIn,
  authError,
  pendingUser,
  onSignOut,
}: LoginViewProps) {
  const [heroError, setHeroError] = useState(false);
  const [suiteError, setSuiteError] = useState(false);
  const [showGuestPortal, setShowGuestPortal] = useState(true);

  if (pendingUser && showGuestPortal) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-600 to-emerald-600 flex items-center justify-center shadow-xs shrink-0">
              <Building2 className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate">Model App Hotel</div>
              <div className="text-[11px] text-slate-500 truncate">{pendingUser.email}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGuestPortal(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span>ສະຖານະສິດພະນັກງານ</span>
            </button>
            {onSignOut && (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ອອກຈາກລະບົບ</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          <OnlineBookingView user={pendingUser} />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Column: Architectural Visual Showcase */}
      <div className="relative lg:w-7/12 min-h-[320px] lg:min-h-screen bg-slate-900 overflow-hidden flex flex-col justify-between p-8 lg:p-14">
        {!heroError ? (
          <img
            src={LOBBY_IMAGE}
            alt="Model App Hotel Lobby"
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-800 to-teal-950" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/35"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center gap-3 text-white">
          <div className="w-10 h-10 rounded-lg bg-white/15 backdrop-blur-sm border border-white/20 flex items-center justify-center">
            <Building2 className="w-5 h-5 text-amber-300" />
          </div>
          <span className="text-lg font-semibold tracking-tight whitespace-nowrap">
            Model App Hotel
          </span>
        </div>

        <div className="relative z-10 max-w-xl mt-12 lg:mt-0">
          <p className="text-xs font-medium text-amber-200/90 tracking-wide mb-3">
            ລະບົບບໍລິຫານຈັດການໂຮງແຮມ &amp; ບັນຊີຄົບວົງຈອນ
          </p>
          <h1 className="text-3xl lg:text-4xl font-semibold text-white leading-tight [text-wrap:balance] mb-4">
            ການຄຸ້ມຄອງຫ້ອງພັກ 5 ຊັ້ນ ແລະ ລາຍງານການເງິນແບບຄົບວົງຈອນ
          </h1>
          <p className="text-sm lg:text-base text-slate-200 leading-relaxed mb-8">
            ຕິດຕາມສະຖານະຫ້ອງພັກທຸກຊັ້ນແບບ Real-time, ຈັດການການຈອງ Check-In / Check-Out, ບັນທຶກລາຍຮັບ-ລາຍຈ່າຍ ພ້ອມສະຫຼຸບລາຍວັນ ລາຍເດືອນ ແລະ ລາຍປີ ຢູ່ໃນບ່ອນດຽວ.
          </p>

          <div className="grid grid-cols-3 gap-4 border-t border-white/15 pt-6 text-white">
            <div>
              <div className="text-xl font-semibold font-mono tabular-nums">5+ ຊັ້ນ</div>
              <div className="text-xs text-slate-300 mt-1">ເພີ່ມຊັ້ນ ແລະ ຫ້ອງໄດ້ອິດສະຫຼະ</div>
            </div>
            <div>
              <div className="text-xl font-semibold font-mono tabular-nums">3 ໄລຍະ</div>
              <div className="text-xs text-slate-300 mt-1">ສະຫຼຸບລາຍວັນ · ເດືອນ · ປີ</div>
            </div>
            <div>
              <div className="text-xl font-semibold font-mono tabular-nums">Cloud</div>
              <div className="text-xs text-slate-300 mt-1">ເກັບຂໍ້ມູນປອດໄພໃນ Firebase</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Gmail Sign-In or Pending Authorization */}
      <div className="lg:w-5/12 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white">
        <div className="w-full max-w-md">
          {!suiteError && (
            <div className="mb-8 rounded-xl overflow-hidden border border-slate-200 aspect-[16/9] bg-slate-100">
              <img
                src={SUITE_IMAGE}
                alt="Model App Hotel Executive Suite"
                referrerPolicy="no-referrer"
                onError={() => setSuiteError(true)}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {pendingUser ? (
            <div className="border border-slate-200 rounded-xl p-6 bg-slate-50 space-y-4">
              <div className="flex items-center gap-3 text-amber-700">
                <Clock className="w-5 h-5 shrink-0" />
                <h2 className="text-lg font-semibold text-slate-900">
                  ລໍຖ້າການອະນຸມັດສິດພະນັກງານ
                </h2>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                ບັນຊີ Gmail ຂອງທ່ານໄດ້ເຂົ້າສູ່ລະບົບສຳເລັດແລ້ວ. ທ່ານສາມາດໃຊ້ລະບົບຈອງຫ້ອງພັກອອນລາຍໄດ້ທັນທີ ຫຼື ຕິດຕໍ່ຜູ້ບໍລິຫານເພື່ອຂໍສິດພະນັກງານ.
              </p>
              <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">ອີເມວ:</span>
                  <span className="font-mono text-slate-900 truncate">{pendingUser.email}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">ລະຫັດຜູ້ໃຊ້ (UID):</span>
                  <span className="font-mono text-slate-700 truncate">{pendingUser.uid}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuestPortal(true)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white text-sm font-semibold rounded-lg hover:from-fuchsia-800 hover:to-purple-800 transition-colors cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                <span>ເປີດໜ້າຈອງຫ້ອງອອນລາຍ</span>
              </button>
              {onSignOut && (
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-300 bg-white text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>ອອກຈາກລະບົບ / ປ່ຽນບັນຊີ Gmail</span>
                </button>
              )}
            </div>
          ) : (
            <div>
              <h2 className="text-2xl font-semibold text-slate-900 tracking-tight mb-2">
                ເຂົ້າສູ່ລະບົບຜູ້ບໍລິຫານ &amp; ຈອງຫ້ອງອອນລາຍ
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed mb-6">
                ກະລຸນາເຂົ້າສູ່ລະບົບດ້ວຍບັນຊີ Gmail ເພື່ອບໍລິຫານຈັດການໂຮງແຮມ ຫຼື ຈອງຫ້ອງພັກອອນລາຍຂອງ Model App Hotel.
              </p>

              {isFirebaseConfigIncomplete && (
                <div className="mb-5 p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 leading-relaxed space-y-1">
                  <div className="font-bold">
                    ຍ້າຍໄປໂຄງການ model-apps-all-hotel (designingwebappsalls@gmail.com) ແລ້ວ — ລໍຖ້າຄ່າ apiKey &amp; appId
                  </div>
                  <div>
                    ກະລຸນາໃສ່ <code className="font-mono">apiKey</code> ແລະ <code className="font-mono">appId</code> ຈາກ Firebase Console (Project Settings ➔ Your apps Web) ຫຼື ດັບເບີ້ນຄລິກ <code className="font-mono">Install-Model-App-Hotel.bat</code> ເພື່ອເຊື່ອມຕໍ່ຖານຂໍ້ມູນສົມບູນ.
                  </div>
                </div>
              )}

              {authError && (
                <div className="mb-5 p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-relaxed">
                  {authError}
                </div>
              )}

              <button
                type="button"
                disabled={signingIn || isFirebaseConfigIncomplete}
                onClick={() => void onSignIn()}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3 bg-teal-700 text-white text-sm font-medium rounded-lg hover:bg-teal-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>{signingIn ? 'ກຳລັງເຂົ້າສູ່ລະບົບ...' : 'ເຂົ້າສູ່ລະບົບດ້ວຍ Google (Gmail)'}</span>
              </button>

              <div className="mt-6 pt-5 border-t border-slate-200 flex items-start gap-2.5 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>
                  ຂໍ້ມູນທັງໝົດຖືກເຂົ້າລະຫັດ ແລະ ເກັບຮັກສາໄວ້ໃນ Google Firebase ຢ່າງປອດໄພ ພ້ອມລະບົບກວດສອບສິດການເຂົ້າເຖິງ.
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
