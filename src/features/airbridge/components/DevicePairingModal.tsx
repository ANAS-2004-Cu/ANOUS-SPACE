import React, { useEffect, useRef, useState } from 'react';
import {
  FiCheckCircle,
  FiCopy,
  FiHash,
  FiLink,
  FiShield,
  FiSmartphone,
} from 'react-icons/fi';
import { Modal } from '../../../shared/ui/Modal';
import { SegmentedControl } from '../../../shared/ui/SegmentedControl';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';
import { Badge } from '../../../shared/ui/Badge';
import { copyText } from '../../../shared/utils/clipboard';
import { useAlert } from '../../../shared/context/AlertContext';
import {
  approvePairingSession,
  consumePairingSession,
  createPairingSession,
  joinPairingSession,
  pollPairingAsInitiator,
  pollPairingAsResponder,
} from '../lib/apiClient';
import { formatCountdown } from '../lib/contentDetect';
import {
  decryptJsonEnvelope,
  deriveEcdhPairingKey,
  encryptJsonEnvelope,
  generateEcdhKeyPair,
} from '../lib/crypto';
import { QrCode } from './QrCode';
import { StreamProfile } from '../types';
import { tr } from '../../../shared/i18n';

export interface DevicePairingModalProps {
  open: boolean;
  onClose: () => void;
  profile: StreamProfile | null;
  initialPairCode?: string;
  onPairedSecret: (masterSecretHex: string, channelName?: string) => void;
  onConnectChannel: (
    channelName: string,
    passphrase: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

type ModalTab = 'otp' | 'channel';
type OtpRole = 'generate' | 'enter';

export const DevicePairingModal: React.FC<DevicePairingModalProps> = ({
  open,
  onClose,
  profile,
  initialPairCode,
  onPairedSecret,
  onConnectChannel,
}) => {
  const { showToast } = useAlert();
  const [tab, setTab] = useState<ModalTab>('otp');
  const [otpRole, setOtpRole] = useState<OtpRole>(initialPairCode ? 'enter' : 'generate');

  // Initiator state (Device A generating 6-digit code)
  const [genLoading, setGenLoading] = useState(false);
  const [pairCode, setPairCode] = useState('');
  const [displayCode, setDisplayCode] = useState('');
  const [expiresAt, setExpiresAt] = useState<number>(0);
  const [initStatus, setInitStatus] = useState<'idle' | 'waiting' | 'confirm' | 'done'>('idle');
  const [verificationCode, setVerificationCode] = useState('');
  const [approving, setApproving] = useState(false);
  const initTokenRef = useRef('');
  const initPrivateKeyRef = useRef<CryptoKey | null>(null);
  const pendingAesKeyRef = useRef<CryptoKey | null>(null);

  // Responder state (Device B entering 6-digit code)
  const [enterCode, setEnterCode] = useState(initialPairCode || '');
  const [joinStatus, setJoinStatus] = useState<'idle' | 'waiting_approval' | 'done'>('idle');
  const [joinVerification, setJoinVerification] = useState('');
  const [joinLoading, setJoinLoading] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const responderAesKeyRef = useRef<CryptoKey | null>(null);

  // Custom Channel state
  const [channelName, setChannelName] = useState('');
  const [channelPass, setChannelPass] = useState('');
  const [channelLoading, setChannelLoading] = useState(false);
  const [channelError, setChannelError] = useState<string | null>(null);

  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    if (initialPairCode) {
      setTab('otp');
      setOtpRole('enter');
      setEnterCode(initialPairCode);
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [open, initialPairCode]);

  // Reset transient pairing state when modal closes
  useEffect(() => {
    if (!open) {
      setInitStatus('idle');
      setPairCode('');
      setDisplayCode('');
      setVerificationCode('');
      setJoinStatus('idle');
      setJoinVerification('');
      setOtpError(null);
      setChannelError(null);
    }
  }, [open]);

  // Device A: Generate 6-digit ECDH pairing ticket
  const handleStartGenerate = async () => {
    if (!profile) return;
    setGenLoading(true);
    setOtpError(null);
    try {
      const { keyPair, publicJwk } = await generateEcdhKeyPair();
      initPrivateKeyRef.current = keyPair.privateKey;
      const res = await createPairingSession(publicJwk);
      initTokenRef.current = res.initiatorToken;
      setPairCode(res.code);
      setDisplayCode(res.displayCode);
      setExpiresAt(res.expiresAt);
      setInitStatus('waiting');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : tr('Unable to start pairing session.', 'تعذر بدء جلسة الربط.'));
    } finally {
      setGenLoading(false);
    }
  };

  // Device A: Poll while waiting for Device B to join
  useEffect(() => {
    if (!open || initStatus !== 'waiting' || !pairCode || !initTokenRef.current) return;
    const interval = window.setInterval(async () => {
      try {
        const res = await pollPairingAsInitiator(pairCode, initTokenRef.current);
        if (res.status === 'handshake' && res.responderPubKeyJwk && initPrivateKeyRef.current) {
          const { aesKey, verificationCode: sas } = await deriveEcdhPairingKey(
            initPrivateKeyRef.current,
            res.responderPubKeyJwk,
            pairCode
          );
          pendingAesKeyRef.current = aesKey;
          setVerificationCode(sas);
          setInitStatus('confirm');
        }
      } catch {
        setOtpError(tr('Pairing code expired. Generate a new code to try again.', 'انتهت صلاحية كود الربط. أنشئ كودًا جديدًا وحاول مرة أخرى.'));
        setInitStatus('idle');
      }
    }, 1800);
    return () => window.clearInterval(interval);
  }, [open, initStatus, pairCode]);

  // Device A: Approve & encrypt masterSecret with ECDH shared key
  const handleApproveDevice = async () => {
    if (!profile || !pendingAesKeyRef.current || !pairCode || !initTokenRef.current) return;
    setApproving(true);
    setOtpError(null);
    try {
      const encryptedSecret = await encryptJsonEnvelope(
        {
          masterSecretHex: profile.masterSecretHex,
          channelName: profile.channelName,
        },
        pendingAesKeyRef.current
      );
      await approvePairingSession(pairCode, initTokenRef.current, encryptedSecret);
      setInitStatus('done');
      showToast({
        title: tr('Device Linked', 'تم ربط الجهاز'),
        message: tr('Encrypted stream key transferred securely via ECDH.', 'تم نقل مفتاح القناة المشفّر بأمان.'),
        type: 'success',
      });
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : tr('Unable to approve device.', 'تعذرت الموافقة على الجهاز.'));
    } finally {
      setApproving(false);
    }
  };

