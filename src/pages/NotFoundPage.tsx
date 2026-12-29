import React from 'react';
import { useNavigate } from 'react-router-dom';
import { FiCompass } from 'react-icons/fi';
import { WorkspaceLayout } from '../shared/ui/WorkspaceLayout';
import { EmptyState } from '../shared/ui/EmptyState';
import { Button } from '../shared/ui/Button';
import { tr } from '../shared/i18n';

export const NotFoundPage: React.FC<{ onOpenCommandPalette: () => void }> = ({
  onOpenCommandPalette,
}) => {
  const navigate = useNavigate();

  return (
    <WorkspaceLayout onOpenCommandPalette={onOpenCommandPalette} subtitle="404">
      <EmptyState
        icon={<FiCompass size={22} />}
        title={tr('Page not found', 'الصفحة غير موجودة')}
        description={tr(
          'The link may be mistyped, or the page has moved.',
          'ربما الرابط مكتوب بشكل خاطئ أو أن الصفحة انتقلت.'
        )}
        action={
          <Button variant="secondary" onClick={() => navigate('/')}>
            {tr('Back to hub', 'العودة للرئيسية')}
          </Button>
        }
      />
    </WorkspaceLayout>
  );
};
