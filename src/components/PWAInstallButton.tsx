import { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs ${
          compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
        }`}
        title="ຕິດຕັ້ງແອບໄວ້ເທິງໜ້າຈໍ (Desktop / ມືຖື)"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{compact ? 'ຕິດຕັ້ງແອບ' : 'ຕິດຕັ້ງແອບໃສ່ໜ້າຈໍ'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 text-teal-900 font-semibold hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-2 text-xs'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>ເພີ່ມລົງໜ້າຈໍ</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-6 shadow-xl space-y-3">
              <h3 className="text-base font-bold text-slate-900">
                ຕິດຕັ້ງແອບລົງໜ້າຈໍ iPhone / iPad
              </h3>
              <ol className="text-xs text-slate-700 space-y-2 list-decimal pl-4 leading-relaxed">
                <li>
                  ກົດປຸ່ມ <strong>Share (ແບ່ງປັນ)</strong> ຢູ່ແຖບດ້ານລຸ່ມຂອງ Safari
                </li>
                <li>
                  ເລື່ອນລົງແລ້ວກົດ <strong>Add to Home Screen (ເພີ່ມໄປຍັງໜ້າຈໍໂຮມ)</strong>
                </li>
                <li>
                  ກົດ <strong>Add (ເພີ່ມ)</strong> ເພື່ອສ້າງໄອຄ້ອນເທິງໜ້າຈໍ
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                ເຂົ້າໃຈແລ້ວ
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      <span>ອອບໄລນ໌ — ກຳລັງໃຊ້ຂໍ້ມູນທີ່ບັນທຶກໄວ້ຊົ່ວຄາວ</span>
    </div>
  );
}
