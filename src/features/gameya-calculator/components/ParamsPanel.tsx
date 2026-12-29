import React from 'react';
import { FiCalendar, FiDollarSign, FiPercent, FiLayers } from 'react-icons/fi';
import { Surface } from '../../../shared/ui/Surface';
import { Input, Select } from '../../../shared/ui/Input';
import { Badge } from '../../../shared/ui/Badge';
import { SegmentedControl } from '../../../shared/ui/SegmentedControl';
import {
  MONTH_INDEXES,
  monthName,
  PayoutMode,
  formatMoney,
  getMonthYearLabel,
} from '../lib/simulation';
import { tr } from '../../../shared/i18n';

export interface ParamsPanelProps {
  startMonth: number;
  startYear: number;
  duration: number;
  safeDuration: number;
  installment: number;
  annualRate: number;
  payoutMode: PayoutMode;
  safeFullMonth: number;
  safeFirstHalf: number;
  safeSecondHalf: number;
  startLabel: string;
  endLabel: string;
  monthlyRatePercent: string;
  totalAssociationAmount: number;
  onStartMonthChange: (val: number) => void;
  onStartYearChange: (val: number) => void;
  onDurationChange: (val: number) => void;
  onInstallmentChange: (val: number) => void;
  onAnnualRateChange: (val: number) => void;
  onPayoutModeChange: (mode: PayoutMode) => void;
  onFullPayoutMonthChange: (val: number) => void;
  onFirstHalfMonthChange: (val: number) => void;
  onSecondHalfMonthChange: (val: number) => void;
}