  // Device B: Join pairing session with 6-digit code (typed, or carried by a scanned QR link)
  const joinWithCode = async (rawCode: string) => {
    const digits = rawCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setOtpError(tr('Enter the 6-digit code shown on your other device.', 'أدخل الكود المكوّن من 6 أرقام الظاهر على جهازك الآخر.'));
      return;
    }
    setJoinLoading(true);
    setOtpError(null);
    try {
      const { keyPair, publicJwk } = await generateEcdhKeyPair();
      const res = await joinPairingSession(digits, publicJwk);
      const { aesKey, verificationCode: sas } = await deriveEcdhPairingKey(
        keyPair.privateKey,
        res.initiatorPubKeyJwk,
        digits
      );
      responderAesKeyRef.current = aesKey;
      setJoinVerification(sas);
      setPairCode(digits);
      setExpiresAt(res.expiresAt);
      setJoinStatus('waiting_approval');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : tr('Pairing code not found or expired.', 'كود الربط غير موجود أو انتهت صلاحيته.'));
    } finally {
      setJoinLoading(false);
    }
  };

  const handleJoinPairing = (e: React.FormEvent) => {
    e.preventDefault();
    void joinWithCode(enterCode);
  };

  // Opened from a QR link (/airbridge/pair/:code): join without retyping the code.
  // Device A still has to approve after comparing the verification codes.
  const autoJoinedRef = useRef('');
  useEffect(() => {
    if (!open || !initialPairCode || autoJoinedRef.current === initialPairCode) return;
    autoJoinedRef.current = initialPairCode;
    void joinWithCode(initialPairCode);
  }, [open, initialPairCode]);

  // Device B: Poll until Device A approves and sends encrypted secret
  useEffect(() => {
    if (!open || joinStatus !== 'waiting_approval' || !pairCode || !responderAesKeyRef.current) {
      return;
    }
    const interval = window.setInterval(async () => {
      try {
        const res = await pollPairingAsResponder(pairCode);
        if (res.status === 'ready' && res.encryptedSecret && responderAesKeyRef.current) {
          const decrypted = await decryptJsonEnvelope<{
            masterSecretHex: string;
            channelName?: string;
          }>(res.encryptedSecret, responderAesKeyRef.current);
          await consumePairingSession(pairCode).catch(() => {});
          onPairedSecret(decrypted.masterSecretHex, decrypted.channelName);
          setJoinStatus('done');
          showToast({
            title: tr('Stream Linked', 'تم ربط القناة'),
            message: tr('This device is now synced with your E2EE Private Stream.', 'هذا الجهاز متزامن الآن مع قناتك الخاصة المشفّرة.'),
            type: 'success',
          });
          onClose();
        }
      } catch {
        setOtpError(tr('Pairing session expired before approval.', 'انتهت جلسة الربط قبل الموافقة.'));
        setJoinStatus('idle');
      }
    }, 1500);
    return () => window.clearInterval(interval);
  }, [open, joinStatus, pairCode, onPairedSecret, onClose, showToast]);

  // Custom Channel + Passphrase submit
  const handleChannelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setChannelLoading(true);
    setChannelError(null);
    const res = await onConnectChannel(channelName, channelPass);
    setChannelLoading(false);
    if (res.ok) {
      showToast({
        title: tr('Channel Connected', 'تم الاتصال بالقناة'),
        message: tr(`Joined E2EE stream #${channelName.trim()}`, `انضممت للقناة المشفّرة #${channelName.trim()}`),
        type: 'success',
      });
      setChannelName('');
      setChannelPass('');
      onClose();
    } else {
      setChannelError(res.error || tr('Could not join custom channel.', 'تعذر الانضمام للقناة المخصصة.'));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={
        <>
          <FiLink size={15} color="var(--accent)" />
          <span>{tr('Link Devices · Private Stream', 'ربط الأجهزة · القناة الخاصة')}</span>
        </>
      }
    >
      <div className="ui-modal-body ui-stack ui-stack--lg">
        <SegmentedControl
          options={[
            {
              value: 'otp' as ModalTab,
              label: (
                <>
                  <FiSmartphone size={13} />
                  <span>{tr('6-Digit One-Time Code', 'كود لمرة واحدة من 6 أرقام')}</span>
                </>
              ),
            },
            {
              value: 'channel' as ModalTab,
              label: (
                <>
                  <FiHash size={13} />
                  <span>{tr('Channel + Passphrase', 'اسم قناة + عبارة سرية')}</span>
                </>
              ),
            },
          ]}
          value={tab}
          onChange={setTab}
          equalWidth
          accentActive
          ariaLabel={tr('Choose device linking method', 'اختر طريقة ربط الأجهزة')}
        />

        {tab === 'otp' ? (
          <div className="ui-stack ui-stack--md">
            <div className="ui-row ui-row--sm">
              <button
                type="button"
                className={['ab-pill', otpRole === 'generate' ? 'ab-pill--active' : ''].join(' ')}
                onClick={() => {
                  setOtpRole('generate');
                  setOtpError(null);
                }}
              >{tr('Share This Stream', 'مشاركة هذه القناة')}</button>
              <button
                type="button"
                className={['ab-pill', otpRole === 'enter' ? 'ab-pill--active' : ''].join(' ')}
                onClick={() => {
                  setOtpRole('enter');
                  setOtpError(null);
                }}
              >{tr('Enter Code From Another Device', 'إدخال كود من جهاز آخر')}</button>
            </div>

            {otpRole === 'generate' ? (
              <div className="ui-surface--recessed ab-pair-box">
                {initStatus === 'idle' && (
                  <div className="ui-stack ui-stack--md">
                    <p className="ui-modal-copy">{tr('Generate a short-lived 6-digit pairing code for', 'أنشئ كود ربط مؤقتًا من 6 أرقام لـ')}{' '}
                      <strong>{profile?.label || tr('this stream', 'هذه القناة')}</strong>{tr('. Key exchange uses end-to-end ECDH P-256 so the server never sees your stream secret.', '. تبادل المفاتيح مشفّر من الطرف للطرف (ECDH P-256) فلا يرى الخادم سر قناتك.')}</p>
                    <div>
                      <Button variant="primary" size="md" onClick={handleStartGenerate} loading={genLoading}>
                        <FiShield size={14} />
                        <span>{tr('Generate 6-Digit Pairing Code', 'إنشاء كود ربط')}</span>
                      </Button>
                    </div>
                  </div>
                )}

                {initStatus === 'waiting' && (
                  <div className="ui-stack ui-stack--md">
                    <div className="ui-row--between">
                      <Badge tone="accent" pill>{tr('Waiting for other device...', 'في انتظار الجهاز الآخر...')}</Badge>
                      <span className="mono ui-meta-label">{tr('Expires in ', 'ينتهي خلال ')}{formatCountdown(expiresAt, now)}
                      </span>
                    </div>
                    <div className="ui-row--between">
                      <div className="mono ab-receipt__big-code">{displayCode}</div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          void copyText(pairCode);
                          showToast({ title: tr('Copied', 'تم النسخ'), message: displayCode, type: 'success' });
                        }}
                      >
                        <FiCopy size={13} />
                        <span>{tr('Copy', 'نسخ')}</span>
                      </Button>
                    </div>
                    <div className="ab-pair-qr">
                      <QrCode value={`${window.location.origin}/airbridge/pair/${pairCode}`} />
                      <p className="ui-field__hint">{tr('Scan this with your second device’s camera, or open AirBridge → Private Stream → Link Devices there and enter the code.', 'امسح الرمز بكاميرا جهازك الثاني، أو افتح عليه AirBridge ← القناة الخاصة ← ربط الأجهزة وأدخل الكود.')}</p>
                    </div>
                  </div>
                )}

                {initStatus === 'confirm' && (
                  <div className="ui-stack ui-stack--md">
                    <Badge tone="sage" pill>
                      <FiShield size={11} />
                      <span>{tr('Device Connected · Verify Fingerprint', 'تم اتصال الجهاز · تحقق من البصمة')}</span>
                    </Badge>
                    <p className="ui-modal-copy">{tr('Confirm both devices show matching verification code', 'تأكد أن الجهازين يعرضان نفس كود التحقق')}{' '}
                      <strong className="mono ab-sas-code">{verificationCode}</strong>{tr(', then approve:', '، ثم وافق:')}</p>
                    <div className="ui-row ui-row--sm">
                      <Button variant="primary" size="md" onClick={handleApproveDevice} loading={approving}>
                        <FiCheckCircle size={14} />
                        <span>{tr('Approve & Sync Device', 'موافقة ومزامنة الجهاز')}</span>
                      </Button>
                      <Button variant="secondary" size="md" onClick={() => setInitStatus('idle')}>{tr('Cancel', 'إلغاء')}</Button>
                    </div>
                  </div>
                )}

                {initStatus === 'done' && (
                  <div className="ui-stack ui-stack--sm">
                    <Badge tone="success" pill>
                      <FiCheckCircle size={11} />
                      <span>{tr('Pairing Complete', 'اكتمل الربط')}</span>
                    </Badge>
                    <p className="ui-modal-copy">{tr('Your other device now shares this encrypted Private Stream.', 'جهازك الآخر يشارك الآن نفس القناة الخاصة المشفّرة.')}</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="ui-surface--recessed ab-pair-box">
                {joinStatus === 'idle' && (
                  <form onSubmit={handleJoinPairing} className="ui-stack ui-stack--md">
                    <Input
                      type="text"
                      mono
                      label={tr('6-Digit Pairing Code', 'كود الربط من 6 أرقام')}
                      placeholder="e.g. 482-915"
                      value={enterCode}
                      onChange={(e) => setEnterCode(e.target.value)}
                      autoFocus
                    />
                    <div className="ui-row" style={{ justifyContent: 'flex-end' }}>
                      <Button
                        type="submit"
                        variant="primary"
                        size="md"
                        loading={joinLoading}
                        disabled={enterCode.replace(/\D/g, '').length !== 6}
                      >{tr('Connect Device', 'ربط الجهاز')}</Button>
                    </div>
                  </form>
                )}

                {joinStatus === 'waiting_approval' && (
                  <div className="ui-stack ui-stack--md">
                    <Badge tone="sage" pill>{tr('Waiting for Approval on Source Device...', 'في انتظار الموافقة على الجهاز الأول...')}</Badge>
                    <p className="ui-modal-copy">{tr('Check that your other device shows verification code', 'تأكد أن جهازك الآخر يعرض كود التحقق')}{' '}
                      <strong className="mono ab-sas-code">{joinVerification}</strong>{tr(' and tap', ' ثم اضغط')}{' '}
                      <strong>{tr('Approve & Sync Device', 'موافقة ومزامنة الجهاز')}</strong>.
                    </p>
                  </div>
                )}
              </div>
            )}

            {otpError && <div className="ui-field__error">{otpError}</div>}
          </div>
        ) : (
          <form onSubmit={handleChannelSubmit} className="ui-stack ui-stack--md">
            <p className="ui-modal-copy">{tr('Enter the same channel name and passphrase on any devices to derive an isolated, end-to-end encrypted Private Stream without exchanging pairing codes.', 'أدخل نفس اسم القناة والعبارة السرية على أي أجهزة للحصول على قناة خاصة معزولة ومشفّرة بدون تبادل أكواد.')}</p>
            <Input
              type="text"
              mono
              label={tr('Channel Name', 'اسم القناة')}
              placeholder={tr('e.g. anas-desk', 'مثال: anas-desk')}
              value={channelName}
              onChange={(e) => setChannelName(e.target.value)}
              autoComplete="off"
            />
            <Input
              type="password"
              mono
              label={tr('Channel Passphrase', 'العبارة السرية للقناة')}
              hint={tr('Min 6 characters', '6 خانات على الأقل')}
              placeholder={tr('Shared secret passphrase', 'عبارة سرية مشتركة')}
              value={channelPass}
              onChange={(e) => setChannelPass(e.target.value)}
              error={channelError}
            />
            <div className="ui-row" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" variant="secondary" size="sm" onClick={onClose}>{tr('Cancel', 'إلغاء')}</Button>
              <Button type="submit" variant="primary" size="sm" loading={channelLoading}>{tr('Join E2EE Channel', 'الانضمام للقناة')}</Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
