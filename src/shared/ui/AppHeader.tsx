import React, { useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { FiSearch, FiArrowLeft, FiUnlock, FiSun, FiMoon, FiUser } from 'react-icons/fi';
import { useVault } from '../context/VaultContext';
import { useTheme } from '../context/ThemeContext';
import { ToolAccent } from './ToolEmblem';
import { PORTFOLIO } from '../../data/projects';
import { setLang, tr, useLang } from '../i18n';

export interface AppHeaderProps {
  onOpenCommandPalette: () => void;
  subtitle?: string;
  accent?: ToolAccent;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  onOpenCommandPalette,
  subtitle,
  accent = 'terracotta',
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isUnlocked, openVaultModal } = useVault();
  const { theme, toggleTheme } = useTheme();
  const lang = useLang();
  const nextTheme = theme === 'dark' ? tr('light', 'الفاتح') : tr('dark', 'الداكن');
  const pressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const [pressing, setPressing] = useState(false);

  const isRoot = location.pathname === '/';

  const startPress = () => {
    longPressTriggeredRef.current = false;
    setPressing(true);
    if (pressTimerRef.current) {
      window.clearTimeout(pressTimerRef.current);
    }
    pressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setPressing(false);
      openVaultModal();
    }, 2000);
  };

  const cancelPress = () => {
    setPressing(false);
    if (pressTimerRef.current) {
      window.clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }
  };

  const handleTitleClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (!isRoot) {
      navigate('/');
    }
  };

  return (
    <header className="app-header" data-accent={accent}>
      <div className="app-header__inner">
        <div className="app-header__left">
          {!isRoot && (
            <button
              type="button"
              onClick={() => navigate('/')}
              className="icon-btn icon-btn--sm"
              aria-label={tr('Back to hub', 'العودة للرئيسية')}
              title={tr('Back to hub', 'العودة للرئيسية')}
            >
              <FiArrowLeft size={14} strokeWidth={1.6} className="flip-rtl" />
            </button>
          )}

          <button
            type="button"
            onPointerDown={startPress}
            onPointerUp={cancelPress}
            onPointerLeave={cancelPress}
            onPointerCancel={cancelPress}
            onContextMenu={(e) => e.preventDefault()}
            onClick={handleTitleClick}
            data-pressing={pressing}
            className="app-header__brand"
            title={tr('ANAS GAMAL (Hold 2s for Vault)', 'أنس جمال (اضغط ثانيتين للـ Vault)')}
          >
            <span className="app-header__brand-mark" aria-hidden="true" />
            <span>ANAS GAMAL</span>
          </button>

          {subtitle && (
            <>
              <span className="app-header__divider" aria-hidden="true">
                /
              </span>
              <span className="app-header__subtitle">{subtitle}</span>
            </>
          )}
        </div>

        <div className="app-header__actions">
          {isUnlocked && (
            <button
              type="button"
              onClick={openVaultModal}
              className="vault-status-btn"
              title={tr('Private Vault unlocked', 'الـ Vault الخاصة مفتوحة')}
            >
              <FiUnlock size={12} strokeWidth={1.6} />
              <span>{tr('Vault', 'الـ Vault')}</span>
            </button>
          )}

          <a
            href={PORTFOLIO.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="icon-btn"
            aria-label={PORTFOLIO.title}
            title={PORTFOLIO.title}
          >
            <FiUser size={14} strokeWidth={1.6} />
          </a>

          <button
            type="button"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            className="icon-btn lang-toggle"
            lang={lang === 'ar' ? 'en' : 'ar'}
            aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            title={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
          >
            {lang === 'ar' ? 'EN' : 'ع'}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="icon-btn"
            aria-label={tr(`Switch to ${nextTheme} mode`, `التبديل للوضع ${nextTheme}`)}
            title={tr(`Switch to ${nextTheme} mode`, `التبديل للوضع ${nextTheme}`)}
          >
            {theme === 'dark' ? (
              <FiSun size={14} strokeWidth={1.6} />
            ) : (
              <FiMoon size={14} strokeWidth={1.6} />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="command-trigger-btn"
            aria-label={tr('Search workspace', 'البحث في مساحة العمل')}
          >
            <FiSearch size={13} strokeWidth={1.6} />
            <span className="command-trigger-btn__label">{tr('Search', 'بحث')}</span>
            <span className="kbd-badge hide-on-mobile">{tr('Ctrl K', 'Ctrl K')}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
