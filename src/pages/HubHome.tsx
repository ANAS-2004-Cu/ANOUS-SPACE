import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FiArrowRight, FiArrowUpRight, FiClock, FiLayers, FiExternalLink } from 'react-icons/fi';
import {
  PUBLIC_PROJECTS,
  categoryLabel,
  ProjectCategory,
  ProjectItem,
  resolveInternalTarget,
} from '../data/projects';
import { WorkspaceLayout } from '../shared/ui/WorkspaceLayout';
import { SegmentedControl, SegmentedOption } from '../shared/ui/SegmentedControl';
import { Badge } from '../shared/ui/Badge';
import { EmptyState } from '../shared/ui/EmptyState';
import {
  HeroGeometry,
  ToolEmblem,
  getAccentBadgeTone,
  getToolAccent,
} from '../shared/ui/ToolEmblem';
import { useVault } from '../shared/context/VaultContext';
import { getRecentProjectIds, recordRecentProject } from '../shared/utils/recentTools';
import { count, tr, useLang } from '../shared/i18n';

type WorkspaceFilter = 'All' | 'Tools' | 'Games' | 'Private';

export interface HubHomeProps {
  onOpenCommandPalette: () => void;
  commandPaletteOpen?: boolean;
}

export const HubHome: React.FC<HubHomeProps> = ({
  onOpenCommandPalette,
  commandPaletteOpen = false,
}) => {
  const navigate = useNavigate();
  const lang = useLang();
  const { isUnlocked, privateProjects, vaultModalOpen } = useVault();
  const [activeTab, setActiveTab] = useState<WorkspaceFilter>('All');
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    setRecentIds(getRecentProjectIds());
  }, []);

  useEffect(() => {
    if (!isUnlocked && activeTab === 'Private') {
      setActiveTab('All');
    }
  }, [isUnlocked, activeTab]);

  const allProjects = useMemo<ProjectItem[]>(() => {
    return isUnlocked ? [...PUBLIC_PROJECTS, ...privateProjects] : PUBLIC_PROJECTS;
  }, [isUnlocked, privateProjects]);

  const workspaceTools = useMemo<ProjectItem[]>(() => {
    return allProjects.filter(
      (item) => item.type === 'internal' || item.category === 'Private'
    );
  }, [allProjects]);

  const externalProjects = useMemo<ProjectItem[]>(() => {
    return allProjects.filter(
      (item) => item.type === 'external' && item.category !== 'Private'
    );
  }, [allProjects]);

  const recentTools = useMemo<ProjectItem[]>(() => {
    return recentIds
      .map((id) => allProjects.find((p) => p.id === id && p.type === 'internal'))
      .filter((p): p is ProjectItem => Boolean(p));
  }, [recentIds, allProjects]);

  const filteredTools = useMemo<ProjectItem[]>(() => {
    if (activeTab === 'All') return workspaceTools;
    return workspaceTools.filter((item) => item.category === (activeTab as ProjectCategory));
  }, [workspaceTools, activeTab]);

  const visibleExternalProjects = useMemo<ProjectItem[]>(() => {
    return activeTab === 'All' ? externalProjects : [];
  }, [activeTab, externalProjects]);

  const keyboardLaunchables = useMemo<ProjectItem[]>(() => {
    return [...filteredTools, ...visibleExternalProjects];
  }, [filteredTools, visibleExternalProjects]);

  const filterOptions: SegmentedOption<WorkspaceFilter>[] = useMemo(() => {
    const base: SegmentedOption<WorkspaceFilter>[] = [
      { value: 'All', label: tr('All', 'الكل') },
      { value: 'Tools', label: tr('Tools', 'الأدوات') },
      { value: 'Games', label: tr('Games', 'الألعاب') },
    ];
    if (isUnlocked) {
      base.push({ value: 'Private', label: tr('Private', 'خاص') });
    }
    return base;
  }, [isUnlocked, lang]);

  const handleOpenProject = useCallback(
    (item: ProjectItem) => {
      const internalTarget = resolveInternalTarget(item);
      if (item.type === 'internal' || internalTarget) {
        if (item.category !== 'Private') {
          const updated = recordRecentProject(item.id);
          setRecentIds(updated);
        }
        navigate(internalTarget || '/');
      } else if (item.externalUrl) {
        window.open(item.externalUrl, '_blank', 'noopener,noreferrer');
      }
    },
    [navigate]
  );

  // Number shortcuts (1-9) to launch visible workspace & external cards
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (commandPaletteOpen || vaultModalOpen) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key >= '1' && e.key <= '9') {
        const index = Number(e.key) - 1;
        const selected = keyboardLaunchables[index];
        if (selected) {
          e.preventDefault();
          handleOpenProject(selected);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [keyboardLaunchables, commandPaletteOpen, vaultModalOpen, handleOpenProject]);

  return (
    <WorkspaceLayout
      onOpenCommandPalette={onOpenCommandPalette}
      accent="terracotta"
      footer={
        <footer className="workspace-footer">
          <span>{tr('© 2026 Anas Gamal', '© 2026 أنس جمال')}</span>
          <div className="workspace-footer__meta">
            <span className="mono hide-on-mobile">{tr('Press 1–', 'اضغط 1–')}{Math.min(9, keyboardLaunchables.length)}{tr(' to launch · Ctrl+K to search', ' للفتح · Ctrl+K للبحث')}</span>
            <span className="mono">ANOUS-SPACE</span>
          </div>
        </footer>
      }
    >
      {/* Warm Editorial Workspace Hero */}
      <section className="hub-hero animate-enter" style={{ ['--stagger-index' as string]: 0 }}>
        <div className="hub-hero__copy">
          <span className="hub-hero__eyebrow">{tr('Anas Gamal · Workspace', 'أنس جمال · مساحة العمل')}</span>
          <h1 className="hub-hero__title">{tr('Tools & Projects', 'الأدوات والمشاريع')}</h1>
          <p className="hub-hero__subtitle">{tr('Keyboard-friendly utilities, a disposable email client, and mini-games in one fast workspace.', 'أدوات سريعة تعمل بلوحة المفاتيح، وبريد مؤقت، وألعاب خفيفة في مكان واحد.')}</p>
          <div className="hub-hero__shortcuts hide-on-mobile">
            <span className="hub-hero__shortcut-item">
              <span className="kbd-badge">1–{Math.min(9, keyboardLaunchables.length)}</span>
              <span>{tr('Quick Launch', 'تشغيل سريع')}</span>
            </span>
            <span>·</span>
            <span className="hub-hero__shortcut-item">
              <span className="kbd-badge">Ctrl K</span>
              <span>{tr('Search', 'بحث')}</span>
            </span>
          </div>
        </div>

        <HeroGeometry />
      </section>

      {/* Recent Tools Strip */}
      {recentTools.length > 0 && (
        <section
          className="hub-section animate-enter"
          aria-label={tr('Recently used tools', 'الأدوات المستخدمة مؤخرًا')}
          style={{ ['--stagger-index' as string]: 1 }}
        >
          <div className="hub-section-label">
            <span className="hub-section-label__title">
              <FiClock size={12} />
              <span>{tr('Recent', 'الأخيرة')}</span>
            </span>
          </div>

          <div className="recent-grid">
            {recentTools.map((tool, idx) => {
              const accent = getToolAccent(tool.id);
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => handleOpenProject(tool)}
                  data-accent={accent}
                  className="recent-chip animate-enter"
                  style={{ ['--stagger-index' as string]: idx + 1 }}
                >
                  <div className="ui-row ui-row--md ui-flex-1">
                    <span className="workspace-card__icon workspace-card__icon--md">
                      <ToolEmblem id={tool.id} size={15} />
                    </span>
                    <div className="ui-flex-1">
                      <div className="recent-chip__title ui-truncate">{tool.title}</div>
                      <div className="mono recent-chip__path">{tool.to}</div>
                    </div>
                  </div>
                  <FiArrowRight size={14} className="recent-chip__arrow flip-rtl" />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Workspace Mini-Apps & Utilities */}
      <section
        className="hub-section animate-enter"
        aria-label={tr('Workspace applications', 'تطبيقات مساحة العمل')}
        style={{ ['--stagger-index' as string]: 2 }}
      >
        <div className="hub-toolbar">
          <SegmentedControl
            options={filterOptions}
            value={activeTab}
            onChange={setActiveTab}
            accentActive
            ariaLabel={tr('Filter workspace tools by category', 'تصفية الأدوات حسب الفئة')}
          />

          <span className="mono ui-meta-label">
            {count(filteredTools.length, ['item', 'items'], ['عنصر واحد', 'عنصران', 'عناصر', 'عنصرًا'])}
          </span>
        </div>

        {filteredTools.length === 0 ? (
          <EmptyState
            icon={<FiLayers size={18} />}
            title={tr('No tools in this category', 'لا توجد أدوات في هذه الفئة')}
            description={tr('Switch filters or press Ctrl+K to search all workspace items.', 'غيّر الفلتر أو اضغط Ctrl+K للبحث في كل العناصر.')}
          />
        ) : (
          <div key={activeTab} className="hub-grid">
            {filteredTools.map((item, idx) => {
              const isExternal = item.type === 'external';
              const shortcutKey = idx < 9 ? String(idx + 1) : null;
              const accent = getToolAccent(item.id);
              const badgeTone = getAccentBadgeTone(accent);

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenProject(item)}
                  data-accent={accent}
                  className="workspace-card animate-enter"
                  style={{ ['--stagger-index' as string]: idx }}
                >
                  <div className="workspace-card__body">
                    <div className="workspace-card__top">
                      <div className="ui-row">
                        <span className="workspace-card__icon">
                          <ToolEmblem id={item.id} size={17} />
                        </span>
                        <Badge tone={badgeTone}>{item.badge || categoryLabel(item.category)}</Badge>
                      </div>

                      <div className="ui-row ui-row--sm">
                        <span className="mono workspace-card__category">{categoryLabel(item.category)}</span>
                        {shortcutKey && (
                          <span
                            className="kbd-badge hide-on-mobile"
                            title={tr(`Press ${shortcutKey} to launch`, `اضغط ${shortcutKey} للفتح`)}
                          >
                            {shortcutKey}
                          </span>
                        )}
                      </div>
                    </div>

                    <h2 className="workspace-card__title">{item.title}</h2>
                    <p className="workspace-card__desc">{item.description}</p>
                  </div>

                  <div className="workspace-card__footer">
                    <span>{isExternal ? tr('Open Link', 'فتح الرابط') : tr('Open', 'فتح')}</span>
                    {isExternal ? (
                      <FiArrowUpRight size={15} className="workspace-card__arrow flip-rtl" />
                    ) : (
                      <FiArrowRight size={15} className="workspace-card__arrow flip-rtl" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Extensible External Projects Section */}
      {visibleExternalProjects.length > 0 && (
        <section
          className="hub-section animate-enter"
          aria-label={tr('External projects', 'مشاريع خارجية')}
          style={{ ['--stagger-index' as string]: 4 }}
        >
          <div className="hub-section-label">
            <span className="hub-section-label__title">
              <FiExternalLink size={12} />
              <span>{tr('External Projects', 'مشاريع خارجية')}</span>
            </span>
            <span className="mono ui-meta-label">
              {count(visibleExternalProjects.length, ['link', 'links'], ['رابط واحد', 'رابطان', 'روابط', 'رابطًا'])}
            </span>
          </div>

          <div className="external-projects-list">
            {visibleExternalProjects.map((project, idx) => {
              const shortcutIndex = filteredTools.length + idx;
              const shortcutKey = shortcutIndex < 9 ? String(shortcutIndex + 1) : null;
              const accent = getToolAccent(project.id);
              const badgeTone = getAccentBadgeTone(accent);

              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => handleOpenProject(project)}
                  data-accent={accent}
                  className="external-project-card animate-enter"
                  style={{ ['--stagger-index' as string]: idx + 2 }}
                >
                  <div className="external-project-card__lead">
                    <span className="workspace-card__icon workspace-card__icon--lg">
                      <ToolEmblem id={project.id} size={20} />
                    </span>

                    <div className="ui-stack ui-stack--xs ui-flex-1">
                      <div className="ui-row ui-row--wrap">
                        <Badge tone={badgeTone}>{project.badge || tr('External', 'خارجي')}</Badge>
                        {shortcutKey && (
                          <span
                            className="kbd-badge hide-on-mobile"
                            title={tr(`Press ${shortcutKey} to launch`, `اضغط ${shortcutKey} للفتح`)}
                          >
                            {shortcutKey}
                          </span>
                        )}
                      </div>
                      <h2 className="workspace-card__title">{project.title}</h2>
                      <p className="workspace-card__desc">{project.description}</p>

                      {project.stack && project.stack.length > 0 && (
                        <div className="external-project-card__stack">
                          {project.stack.map((tech) => (
                            <span key={tech} className="stack-pill">
                              {tech}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <span className="external-project-card__cta">
                    <span>{tr('Visit GitHub', 'زيارة GitHub')}</span>
                    <FiArrowUpRight size={14} className="external-project-card__cta-arrow" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </WorkspaceLayout>
  );
};
