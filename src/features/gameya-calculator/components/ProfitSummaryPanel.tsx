import React from 'react';
import { Surface } from '../../../shared/ui/Surface';
import { Badge } from '../../../shared/ui/Badge';
import { PayoutMode, SimulationResult, formatMoney } from '../lib/simulation';
import { tr } from '../../../shared/i18n';

export interface ProfitSummaryPanelProps {
  simulation: SimulationResult;
  payoutMode: PayoutMode;
  safeDuration: number;
  safeFullMonth: number;
  safeFirstHalf: number;
  safeSecondHalf: number;
  monthlyRatePercent: string;
}

export const ProfitSummaryPanel: React.FC<ProfitSummaryPanelProps> = ({
  simulation,
  payoutMode,
  safeDuration,
  safeFullMonth,
  safeFirstHalf,
  safeSecondHalf,
  monthlyRatePercent,
}) => {
  const isPositiveProfit = simulation.netProfit > 0.005;
  const amountModifier = isPositiveProfit
    ? 'gameya-hero-amount--profit'
    : simulation.netProfit < 0
    ? 'gameya-hero-amount--loss'
    : '';

  return (
    <Surface
      variant={isPositiveProfit ? 'accent' : 'elevated'}
      accent="sage"
      padded
      className="animate-enter"
      style={{ ['--stagger-index' as string]: 2 }}
    >
      <div className="ui-stack ui-stack--lg">
        <div className="ui-row--between">
          <span className="gameya-panel-title">{tr('Return and net profit summary', 'ملخص العائد وصافي الربح')}</span>
          <Badge tone={isPositiveProfit ? 'sage' : 'neutral'} pill>
            {payoutMode === 'full'
              ? tr(`Paid out in month ${safeFullMonth}`, `قبض الشهر ${safeFullMonth}`)
              : tr(`Paid out in months ${safeFirstHalf} and ${safeSecondHalf}`, `قبض الشهر ${safeFirstHalf} و ${safeSecondHalf}`)}
          </Badge>
        </div>

        {/* Hero Net Profit Box */}
        <div
          className={[
            'gameya-hero-well',
            isPositiveProfit ? 'gameya-hero-well--profit' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <span className="gameya-hero-label">{tr('Final net profit at the end of the jameya', 'صافي الربح النهائي في نهاية الجمعية')}</span>
          <div className={`mono gameya-hero-amount ${amountModifier}`}>
            {formatMoney(simulation.netProfit)}
          </div>
          <span className="gameya-hero-sub">{tr('After paying every instalment in full (', 'بعد سداد جميع أقساط الجمعية بالكامل (')}{safeDuration}{tr(' instalments =', ' أقساط =')}{' '}
            <span className="mono">{formatMoney(simulation.totalAssociationAmount)}</span>)
          </span>
        </div>

        {/* Secondary KPI Cards */}
        <div className="gameya-kpis-grid">
          <Surface
            as="div"
            variant="recessed"
            padded={false}
            className="gameya-kpi-well"
          >
            <span className="gameya-kpi-label">{tr('Total returns earned', 'إجمالي العوائد المكتسبة')}</span>
            <span className="mono gameya-kpi-value gameya-kpi-value--sage">
              {formatMoney(simulation.totalInterest)}
            </span>
            <span className="gameya-kpi-hint">{tr('Sum of the fund\'s monthly profits', 'مجموع أرباح الصندوق الشهرية')}</span>
          </Surface>

          <Surface
            as="div"
            variant="recessed"
            padded={false}
            className="gameya-kpi-well"
          >
            <span className="gameya-kpi-label">{tr('Net amount entering the fund at payout', 'صافي المبلغ الداخل للصندوق عند القبض')}</span>
            <span className="mono gameya-kpi-value">
              {formatMoney(simulation.netEnteredFundAtPayout)}
            </span>
            <span className="gameya-kpi-hint">{tr('After deducting previous debt and this month\'s instalment', 'بعد خصم المديونية السابقة وقسط الشهر')}</span>
          </Surface>
        </div>

        {/* Rule Summary Box */}
        <Surface as="div" variant="recessed" padded={false} className="gameya-rule-box">
          <strong className="gameya-summary-val">{tr('How it works (1st of every month):', 'آلية الحساب (يوم 1 من كل شهر):')}</strong>{tr(' In the payout month the amount enters the fund, any accumulated debt is repaid first, the current instalment is deducted, then the rest is invested at a monthly compound return (', ' عند حلول شهر القبض يُضاف المبلغ للصندوق، ثم تُسدد أي أقساط سابقة متراكمة كمديونية أولاً، ويُخصم قسط الشهر الحالي، ثم يُستثمر الرصيد المتبقي بعائد شهري مركب (')}<span className="mono">{monthlyRatePercent}%</span>).
        </Surface>
      </div>
    </Surface>
  );
};
