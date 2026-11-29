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
} from '../apiClient';
import { formatCountdown } from '../contentDetect';
import {
  decryptJsonEnvelope,
  deriveEcdhPairingKey,
  encryptJsonEnvelope,
  generateEcdhKeyPair,
} from '../crypto';
import { StreamProfile } from '../types';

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
      setOtpError(err instanceof Error ? err.message : 'Unable to start pairing session.');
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
        setOtpError('Pairing code expired. Generate a new code to try again.');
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
        title: 'Device Linked',
        message: 'Encrypted stream key transferred securely via ECDH.',
        type: 'success',
      });
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Unable to approve device.');
    } finally {
      setApproving(false);
    }
  };

  // Device B: Join pairing session with 6-digit code
  const handleJoinPairing = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = enterCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setOtpError('Enter the 6-digit code shown on your other device.');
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
      setOtpError(err instanceof Error ? err.message : 'Pairing code not found or expired.');
    } finally {
      setJoinLoading(false);
    }
  };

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
            title: 'Stream Linked',
            message: 'This device is now synced with your E2EE Private Stream.',
            type: 'success',
          });
          onClose();
        }
      } catch {
        setOtpError('Pairing session expired before approval.');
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
        title: 'Channel Connected',
        message: `Joined E2EE stream #${channelName.trim()}`,
        type: 'success',
      });
      setChannelName('');
      setChannelPass('');
      onClose();
    } else {
      setChannelError(res.error || 'Could not join custom channel.');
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
          <span>Link Devices · Private Stream</span>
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
                  <span>6-Digit One-Time Code</span>
                </>
              ),
            },
            {
              value: 'channel' as ModalTab,
              label: (
                <>
                  <FiHash size={13} />
                  <span>Channel + Passphrase</span>
                </>
              ),
            },
          ]}
          value={tab}
          onChange={setTab}
          equalWidth
          accentActive
          ariaLabel="Choose device linking method"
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
              >
                Share This Stream
              </button>
              <button
                type="button"
                className={['ab-pill', otpRole === 'enter' ? 'ab-pill--active' : ''].join(' ')}
                onClick={() => {
                  setOtpRole('enter');
                  setOtpError(null);
                }}
              >
                Enter Code From Another Device
              </button>
            </div>

            {otpRole === 'generate' ? (
              <div className="ui-surface--recessed ab-pair-box">
                {initStatus === 'idle' && (
                  <div className="ui-stack ui-stack--md">
                    <p className="ui-modal-copy">
                      Generate a short-lived 6-digit pairing code for{' '}
                      <strong>{profile?.label || 'this stream'}</strong>. Key exchange uses
                      end-to-end ECDH P-256 so the server never sees your stream secret.
                    </p>
                    <div>
                      <Button variant="primary" size="md" onClick={handleStartGenerate} loading={genLoading}>
                        <FiShield size={14} />
                        <span>Generate 6-Digit Pairing Code</span>
                      </Button>
                    </div>
                  </div>
                )}

                {initStatus === 'waiting' && (
                  <div className="ui-stack ui-stack--md">
                    <div className="ui-row--between">
                      <Badge tone="accent" pill>Waiting for other device...</Badge>
                      <span className="mono ui-meta-label">
                        Expires in {formatCountdown(expiresAt, now)}
                      </span>
                    </div>
                    <div className="ui-row--between">
                      <div className="mono ab-receipt__big-code">{displayCode}</div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          void copyText(pairCode);
                          showToast({ title: 'Copied', message: displayCode, type: 'success' });
                        }}
                      >
                        <FiCopy size={13} />
                        <span>Copy</span>
                      </Button>
                    </div>
                    <p className="ui-field__hint">
                      Open AirBridge → Private Stream → Link Devices on your second device and enter this code.
                    </p>
                  </div>
                )}

                {initStatus === 'confirm' && (
                  <div className="ui-stack ui-stack--md">
                    <Badge tone="sage" pill>
                      <FiShield size={11} />
                      <span>Device Connected · Verify Fingerprint</span>
                    </Badge>
                    <p className="ui-modal-copy">
                      Confirm both devices show matching verification code{' '}
                      <strong className="mono ab-sas-code">{verificationCode}</strong>, then approve:
                    </p>
                    <div className="ui-row ui-row--sm">
                      <Button variant="primary" size="md" onClick={handleApproveDevice} loading={approving}>
                        <FiCheckCircle size={14} />
                        <span>Approve &amp; Sync Device</span>
                      </Button>
                      <Button variant="secondary" size="md" onClick={() => setInitStatus('idle')}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {initStatus === 'done' && (
                  <div className="ui-stack ui-stack--sm">
                    <Badge tone="success" pill>
                      <FiCheckCircle size={11} />
                      <span>Pairing Complete</span>
                    </Badge>
                    <p className="ui-modal-copy">
                      Your other device now shares this encrypted Private Stream.
                    </p>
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
                      label="6-Digit Pairing Code"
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
                      >
                        Connect Device
                      </Button>
                    </div>
                  </form>
                )}

                {joinStatus === 'waiting_approval' && (
                  <div className="ui-stack ui-stack--md">
                    <Badge tone="sage" pill>Waiting for Approval on Source Device...</Badge>
                    <p className="ui-modal-copy">
                      Check that your other device shows verification code{' '}
                      <strong className="mono ab-sas-code">{joinVerification}</strong> and tap{' '}
                      <strong>Approve &amp; Sync Device</strong>.
                    </p>
                  </div>
                )}
              </div>
            )}

            {otpError && <div className="ui-field__error">{otpError}</div>}
          </div>
        ) : (
          <form onSubmit={handleChannelSubmit} className="ui-stack ui-stack--md">
            <p className="ui-modal-copy">
              Enter the same channel name and passphrase on any devices to derive an isolated,
              end-to-end encrypted Private Stream without exchanging pairing codes.
            </p>
            <Input
              type="text"
              mono
              label="Channel Name"
              placeholder="e.g. anas-desk"
              value={channelName}
              onChange={(e) => setChannelName(e.target.value)}
              autoComplete="off"
            />
            <Input
              type="password"
              mono
              label="Channel Passphrase"
              hint="Min 6 characters"
              placeholder="Shared secret passphrase"
              value={channelPass}
              onChange={(e) => setChannelPass(e.target.value)}
              error={channelError}
            />
            <div className="ui-row" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" variant="secondary" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={channelLoading}>
                Join E2EE Channel
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
