import { formatBytes, formatCountdown } from './contentDetect';
import type { TransferProgress } from './transfer';
import { tr } from '../../../shared/i18n';

export function percentOf({ loaded, total }: TransferProgress): number {
  return total > 0 ? Math.round((loaded / total) * 100) : 0;
}

export function describeProgress(verb: string, p: TransferProgress): string {
  const base = `${verb} ${formatBytes(p.loaded)} of ${formatBytes(p.total)}`;
  if (p.bytesPerSecond <= 0) return base;
  const etaMs = ((p.total - p.loaded) / p.bytesPerSecond) * 1000;
  const eta = etaMs >= 1000 ? tr(` · ${formatCountdown(etaMs, 0)} left`, ` · متبقي ${formatCountdown(etaMs, 0)}`) : '';
  return `${base} · ${formatBytes(p.bytesPerSecond)}/s${eta}`;
}
