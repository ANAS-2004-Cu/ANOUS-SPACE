import React from 'react';
import { FiRefreshCw, FiChevronDown, FiChevronUp, FiZap, FiAlertTriangle } from 'react-icons/fi';
import { WorkspaceLayout } from '../../../shared/ui/WorkspaceLayout';
import { ToolBanner } from '../../../shared/ui/ToolBanner';
import { Surface } from '../../../shared/ui/Surface';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';
import { Badge } from '../../../shared/ui/Badge';
import { PROVIDER_ORDER } from '../providers';
import { ProviderSelector } from '../components/ProviderSelector';
import { ActiveAddressCard } from '../components/ActiveAddressCard';
import { DomainSelectModal } from '../components/DomainSelectModal';
import { useTempMailHub } from '../hooks/useTempMailHub';
import { tr } from '../../../shared/i18n';

export interface TempMailHubPageProps {
  onOpenCommandPalette: () => void;
}

export const TempMailHubPage: React.FC<TempMailHubPageProps> = ({ onOpenCommandPalette }) => {
  const {
    selectedProvider,
    username,
    setUsername,
    randomizeUsername,
    preferScrambled,
    setPreferScrambled,
    selectedDomain,
    setSelectedDomain,
    domainModalOpen,
    setDomainModalOpen,
    isInitializing,
    loading,
    providerError,
    activeMeta,
    caps,
    activeAccount,
    activeDisplayAddress,
    existingAddressMap,
    activeDomains,
    capabilityBadges,
    showDomainPickerModal,
    activeDomainDisplay,
    previewEmail,
    primaryActionLabel,
    handleSelectProvider,
    loadProvider,
    copyAddress,
    openInboxFor,
    handleToggleActiveScrambled,
    handleCreateOrActivate,
    handleClearActiveAccount,
  } = useTempMailHub();

  return (
    <WorkspaceLayout
      onOpenCommandPalette={onOpenCommandPalette}
      subtitle="Temp-Mail"
      accent="slate"
      width="medium"
    >
      <ToolBanner
        toolId="temp-mail"
        accent="slate"
        eyebrow={tr(`Disposable Email · ${PROVIDER_ORDER.length} Providers`, `بريد مؤقت · ${PROVIDER_ORDER.length} مزودين`)}
        title={tr('Temp-Mail Client', 'البريد المؤقت')}
        description={tr('Unified disposable email workspace across REST, Query, and GraphQL providers.', 'مساحة موحدة للبريد المؤقت من عدة مزودين.')}
        actions={
          <Badge tone="slate" pill>
            {PROVIDER_ORDER.length}{tr(' Providers', ' المزودون')}</Badge>
        }
      />

      <div className="animate-enter" style={{ ['--stagger-index' as string]: 1 }}>
        <ProviderSelector
          selectedProvider={selectedProvider}
          existingAddresses={existingAddressMap}
          onSelect={handleSelectProvider}
        />
      </div>

      {activeAccount && activeDisplayAddress && (
        <ActiveAddressCard
          address={activeDisplayAddress}
          providerMeta={activeMeta}
          hasScrambledAlias={Boolean(selectedProvider === 'guerrillamail' && activeAccount.alias)}
          scrambledEnabled={Boolean(activeAccount.useScrambled)}
          onToggleScrambled={handleToggleActiveScrambled}
          onCopy={copyAddress}
          onOpenInbox={() => openInboxFor(selectedProvider)}
          onResetSession={handleClearActiveAccount}
        />
      )}

      <Surface
        accent="slate"
        padded
        className="animate-enter"
        style={{ ['--stagger-index' as string]: 3 }}
      >
        <div className="ui-stack ui-stack--lg">
          <div className="ui-stack ui-stack--xs">
            <div className="ui-row--between">
              <h2 className="ui-section-title">
                {caps.mode === 'stateless'
                  ? tr(`Activate ${activeMeta.label} Address`, `تفعيل عنوان ${activeMeta.label}`)
                  : tr(`Create ${activeMeta.label} Address`, `إنشاء عنوان ${activeMeta.label}`)}</h2>
              <div className="provider-cap-strip">
                {capabilityBadges.map((badge) => (
                  <Badge key={badge.label} tone={badge.tone} pill>
                    {badge.label}
                  </Badge>
                ))}
              </div>
            </div>
            <p className="ui-section-subtitle">{activeMeta.shortDescription}</p>
          </div>

          <div className="ui-stack ui-stack--md">
            <div className="ui-field">
              <div className="ui-field__header">
                <label htmlFor="tempmail-username" className="ui-field__label">
                  {caps.supportsCustomUsername
                    ? selectedProvider === 'catchmail.io'
                      ? tr('Address Alias & Domain', 'اسم العنوان والـ Domain')
                      : tr('Username & Target Domain', 'اسم المستخدم والـ Domain')
                    : tr('Server-Assigned Prefix & Target Domain', 'بادئة من الخادم والـ Domain')}
                </label>
                {selectedProvider === 'catchmail.io' && (
                  <span className="ui-field__hint">{tr('Or type user@custom-domain.com directly', 'أو اكتب user@custom-domain.com مباشرة')}</span>
                )}
              </div>

              <div className="address-composer-row">
                <div className="address-composer-prefix">
                  {caps.supportsCustomUsername ? (
                    <>
                      <div className="ui-flex-1">
                        <Input
                          id="tempmail-username"
                          type="text"
                          mono
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder={
                            selectedProvider === 'catchmail.io'
                              ? tr('alias or user@yourdomain.com', 'اسم مستعار أو user@yourdomain.com')
                              : tr('Username', 'اسم المستخدم')
                          }
                          autoCapitalize="none"
                          autoCorrect="off"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={randomizeUsername}
                        aria-label={tr('Generate Random Username', 'توليد اسم عشوائي')}
                        title={tr('Generate Random Username', 'توليد اسم عشوائي')}
                      >
                        <FiRefreshCw size={14} />
                      </Button>
                    </>
                  ) : (
                    <Surface
                      as="div"
                      variant="recessed"
                      padded={false}
                      className="mono address-auto-prefix"
                    >
                      <FiZap size={14} className="provider-auto-notice__icon" />
                      <span>{tr('auto-generated prefix', 'بادئة تُولّد تلقائيًا')}</span>
                    </Surface>
                  )}
                </div>

                <span className="address-at-sep" aria-hidden="true">
                  @
                </span>

                {showDomainPickerModal ? (
                  <button
                    type="button"
                    onClick={() => setDomainModalOpen(!domainModalOpen)}
                    className="mono domain-pill-btn"
                    title={tr('Select domain', 'اختيار الـ Domain')}
                    aria-label={tr(`Selected domain ${activeDomainDisplay || 'loading'}. Click to change.`, `الـ Domain المختار ${activeDomainDisplay || 'loading'}. اضغط للتغيير.`)}
                  >
                    <span>
                      {activeDomainDisplay
                        ? `@${activeDomainDisplay}`
                        : isInitializing
                          ? tr('Loading domains...', 'جارٍ تحميل الـ Domains...')
                          : tr('Domains unavailable', 'الـ Domains غير متاحة')}
                    </span>
                    {domainModalOpen ? <FiChevronUp size={15} /> : <FiChevronDown size={15} />}
                  </button>
                ) : (
                  <Surface
                    as="div"
                    variant="recessed"
                    padded={false}
                    className="mono domain-pill-fixed"
                    title={
                      caps.supportsDomainList === 'auto'
                        ? tr('Assigned automatically by server', 'يحدده الخادم تلقائيًا')
                        : tr('Provider fixed domain', 'Domain ثابت للمزود')
                    }
                  >
                    @{activeDomainDisplay || 'catchmail.io'}
                  </Surface>
                )}
              </div>

              {showDomainPickerModal && (
                <DomainSelectModal
                  visible={domainModalOpen}
                  domains={activeDomains}
                  selectedDomain={selectedDomain}
                  onSelect={(domain) => {
                    setSelectedDomain(domain);
                    setDomainModalOpen(false);
                  }}
                  onClose={() => setDomainModalOpen(false)}
                />
              )}
            </div>

            {selectedProvider === 'guerrillamail' && (
              <div className="ui-row--between">
                <label
                  className="scrambled-toggle"
                  data-enabled={preferScrambled}
                  title={tr('Display Guerrilla Mail\'s scrambled alias instead of the readable username', 'عرض العنوان المموّه من Guerrilla Mail بدل اسم المستخدم المقروء')}
                >
                  <input
                    type="checkbox"
                    checked={preferScrambled}
                    onChange={(e) => setPreferScrambled(e.target.checked)}
                  />
                  <span>{tr('Scrambled Address', 'عنوان مموّه')}</span>
                </label>
                <span className="ui-meta-label">{tr('Routes to the same inbox session via your scrambled Guerrilla alias', 'يصل لنفس الصندوق عبر العنوان المموّه')}</span>
              </div>
            )}

            {!caps.supportsCustomUsername && (
              <Surface
                as="div"
                variant="recessed"
                padded={false}
                className="provider-auto-notice"
              >
                <FiZap size={16} className="provider-auto-notice__icon" />
                <div className="ui-stack ui-stack--xs">
                  <span>
                    {caps.supportsDomainList === 'auto'
                      ? tr(`${activeMeta.label} assigns both a random username and a rotating domain server-side upon creation.`, `${activeMeta.label} يحدد اسم مستخدم عشوائيًا وDomain متغيرًا من الخادم عند الإنشاء.`)
                      : tr(`${activeMeta.label} assigns a randomized local prefix on the server for your chosen @domain.`, `${activeMeta.label} يحدد بادئة عشوائية على الخادم للـ Domain الذي تختاره.`)}
                  </span>
                  {caps.inlineMessageBody && (
                    <span className="ui-meta-label">{tr('Message bodies arrive inline during inbox sync and are cached locally for reading.', 'تصل نصوص الرسائل مع المزامنة وتُحفظ على جهازك للقراءة.')}</span>
                  )}
                </div>
              </Surface>
            )}

            <Surface
              as="div"
              variant="recessed"
              padded={false}
              className="address-preview-well"
            >
              <span className="ui-meta-label">{tr('Full Address Preview', 'معاينة العنوان كاملًا')}</span>
              <span className="mono address-preview-value">{previewEmail}</span>
            </Surface>

            {providerError && (
              <div className="provider-diagnostic-banner" role="alert">
                <div className="provider-diagnostic-banner__body">
                  <FiAlertTriangle size={16} strokeWidth={1.6} className="inbox-error-icon" />
                  <span>{providerError.message}</span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={loading || isInitializing}
                  onClick={() => {
                    if (providerError.kind === 'domains') {
                      void loadProvider(true);
                    } else {
                      void handleCreateOrActivate();
                    }
                  }}
                >
                  <FiRefreshCw size={13} />
                  <span>{tr('Retry', 'إعادة المحاولة')}</span>
                </Button>
              </div>
            )}
          </div>

          <div className="ui-row ui-row--wrap">
            <Button
              type="button"
              variant="primary"
              size="lg"
              className="ui-flex-1"
              loading={loading}
              disabled={loading || isInitializing}
              onClick={handleCreateOrActivate}
            >
              {primaryActionLabel}
            </Button>

            {activeAccount && (
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => openInboxFor(selectedProvider)}
              >{tr('Open Active Inbox', 'فتح الصندوق النشط')}</Button>
            )}
          </div>
        </div>
      </Surface>
    </WorkspaceLayout>
  );
};
