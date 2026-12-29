import React from 'react';
import { FiChevronDown, FiChevronUp } from 'react-icons/fi';
import { Surface } from '../../../shared/ui/Surface';
import { Button } from '../../../shared/ui/Button';
import { Badge, BadgeTone } from '../../../shared/ui/Badge';
import { MonthlyLedgerRow, formatMoney } from '../lib/simulation';
import { tr } from '../../../shared/i18n';

export interface MonthlyLedgerTableProps {
  rows: MonthlyLedgerRow[];
  safeDuration: number;
  expanded: boolean;
  onToggle: () => void;
}

export const MonthlyLedgerTable: React.FC<MonthlyLedgerTableProps> = ({
  rows,
  safeDuration,
  expanded,
  onToggle,
}) => {
  return (
    <Surface
      accent="sage"
      padded
      className="animate-enter"
      style={{ ['--stagger-index' as string]: 4 }}
    >
      <div className="ui-stack ui-stack--md">
        <div className="ui-row--between">
          <div>
            <h2 className="gameya-panel-title">{tr('Monthly fund and instalment ledger', 'الجدول التفصيلي لحركة الصندوق والأقساط شهرياً')}</h2>
            <p className="ui-section-subtitle">{tr('Shows the invested balance after each instalment, accumulated debt and month-end return from month 1 to month ', 'يوضح الرصيد المستثمر بعد القسط، المديونية المتراكمة، وعائد نهاية كل شهر من الشهر 1 إلى الشهر ')}{safeDuration}
            </p>
          </div>

          <Button type="button" variant="secondary" size="sm" onClick={onToggle}>
            {expanded ? <FiChevronUp size={14} /> : <FiChevronDown size={14} />}
            <span>
              {expanded ? tr('Hide detailed ledger', 'إخفاء الجدول التفصيلي') : tr('Show the monthly ledger', 'عرض الجدول التفصيلي لكل شهر')}
            </span>
          </Button>
        </div>

        {expanded && (
          <div className="gameya-table-wrap animate-enter" style={{ ['--stagger-index' as string]: 0 }}>
            <table className="gameya-table">
              <thead>
                <tr>
                  <th>{tr('Month #', 'رقم الشهر')}</th>
                  <th>{tr('Month & year', 'الشهر والسنة')}</th>
                  <th>{tr('Activity (day 1)', 'حركة الشهر (يوم 1)')}</th>
                  <th>{tr('Accumulated debt', 'الدين المتراكم')}</th>
                  <th>{tr('Invested (after instalment)', 'المبلغ المستثمر (بعد القسط)')}</th>
                  <th>{tr('Month return', 'عائد الشهر')}</th>
                  <th>{tr('Month-end balance', 'الرصيد آخر الشهر')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const badgeTone: BadgeTone =
                    row.actionTone === 'payout'
                      ? 'sage'
                      : row.actionTone === 'debt'
                      ? 'warning'
                      : 'neutral';

                  return (
                    <tr
                      key={row.monthNumber}
                      data-payout={row.actionTone === 'payout'}
                    >
                      <td className="mono gameya-table-cell-bold">#{row.monthNumber}</td>
                      <td className="gameya-table-cell-medium">{row.monthLabel}</td>
                      <td>
                        <Badge tone={badgeTone} pill className="gameya-badge-arabic">
                          {row.actionLabel}
                        </Badge>
                      </td>
                      <td
                        className={`mono ${
                          row.accumulatedDebt > 0
                            ? 'gameya-table-cell-debt'
                            : 'gameya-table-cell-muted'
                        }`}
                      >
                        {formatMoney(row.accumulatedDebt)}
                      </td>
                      <td className="mono gameya-table-cell-medium">
                        {formatMoney(row.investedAfterInstallment)}
                      </td>
                      <td
                        className={`mono ${
                          row.monthlyInterest > 0
                            ? 'gameya-table-cell-sage'
                            : 'gameya-table-cell-muted'
                        }`}
                      >
                        +{formatMoney(row.monthlyInterest)}
                      </td>
                      <td
                        className={`mono ${
                          row.endOfMonthBalance > 0
                            ? 'gameya-table-cell-sage'
                            : 'gameya-table-cell-bold'
                        }`}
                      >
                        {formatMoney(row.endOfMonthBalance)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Surface>
  );
};
