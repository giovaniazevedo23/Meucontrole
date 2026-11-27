import React, { useState } from 'react';
import logo from '../assets/logo.jpg';
import { IconDownload, IconClose } from './Icons';

const STORAGE_KEY = 'geste_gestao_app_banner_hidden';

export const isRunningInAndroidApp = () => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return (
    navigator.userAgent.includes('GESTE_ANDROID_APP') ||
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true
  );
};

export const isAndroidMobileBrowser = () => {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent) && !isRunningInAndroidApp();
};

export default function AppInstallBanner() {
  const [visible, setVisible] = useState(() => {
    if (!isAndroidMobileBrowser()) return false;
    try {
      return !localStorage.getItem(STORAGE_KEY);
    } catch {
      return false;
    }
  });

  if (!visible) return null;

  const handleHide = (reason) => {
    try {
      localStorage.setItem(STORAGE_KEY, reason);
    } catch {}
    setVisible(false);
  };

  return (
    <div className="apk-install-banner" role="region" aria-label="Baixar aplicativo Android">
      <img src={logo} alt="GESTE Gestão" className="apk-banner-logo" />
      <div className="apk-banner-info">
        <div className="apk-banner-title">App GESTE Gestão</div>
        <div className="apk-banner-sub">Acesse seu painel direto do Android</div>
      </div>
      <a
        href="/GESTE-Gestao.apk"
        download="GESTE-Gestao.apk"
        className="apk-banner-btn"
        onClick={() => handleHide('downloaded')}
      >
        <IconDownload size={15} />
        <span>Baixar</span>
      </a>
      <button
        type="button"
        className="apk-banner-close"
        onClick={() => handleHide('dismissed')}
        aria-label="Dispensar aviso"
      >
        <IconClose size={16} />
      </button>
    </div>
  );
}
