import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  QrCode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import { DraggableModal } from './DraggableModal';

interface HotelQrModalProps {
  open: boolean;
  onClose: () => void;
  hotelName?: string;
  allowOwnerShare?: boolean;
  initialQrMode?: 'booking' | 'owner';
}

type LinkTargetMode = 'firebaseapp' | 'webapp' | 'current';

export function HotelQrModal({
  open,
  onClose,
  hotelName = 'Xayxana Hotel LTD',
  allowOwnerShare = false,
  initialQrMode = 'booking',
}: HotelQrModalProps) {
  const projectId = (firebaseAppletConfig.projectId || 'xayxana-hotel-sonelay-ltd').trim();
  const firebaseAppBase = `https://${projectId}.firebaseapp.com`;
  const webAppBase = `https://${projectId}.web.app`;
  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : firebaseAppBase;

  const isCurrentPublicHosting =
    currentOrigin === firebaseAppBase || currentOrigin === webAppBase;

  const [qrPurpose, setQrPurpose] = useState<'booking' | 'owner'>(initialQrMode);
  const [linkMode, setLinkMode] = useState<LinkTargetMode>(() =>
    currentOrigin === webAppBase ? 'webapp' : 'firebaseapp'
  );
  const [directToBooking, setDirectToBooking] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setQrPurpose(allowOwnerShare ? initialQrMode : 'booking');
    }
  }, [open, initialQrMode, allowOwnerShare]);

  const activeUrl = useMemo(() => {
    const base =
      linkMode === 'webapp'
        ? webAppBase
        : linkMode === 'current'
        ? currentOrigin
        : firebaseAppBase;
    if (qrPurpose === 'owner') {
      return `${base}/?app=owner`;
    }
    return directToBooking ? `${base}/?section=booking` : base;
  }, [linkMode, qrPurpose, directToBooking, webAppBase, currentOrigin, firebaseAppBase]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setQrError(null);

    QRCode.toDataURL(activeUrl, {
      width: 560,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQrError(err instanceof Error ? err.message : 'ບໍ່ສາມາດສ້າງ QR Code ໄດ້');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, activeUrl]);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(activeUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Fallback via temporary textarea if clipboard permission is restricted
      try {
        const el = document.createElement('textarea');
        el.value = activeUrl;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2400);
      } catch {
        // ignore
      }
    }
  }

  return (
    <DraggableModal
      open={open}
      onClose={onClose}
      title={
        qrPurpose === 'owner'
          ? `ແອບເຈົ້າຂອງ & ຜູ້ບໍລິຫານ — ${hotelName}`
          : `QR Code & ລິ້ງຈອງອອນລາຍ — ${hotelName}`
      }
      subtitle={
        qrPurpose === 'owner'
          ? 'ແຊຣ໌ລິ້ງ ຫຼື QR ນີ້ໃຫ້ເຈົ້າຂອງ/ຜູ້ບໍລິຫານ ເພື່ອເພີ່ມໄອຄອນແອບລົງໜ້າຈໍມືຖື/ແທັບເລັດ'
          : 'ສະແກນ QR ຫຼື ຄັດລອກລິ້ງນີ້ໄປເປີດຢູ່ໃສກໍໄດ້ (ມືຖື / Facebook / WhatsApp)'
      }
      icon={
        qrPurpose === 'owner' ? (
          <ShieldCheck className="w-5 h-5 text-emerald-700" />
        ) : (
          <QrCode className="w-5 h-5 text-teal-700" />
        )
      }
      maxWidthClass="max-w-md"
      headerClassName="bg-gradient-to-r from-teal-50 via-white to-emerald-50"
    >
      <div className="p-5 sm:p-6 space-y-4">
        {allowOwnerShare && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-stone-100 border border-stone-200">
            <button
              type="button"
              onClick={() => setQrPurpose('booking')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                qrPurpose === 'booking'
                  ? 'bg-white text-teal-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>ຈອງອອນລາຍ (ແຂກ)</span>
            </button>
            <button
              type="button"
              onClick={() => setQrPurpose('owner')}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                qrPurpose === 'owner'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>ແອບເຈົ້າຂອງ/ຜູ້ບໍລິຫານ</span>
            </button>
          </div>
        )}

        {/* Scannable QR Preview Card */}
        <div className="rounded-2xl border-2 border-teal-200 bg-gradient-to-b from-teal-50/40 via-white to-emerald-50/30 p-5 flex flex-col items-center text-center space-y-3">
          <div className="flex items-center gap-2">
            <img
              src="/pwa-192x192.png?v=2"
              alt={hotelName}
              className="w-6 h-6 rounded-md object-cover border border-teal-200"
            />
            <div className="text-xs font-bold text-teal-900 tracking-wide uppercase">
              {hotelName}
            </div>
          </div>
          {qrError ? (
            <div className="w-52 h-52 flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700 p-4">
              {qrError}
            </div>
          ) : qrDataUrl ? (
            <div className="p-3 bg-white rounded-2xl border border-stone-200 shadow-sm">
              <img
                src={qrDataUrl}
                alt={`QR Code ${hotelName}`}
                className="w-52 h-52 sm:w-56 sm:h-56 object-contain"
              />
            </div>
          ) : (
            <div className="w-52 h-52 flex items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-xs text-slate-500">
              ກຳລັງສ້າງ QR Code...
            </div>
          )}

          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
            <Smartphone className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <span>
              {qrPurpose === 'owner'
                ? 'ໃຫ້ເຈົ້າຂອງ/ຜູ້ບໍລິຫານເປີດລິ້ງນີ້ເພື່ອເພີ່ມໄອຄອນໂລໂກ້ໂຮງແຮມລົງໜ້າຈໍ'
                : 'ໃຫ້ລູກຄ້າໃຊ້ກ້ອງມືຖື ຫຼື WhatsApp ສະແກນເພື່ອເຂົ້າຈອງອອນລາຍໄດ້ທັນທີ'}
            </span>
          </div>
        </div>

        {/* Link Options */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-slate-700">ເລືອກລິ້ງສຳລັບເປີດ ແລະ ແຊຣ໌:</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setLinkMode('firebaseapp')}
              className={`px-3 py-2 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
                linkMode === 'firebaseapp'
                  ? 'bg-teal-50 border-teal-500 text-teal-950 font-semibold'
                  : 'bg-white border-stone-200 text-slate-700 hover:bg-stone-50'
              }`}
            >
              <div className="font-semibold">ລິ້ງຫຼັກສາທາລະນະ</div>
              <div className="text-[10px] font-mono text-slate-500 truncate">.firebaseapp.com</div>
            </button>

            <button
              type="button"
              onClick={() => setLinkMode('webapp')}
              className={`px-3 py-2 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
                linkMode === 'webapp'
                  ? 'bg-teal-50 border-teal-500 text-teal-950 font-semibold'
                  : 'bg-white border-stone-200 text-slate-700 hover:bg-stone-50'
              }`}
            >
              <div className="font-semibold">ລິ້ງສຳຮອງ</div>
              <div className="text-[10px] font-mono text-slate-500 truncate">.web.app</div>
            </button>
          </div>

          {!isCurrentPublicHosting && (
            <button
              type="button"
              onClick={() => setLinkMode('current')}
              className={`w-full px-3 py-2 rounded-xl border text-left text-xs transition-colors cursor-pointer ${
                linkMode === 'current'
                  ? 'bg-sky-50 border-sky-500 text-sky-950 font-semibold'
                  : 'bg-white border-stone-200 text-slate-600 hover:bg-stone-50'
              }`}
            >
              <div className="font-semibold">ລິ້ງໜ້າປັດຈຸບັນທີ່ກຳລັງເປີດຢູ່</div>
              <div className="text-[10px] font-mono text-slate-500 truncate">{currentOrigin}</div>
            </button>
          )}

          {qrPurpose === 'booking' && (
            <label className="flex items-center gap-2 text-xs text-slate-700 pt-0.5 cursor-pointer">
              <input
                type="checkbox"
                checked={directToBooking}
                onChange={(e) => setDirectToBooking(e.target.checked)}
                className="rounded border-stone-300 text-teal-700"
              />
              <span>ສະແກນແລ້ວເປີດໄປໜ້າຈອງຫ້ອງໂດຍກົງ (?section=booking)</span>
            </label>
          )}
        </div>

        {/* Shareable URL Box + Actions */}
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
            <Globe className="w-3.5 h-3.5 text-teal-700 shrink-0" />
            <span>ລິ້ງສຳລັບນຳໄປເປີດຢູ່ໃສກໍໄດ້:</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={activeUrl}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="ລິ້ງໜ້າເວັບຈອງອອນລາຍ"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-white border border-stone-300 rounded-lg text-slate-900 select-all"
            />
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>ຄັດລອກແລ້ວ</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>ຄັດລອກ</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <a
            href={activeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-slate-800 text-xs font-semibold hover:bg-stone-50"
          >
            <ExternalLink className="w-3.5 h-3.5 text-teal-700" />
            <span>ເປີດລິ້ງໃນແທັບໃໝ່</span>
          </a>

          {qrDataUrl ? (
            <a
              href={qrDataUrl}
              download="Xayxana-Hotel-LTD-QR.png"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 text-white text-xs font-semibold hover:from-teal-800 hover:to-emerald-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ດາວໂຫຼດຮູບ QR</span>
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-200 text-slate-500 text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              <span>ດາວໂຫຼດຮູບ QR</span>
            </button>
          )}
        </div>
      </div>
    </DraggableModal>
  );
}
