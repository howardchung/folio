import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'toolbar' | 'panel';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'toolbar' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'panel') {
      return (
        <span className="text-sm text-[#15803D] font-medium">
          Installed as standalone app
        </span>
      );
    }
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  // In toolbar mode, render when browser offers native install OR on iOS Safari
  if (variant === 'toolbar' && !isInstallable && !isIOS) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleAction}
        className={`inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 min-h-[40px] rounded-lg text-sm font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4E89] ${
          variant === 'panel'
            ? 'px-4 py-2 bg-[#1D4E89] text-white hover:bg-[#163D6B]'
            : 'px-3.5 py-2 border border-[#D4DCE8] bg-white text-[#11161F] hover:bg-[#F0F3F8]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#E3E7EE] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <h3
                id="pwa-install-guide-title"
                className="font-serif text-xl font-semibold text-[#11161F]"
              >
                {isIOS ? 'Install Folio on iPhone or iPad' : 'Install Folio as an App'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="min-h-[40px] min-w-[40px] -mt-2 -mr-2 flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F0F3F8] hover:text-[#11161F] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-3 text-sm text-[#4B5565] leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-medium text-[#1D4E89] mt-0.5">01.</span>
                  <span>
                    Tap the <strong className="text-[#11161F] inline-flex items-center gap-1">Share <Share className="w-3.5 h-3.5" /></strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-medium text-[#1D4E89] mt-0.5">02.</span>
                  <span>
                    Scroll down and tap <strong className="text-[#11161F]">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-medium text-[#1D4E89] mt-0.5">03.</span>
                  <span>
                    Tap <strong className="text-[#11161F]">Add</strong> to launch Folio full-screen with offline access.
                  </span>
                </li>
              </ol>
            ) : (
              <p className="mt-4 text-sm text-[#4B5565] leading-relaxed">
                Open your browser menu (or click the install icon in the address bar) and select{' '}
                <strong className="text-[#11161F]">Install Folio</strong> to save it to your home screen or desktop with full offline caching.
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] rounded-lg bg-[#11161F] text-white text-sm font-medium hover:bg-[#232B3A] transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