export const ParamsPanel: React.FC<ParamsPanelProps> = ({
  startMonth,
  startYear,
  duration,
  safeDuration,
  installment,
  annualRate,
  payoutMode,
  safeFullMonth,
  safeFirstHalf,
  safeSecondHalf,
  startLabel,
  endLabel,
  monthlyRatePercent,
  totalAssociationAmount,
  onStartMonthChange,
  onStartYearChange,
  onDurationChange,
  onInstallmentChange,
  onAnnualRateChange,
  onPayoutModeChange,
  onFullPayoutMonthChange,
  onFirstHalfMonthChange,
  onSecondHalfMonthChange,
}) => {
  return (
    <Surface
      accent="sage"
      padded
      className="animate-enter"
      style={{ ['--stagger-index' as string]: 1 }}
    >
      <div className="ui-stack ui-stack--lg">
        <div className="gameya-panel-header">
          <span className="gameya-panel-title">{tr('Jameya and return settings', 'بيانات الجمعية والعائد')}</span>
          <Badge tone="sage" pill>{tr('Updates live', 'تحديث فوري')}</Badge>
        </div>

        {/* 1. بداية الجمعية */}
        <div className="ui-field">
          <span className="ui-field__label">
            <FiCalendar size={14} className="gameya-sage-icon" />
            <span>{tr('Jameya start (month and year)', 'بداية الجمعية (الشهر والسنة)')}</span>
          </span>
          <div className="gameya-date-grid">
            <Select
              value={startMonth}
              onChange={(e) => onStartMonthChange(Number(e.target.value))}
              aria-label={tr('Start month', 'شهر البداية')}
            >
              {MONTH_INDEXES.map((idx) => (
                <option key={monthName(idx)} value={idx}>
                  {monthName(idx)}
                </option>
              ))}
            </Select>

            <Input
              type="number"
              mono
              min={2020}
              max={2050}
              value={startYear}
              onChange={(e) => onStartYearChange(Number(e.target.value) || 2026)}
              aria-label={tr('Start year', 'سنة البداية')}
              className="gameya-year-input"
            />
          </div>
        </div>

        {/* 2. مدة الجمعية بالشهور */}
        <div className="ui-stack ui-stack--sm">
          <Input
            id="gameya-duration"
            label={tr('Duration in months', 'مدة الجمعية بالشهور')}
            hint={tr('2 to 60 months', 'من 2 إلى 60 شهراً')}
            type="number"
            mono
            min={2}
            max={60}
            value={duration}
            onChange={(e) => {
              const val = Number(e.target.value);
              onDurationChange(Number.isNaN(val) ? 2 : val);
            }}
            className="gameya-input-bold"
          />

          <Surface
            as="div"
            variant="recessed"
            padded={false}
            className="gameya-summary-well"
          >
            <div className="gameya-summary-row">
              <span className="gameya-summary-label">{tr('Jameya period:', 'فترة الجمعية:')}</span>
              <span className="gameya-summary-val">{tr('from ', 'من ')}{startLabel}{tr(' to ', ' إلى ')}{endLabel} ({safeDuration}{tr(' months)', ' شهور)')}</span>
            </div>
            <div className="gameya-summary-row">
              <span className="gameya-summary-label">{tr('Total payout (months × instalment):', 'إجمالي قبض الجمعية (المدة × القسط):')}</span>
              <span className="mono gameya-sage-text">
                {formatMoney(totalAssociationAmount)}
              </span>
            </div>
          </Surface>
        </div>

        {/* 3. قيمة القسط الشهري */}
        <Input
          id="gameya-installment"
          label={
            <>
              <FiDollarSign size={14} className="gameya-sage-icon" />
              <span>{tr('Monthly instalment per share (EGP)', 'قيمة القسط الشهري / الاسم (ج.م)')}</span>
            </>
          }
          type="number"
          mono
          min={0}
          step={100}
          value={installment}
          onChange={(e) => onInstallmentChange(Math.max(0, Number(e.target.value) || 0))}
          className="gameya-input-bold"
        />

        {/* 4. نسبة العائد السنوي المتوقعة % */}
        <div className="ui-stack ui-stack--xs">
          <Input
            id="gameya-rate"
            label={
              <>
                <FiPercent size={14} className="gameya-sage-icon" />
                <span>{tr('Expected annual return %', 'نسبة العائد السنوي المتوقعة %')}</span>
              </>
            }
            hint={
              <span className="mono gameya-sage-text">{monthlyRatePercent}{tr('% per month', '% شهرياً')}</span>
            }
            type="number"
            mono
            min={0}
            max={100}
            step={0.5}
            value={annualRate}
            onChange={(e) => onAnnualRateChange(Math.max(0, Number(e.target.value) || 0))}
            className="gameya-input-bold"
          />
          <span className="ui-section-subtitle">{tr('Returns compound monthly (annual rate ÷ 12) and are added to the fund at the end of each month.', 'يُحسب العائد شهرياً بشكل مركب (العائد السنوي ÷ 12) ويُضاف لرصيد الصندوق آخر كل شهر.')}</span>
        </div>

        {/* 5. نظام القبض */}
        <div className="ui-stack ui-stack--sm">
          <span className="ui-field__label">
            <FiLayers size={14} className="gameya-sage-icon" />
            <span>{tr('Payout plan', 'نظام القبض')}</span>
          </span>

          <SegmentedControl<PayoutMode>
            equalWidth
            accentActive
            ariaLabel={tr('Payout plan', 'نظام القبض')}
            value={payoutMode}
            onChange={onPayoutModeChange}
            options={[
              { value: 'full', label: tr('Full payout - 100%', 'قبض كامل - 100%') },
              { value: 'split', label: tr('Split payout - 50% + 50%', 'قبض مقسم - 50% + 50%') },
            ]}
          />

          {payoutMode === 'full' ? (
            <Select
              label={tr(`Full payout month (100% = ${formatMoney(totalAssociationAmount)})`, `شهر القبض الكامل (100% = ${formatMoney(totalAssociationAmount)})`)}
              value={safeFullMonth}
              onChange={(e) => onFullPayoutMonthChange(Number(e.target.value))}
            >
              {Array.from({ length: safeDuration }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>{tr('Month ', 'الشهر ')}{m} - {getMonthYearLabel(startMonth, startYear, m - 1)}
                </option>
              ))}
            </Select>
          ) : (
            <div className="ui-stack ui-stack--sm">
              <Select
                label={tr(`First payment month (50% = ${formatMoney(totalAssociationAmount / 2)})`, `شهر الدفعة الأولى (50% = ${formatMoney(totalAssociationAmount / 2)})`)}
                value={safeFirstHalf}
                onChange={(e) => onFirstHalfMonthChange(Number(e.target.value))}
              >
                {Array.from({ length: safeDuration - 1 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>{tr('Month ', 'الشهر ')}{m} - {getMonthYearLabel(startMonth, startYear, m - 1)}
                  </option>
                ))}
              </Select>

              <Select
                label={tr(`Second payment month (50% = ${formatMoney(totalAssociationAmount / 2)})`, `شهر الدفعة الثانية (50% = ${formatMoney(totalAssociationAmount / 2)})`)}
                value={safeSecondHalf}
                onChange={(e) => onSecondHalfMonthChange(Number(e.target.value))}
              >
                {Array.from({ length: safeDuration }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m} disabled={m <= safeFirstHalf}>{tr('Month ', 'الشهر ')}{m} - {getMonthYearLabel(startMonth, startYear, m - 1)}
                    {m <= safeFirstHalf ? tr(' (unavailable - must come after the first payment)', ' (غير متاح - يجب أن يلي الدفعة الأولى)') : ''}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
      </div>
    </Surface>
  );
};
