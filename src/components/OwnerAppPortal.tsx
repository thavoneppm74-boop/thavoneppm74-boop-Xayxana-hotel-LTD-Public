import { useState } from 'react';
import { type User } from 'firebase/auth';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Globe,
  LayoutDashboard,
  LogIn,
  Share2,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { UserRole } from '../types/hotel';

interface OwnerAppPortalProps {
  hotelName: string;
  hotelAddress?: string;
  user: User | null;
  userRole: UserRole;
  isAuthorized: boolean;
  signingIn: boolean;
  authError: string | null;
  onSignIn: () => Promise<boolean>;
  onSignInRedirect: () => Promise<void>;
  onEnterManagement: () => void;
  onOpenPublicWebsite: () => void;
}

export function OwnerAppPortal({
  hotelName,
  hotelAddress,
  user,
  isAuthorized,
  signingIn,
  authError,
  onSignIn,
  onSignInRedirect,
  onEnterManagement,
  onOpenPublicWebsite,
}: OwnerAppPortalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installDoneNotice, setInstallDoneNotice] = useState(false);

  async function handleInstallClick() {
    const ok = await install();
    if (ok) {
      setInstallDoneNotice(true);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-950 via-emerald-950 to-slate-950 flex flex-col items-center justify-center p-4 sm:p-6 text-slate-900">
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-teal-100 overflow-hidden">
        {/* Top Hotel Brand Banner */}
        <div className="bg-gradient-to-r from-teal-800 via-emerald-800 to-teal-900 px-6 py-6 text-white">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-white/10 ring-2 ring-amber-300/70 shadow-lg overflow-hidden shrink-0 flex items-center justify-center">
              <img
                src="/pwa-192x192.png?v=2"
                alt={hotelName}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-300 uppercase tracking-wider">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>ສຳລັບເຈົ້າຂອງ &amp; ຜູ້ບໍລິຫານ</span>
              </div>
              <h1 className="text-xl font-bold tracking-tight text-white mt-0.5 truncate">
                {hotelName}
              </h1>
              {hotelAddress && (
                <p className="text-[11px] text-teal-100/90 mt-0.5 line-clamp-1">
                  {hotelAddress}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          <div className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50/80 via-white to-emerald-50/70 p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  ເພີ່ມໄອຄອນແອບ ({hotelName}) ລົງໜ້າຈໍມືຖື / ແທັບເລັດ
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  ຕິດຕັ້ງເປັນແອບພ້ອມໂລໂກ້ໂຮງແຮມເທິງໜ້າຈໍຫຼັກ ເພື່ອກົດເຂົ້າຕິດຕາມລາຍຮັບ-ລາຍຈ່າຍ, ຫ້ອງພັກ ແລະ ການຈອງອອນລາຍໄດ້ທັນທີ.
                </p>
              </div>
            </div>

            {isInstalled || installDoneNotice ? (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>ແອບພ້ອມໃຊ້ງານເທິງໜ້າຈໍອຸປະກອນຂອງທ່ານແລ້ວ!</span>
              </div>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={() => void handleInstallClick()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 text-white text-sm font-bold hover:from-emerald-700 hover:to-teal-800 shadow-sm cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>ເພີ່ມໄອຄອນແອບລົງໜ້າຈໍ (ຕິດຕັ້ງທັນທີ)</span>
              </button>
            ) : isIOS ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 space-y-2 text-xs text-slate-800">
                <div className="font-bold text-amber-950 flex items-center gap-1.5">
                  <Share2 className="w-3.5 h-3.5 text-amber-700" />
                  <span>ວິທີເພີ່ມໄອຄອນລົງໜ້າຈໍ iPhone / iPad (Safari):</span>
                </div>
                <ol className="list-decimal pl-5 space-y-1 text-slate-700 leading-relaxed">
                  <li>
                    ກົດປຸ່ມ <strong>Share (ແບ່ງປັນ / ໄອຄອນສີ່ຫຼ່ຽມລູກສອນຂຶ້ນ)</strong> ຢູ່ແຖບ Safari
                  </li>
                  <li>
                    ເລື່ອນລົງແລ້ວກົດ <strong>Add to Home Screen (ເພີ່ມໄປຍັງໜ້າຈໍໂຮມ)</strong>
                  </li>
                  <li>
                    ກົດ <strong>Add (ເພີ່ມ)</strong> — ໄອຄອນໂລໂກ້ໂຮງແຮມຈະປາກົດເທິງໜ້າຈໍທັນທີ
                  </li>
                </ol>
              </div>
            ) : (
              <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3.5 space-y-1.5 text-xs text-slate-700">
                <div className="font-bold text-sky-950">
                  ວິທີເພີ່ມໄອຄອນລົງໜ້າຈໍ (Chrome / Android / Tablet):
                </div>
                <p className="leading-relaxed">
                  ກົດປຸ່ມ <strong>ເມນູ (⋮)</strong> ມຸມຂວາເທິງຂອງ Browser ແລ້ວເລືອກ{' '}
                  <strong>Add to Home screen (ເພີ່ມໃສ່ໜ້າຈໍຫຼັກ)</strong> ຫຼື{' '}
                  <strong>Install app (ຕິດຕັ້ງແອບ)</strong>.
                </p>
              </div>
            )}
          </div>

          {authError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              {authError}
            </div>
          )}

          {/* Account / System Entry */}
          <div className="space-y-2.5">
            {isAuthorized ? (
              <button
                type="button"
                onClick={onEnterManagement}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 text-white text-sm font-bold hover:from-teal-800 hover:to-emerald-800 shadow-sm cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>ເຂົ້າລະບົບຕິດຕາມ &amp; ບໍລິຫານໂຮງແຮມ</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : user ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-700" />
                  <span>ບັນຊີ {user.email} ລໍຖ້າ Admin ອະນຸມັດສິດ</span>
                </div>
                <p className="text-amber-800">
                  ກະລຸນາແຈ້ງ Admin ຫຼື ເຈົ້າຂອງໂຮງແຮມໃຫ້ອະນຸມັດອີເມວນີ້ໃນໜ້າ ຕັ້ງຄ່າ &amp; ພະນັກງານ.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void onSignIn()}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-teal-800 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" />
                  <span>
                    {signingIn
                      ? 'ກຳລັງເຂົ້າສູ່ລະບົບ...'
                      : 'ເຂົ້າສູ່ລະບົບດ້ວຍ Google (ເຈົ້າຂອງ / ຜູ້ບໍລິຫານ)'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void onSignInRedirect()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>ເຂົ້າສູ່ລະບົບແບບ Redirect (ຫາກ Popup ຖືກບລັອກ)</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenPublicWebsite}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-stone-200 bg-stone-50 text-slate-700 text-xs font-semibold hover:bg-stone-100 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-teal-700" />
              <span>ເບິ່ງໜ້າເວັບສາທາລະນະ ({hotelName})</span>
            </button>
          </div>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <Building2 className="w-3.5 h-3.5 text-teal-700" />
            {hotelName}
          </span>
          <span>PWA Mobile &amp; Tablet Ready</span>
        </div>
      </div>
    </div>
  );
}
