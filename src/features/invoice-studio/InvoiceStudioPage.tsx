import React, { useCallback, useEffect, useState } from 'react';
import { FiArchive, FiEdit3, FiSettings } from 'react-icons/fi';
import { WorkspaceLayout } from '../../shared/ui/WorkspaceLayout';
import { ToolBanner } from '../../shared/ui/ToolBanner';
import { SegmentedControl, SegmentedOption } from '../../shared/ui/SegmentedControl';
import { useAlert } from '../../shared/context/AlertContext';
import { useInvoiceStudio } from './hooks/useInvoiceStudio';
import { exportQuotationImage, exportQuotationPdf } from './lib/exportInvoice';
import { QuotationToolbar } from './components/QuotationToolbar';
import { QuotationEditor } from './components/QuotationEditor';
import { PrintPortal } from './components/PrintTemplate';
import { PreviewModal } from './components/PreviewModal';
import { ArchivePanel } from './components/ArchivePanel';
import { SettingsPanel } from './components/SettingsPanel';
import { tr } from '../../shared/i18n';

type StudioTab = 'editor' | 'archive' | 'settings';

export interface InvoiceStudioPageProps {
  onOpenCommandPalette: () => void;
}

export const InvoiceStudioPage: React.FC<InvoiceStudioPageProps> = ({
  onOpenCommandPalette,
}) => {
  const { showAlert, showToast } = useAlert();
  const studio = useInvoiceStudio();

  const [activeTab, setActiveTab] = useState<StudioTab>('editor');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null);

  const tabOptions: SegmentedOption<StudioTab>[] = [
    {
      value: 'editor',
      label: (
        <span className="ui-row ui-row--sm">
          <FiEdit3 size={13} />
          <span>{tr('Editor', 'المحرر')}</span>
        </span>
      ),
    },
    {
      value: 'archive',
      label: (
        <span className="ui-row ui-row--sm">
          <FiArchive size={13} />
          <span>{tr('Archive (', 'الأرشيف (')}{studio.archive.length})</span>
        </span>
      ),
    },
    {
      value: 'settings',
      label: (
        <span className="ui-row ui-row--sm">
          <FiSettings size={13} />
          <span>{tr('Settings', 'الإعدادات')}</span>
        </span>
      ),
    },
  ];

  const handleSaveArchive = useCallback(() => {
    studio.saveToArchive();
    showToast({
      type: 'success',
      title: tr('Saved to archive', 'تم الحفظ في الأرشيف'),
      message: tr('The quotation was saved to the archive.', 'تم حفظ عرض السعر في الأرشيف بنجاح.'),
    });
  }, [studio, showToast]);

  const confirmDiscardIfNeeded = useCallback(
    (title: string, message: string, onProceed: () => void) => {
      if (!studio.isDirty) {
        onProceed();
        return;
      }
      showAlert(title, message, [
        { text: tr('Cancel', 'إلغاء'), style: 'cancel' },
        {
          text: tr('Save and continue', 'حفظ ثم متابعة'),
          style: 'default',
          onPress: () => {
            studio.saveToArchive();
            onProceed();
          },
        },
        {
          text: tr('Discard changes', 'تجاهل التعديلات'),
          style: 'destructive',
          onPress: onProceed,
        },
      ]);
    },
    [studio, showAlert]
  );

  const handleNewQuotation = useCallback(() => {
    confirmDiscardIfNeeded(
      tr('Start a new quotation?', 'بدء عرض سعر جديد؟'),
      tr('You have unsaved changes. Save them before creating a new quotation?', 'لديك تعديلات غير محفوظة في العرض الحالي. هل تريد حفظه قبل إنشاء عرض جديد؟'),
      () => {
        studio.startNewQuotation();
        setActiveTab('editor');
        showToast({
          type: 'info',
          title: tr('New quotation', 'عرض سعر جديد'),
          message: tr('A new quotation is ready.', 'تم تجهيز عرض سعر جديد.'),
        });
      }
    );
  }, [confirmDiscardIfNeeded, studio, showToast]);

  const handleLoadFromArchive = useCallback(
    (id: string) => {
      confirmDiscardIfNeeded(
        tr('Open an archived quotation?', 'فتح عرض من الأرشيف؟'),
        tr('You have unsaved changes. Save them before loading?', 'لديك تعديلات غير محفوظة في العرض الحالي. هل تريد حفظها قبل التحميل؟'),
        () => {
          if (studio.loadFromArchive(id)) {
            setActiveTab('editor');
            showToast({
              type: 'success',
              title: tr('Quotation loaded', 'تم تحميل العرض'),
              message: tr('You can edit or export it now.', 'يمكنك التعديل أو التصدير الآن.'),
            });
          }
        }
      );
    },
    [confirmDiscardIfNeeded, studio, showToast]
  );

  const handleDuplicateFromArchive = useCallback(
    (id: string) => {
      const copy = studio.duplicateFromArchive(id);
      if (copy) {
        showToast({
          type: 'success',
          title: tr('Quotation duplicated', 'تم نسخ العرض'),
          message: tr('A new copy was added to the archive.', 'تم إنشاء نسخة جديدة في الأرشيف.'),
        });
      }
    },
    [studio, showToast]
  );

  const handleDeleteFromArchive = useCallback(
    (id: string) => {
      showAlert(
        tr('Delete from archive', 'حذف من الأرشيف'),
        tr('Permanently delete this quotation from the archive?', 'هل أنت متأكد من حذف عرض السعر هذا نهائياً من الأرشيف؟'),
        [
          { text: tr('Cancel', 'إلغاء'), style: 'cancel' },
          {
            text: tr('Delete', 'حذف'),
            style: 'destructive',
            onPress: () => {
              studio.deleteFromArchive(id);
              showToast({
                type: 'info',
                title: tr('Deleted', 'تم الحذف'),
                message: tr('The quotation was removed from the archive.', 'تم إزالة العرض من الأرشيف.'),
              });
            },
          },
        ]
      );
    },
    [studio, showAlert, showToast]
  );

  const handleDeleteSelected = useCallback(() => {
    const count = studio.selectedIds.length;
    if (studio.deleteSelectedItems()) {
      showToast({
        type: 'info',
        title: tr('Items deleted', 'تم حذف الأصناف'),
        message: tr(`Deleted ${count} selected items.`, `تم حذف ${count} من الأصناف المحددة.`),
      });
    }
  }, [studio, showToast]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const handleExportPng = useCallback(async () => {
    if (exporting) return;
    setExporting('png');
    try {
      await exportQuotationImage(studio.quotation, studio.settings);
      showToast({
        type: 'success',
        title: tr('Image exported', 'تم تصدير الصورة'),
        message: tr('The quotation image (PNG) was downloaded.', 'تم تنزيل صورة عرض السعر (PNG) بنجاح.'),
      });
    } catch {
      showToast({
        type: 'error',
        title: tr('Image export failed', 'تعذر تصدير الصورة'),
        message: tr('Something went wrong while preparing the PNG.', 'حدث خطأ أثناء تجهيز ملف PNG.'),
      });
    } finally {
      setExporting(null);
    }
  }, [exporting, studio.quotation, studio.settings, showToast]);

  const handleExportPdf = useCallback(async () => {
    if (exporting) return;
    setExporting('pdf');
    try {
      await exportQuotationPdf(studio.quotation, studio.settings);
      showToast({
        type: 'success',
        title: tr('PDF exported', 'تم تصدير PDF'),
        message: tr('The quotation PDF was downloaded.', 'تم تنزيل ملف عرض السعر (PDF) بنجاح.'),
      });
    } catch {
      showToast({
        type: 'error',
        title: tr('PDF export failed', 'تعذر تصدير PDF'),
        message: tr('Something went wrong while creating the PDF.', 'حدث خطأ أثناء إنشاء ملف PDF.'),
      });
    } finally {
      setExporting(null);
    }
  }, [exporting, studio.quotation, studio.settings, showToast]);

  // Global keyboard shortcuts inside the studio
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      const key = event.key.toLowerCase();

      if (key === 'p') {
        event.preventDefault();
        handlePrint();
      } else if (key === 'e') {
        event.preventDefault();
        void handleExportPdf();
      } else if (key === 'i' && event.shiftKey) {
        event.preventDefault();
        void handleExportPng();
      } else if (key === 's') {
        event.preventDefault();
        handleSaveArchive();
      } else if (key === 'z' || key === 'y') {
        const activeEl = document.activeElement;
        const isTypingInField =
          activeEl instanceof HTMLInputElement ||
          activeEl instanceof HTMLTextAreaElement ||
          activeEl instanceof HTMLSelectElement;
        if (isTypingInField) return;

        if (key === 'z' && !event.shiftKey) {
          event.preventDefault();
          studio.undo();
        } else {
          event.preventDefault();
          studio.redo();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePrint, handleExportPdf, handleExportPng, handleSaveArchive, studio]);

  return (
    <WorkspaceLayout
      onOpenCommandPalette={onOpenCommandPalette}
      subtitle={tr('Quotation Studio', 'استوديو عروض الأسعار')}
      accent="ochre"
      width="wide"
      mainClassName="rtl-arabic"
    >
      <ToolBanner
        toolId="invoice-studio"
        accent="ochre"
        eyebrow={tr('Quotation Studio · A4 & PDF', 'استوديو عروض الأسعار · A4 & PDF')}
        title={tr('Professional quotation builder', 'منشئ عروض الأسعار الاحترافي')}
        description={tr('Quick quotations with tax calculation, local archive, A4 printing, and PDF and PNG export.', 'إعداد عروض الأسعار السريعة بحساب الضريبة، الأرشفة المحلية، الطباعة القياسية A4، وتصدير PDF وصورة PNG بخط Cairo.')}
        actions={
          <SegmentedControl
            options={tabOptions}
            value={activeTab}
            onChange={setActiveTab}
            accentActive
            ariaLabel={tr('Quotation studio sections', 'أقسام استوديو عروض الأسعار')}
          />
        }
      />

      {activeTab === 'editor' && (
        <>
          <QuotationToolbar
            selectedCount={studio.selectedIds.length}
            canUndo={studio.canUndo}
            canRedo={studio.canRedo}
            isDirty={studio.isDirty}
            exporting={exporting}
            onAddItem={studio.addItem}
            onDeleteSelected={handleDeleteSelected}
            onPreview={() => setPreviewOpen(true)}
            onPrint={handlePrint}
            onExportPng={() => void handleExportPng()}
            onExportPdf={() => void handleExportPdf()}
            onSaveArchive={handleSaveArchive}
            onNewQuotation={handleNewQuotation}
            onUndo={studio.undo}
            onRedo={studio.redo}
          />

          <QuotationEditor
            quotation={studio.quotation}
            settings={studio.settings}
            selectedIds={studio.selectedIds}
            onPatchQuotation={studio.patchQuotation}
            onAddItem={studio.addItem}
            onUpdateItem={studio.updateItem}
            onDuplicateItem={studio.duplicateItem}
            onRemoveItem={studio.removeItem}
            onMoveItem={studio.moveItem}
            onToggleSelect={studio.toggleSelectItem}
            onToggleSelectAll={studio.toggleSelectAll}
          />

          <p className="qs-shortcuts-hint no-print">{tr('Keyboard shortcuts: Ctrl+S save · Ctrl+P print · Ctrl+E export PDF · Ctrl+Shift+I export image', 'اختصارات لوحة المفاتيح: Ctrl+S حفظ بالأرشيف · Ctrl+P طباعة · Ctrl+E تصدير PDF · Ctrl+Shift+I تصدير صورة')}</p>
        </>
      )}

      {activeTab === 'archive' && (
        <ArchivePanel
          archive={studio.archive}
          activeId={studio.quotation.id}
          settings={studio.settings}
          onLoad={handleLoadFromArchive}
          onDuplicate={(id) => handleDuplicateFromArchive(id)}
          onDelete={handleDeleteFromArchive}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsPanel
          settings={studio.settings}
          onUpdateSettings={studio.updateSettings}
          onApplyDefaultsToCurrent={() => {
            studio.applySettingsDefaultsToCurrent();
            showToast({
              type: 'success',
              title: tr('Applied', 'تم التطبيق'),
              message: tr('Tax rate and notes were updated on the current quotation.', 'تم تحديث نسبة الضريبة والملاحظات في العرض الحالي.'),
            });
          }}
          onResetSettings={() => {
            showAlert(
              tr('Restore default settings', 'استرجاع الإعدادات الافتراضية'),
              tr('Reset all company and unit settings to their defaults?', 'هل تريد إعادة تعيين جميع إعدادات الشركة والوحدات إلى القيم الافتراضية؟'),
              [
                { text: tr('Cancel', 'إلغاء'), style: 'cancel' },
                {
                  text: tr('Restore', 'استرجاع'),
                  style: 'destructive',
                  onPress: () => {
                    studio.resetSettings();
                    showToast({
                      type: 'info',
                      title: tr('Restored', 'تم الاسترجاع'),
                      message: tr('Default settings were restored.', 'تمت استعادة الإعدادات الافتراضية.'),
                    });
                  },
                },
              ]
            );
          }}
        />
      )}

      <PrintPortal quotation={studio.quotation} settings={studio.settings} />

      <PreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        quotation={studio.quotation}
        settings={studio.settings}
        exporting={exporting}
        onPrint={handlePrint}
        onExportPng={() => void handleExportPng()}
        onExportPdf={() => void handleExportPdf()}
      />
    </WorkspaceLayout>
  );
};
