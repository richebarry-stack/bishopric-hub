export type FontSize = 'xs' | 'sm' | 'base' | 'lg' | 'xl' | '2xl' | '3xl';

export const FONT_SIZE_LABELS: Record<FontSize, string> = {
  xs: 'XS', sm: 'S', base: 'M', lg: 'L', xl: 'XL', '2xl': '2XL', '3xl': '3XL',
};

// All class names written as literals so the bundler can detect them
export const FONT_SIZE_CLASS: Record<FontSize, string> = {
  xs: 'text-xs', sm: 'text-sm', base: 'text-base', lg: 'text-lg',
  xl: 'text-xl', '2xl': 'text-2xl', '3xl': 'text-3xl',
};

export interface SectionConfig {
  visible: boolean;
  fontSize: FontSize;
}

export interface BishopricConfig extends SectionConfig {
  showDate: boolean;
  showSpiritualThought: boolean;
  showOpeningPrayer: boolean;
  showHandbookTopic: boolean;
  showClosingPrayer: boolean;
}

export interface MissionariesConfig extends SectionConfig {
  showStatus: boolean;
}

export interface TasksConfig extends SectionConfig {
  showAssignedTo: boolean;
}

export interface CallingsConfig extends SectionConfig {
  /** On the This Past Week card (which replaced Callings Needing Action): show who made each change. */
  showStatusBadge: boolean;
}

export interface EventsConfig extends SectionConfig {
  showDate: boolean;
}

export interface DashboardConfig {
  bishopricMeeting: BishopricConfig;
  healthNeeds: SectionConfig;
  supportNeeds: SectionConfig;
  missionaries: MissionariesConfig;
  tasks: TasksConfig;
  callings: CallingsConfig;
  events: EventsConfig;
  /** People the bishopric added from the Covenant Path page (replaced the Annual Duties panel, whose items are now in Action Items). */
  covenantPath: SectionConfig;
}

export const DEFAULT_CONFIG: DashboardConfig = {
  bishopricMeeting: {
    visible: true, fontSize: 'sm',
    showDate: true, showSpiritualThought: false, showOpeningPrayer: true, showHandbookTopic: true, showClosingPrayer: true,
  },
  healthNeeds:   { visible: true, fontSize: 'sm' },
  supportNeeds:  { visible: true, fontSize: 'sm' },
  missionaries:  { visible: true, fontSize: 'sm', showStatus: true },
  tasks:         { visible: true, fontSize: 'sm',  showAssignedTo: true },
  callings:      { visible: true, fontSize: 'sm',  showStatusBadge: true },
  events:        { visible: true, fontSize: 'sm',  showDate: true },
  covenantPath:  { visible: true, fontSize: 'sm' },
};

const CONFIG_KEY = 'dashboard_config_v1';

/** Marker for the one-time reset of every Bishopric Dashboard panel's saved font size
 * to Small (Nov 2026). The Ward Council dashboard has its own marker. */
const FONT_RESET_KEY = 'dashboard_font_reset_sm_2026_11';

/** Once per browser, set every saved panel's fontSize to 'sm' (keeping the
 * rest of the saved settings) so everyone starts from Small. */
export function resetSavedFontSizesOnce(key: string, resetKey: string): void {
  try {
    if (localStorage.getItem(resetKey)) return;
    const raw = localStorage.getItem(key);
    if (raw) {
      const saved = JSON.parse(raw) as Record<string, unknown>;
      for (const v of Object.values(saved)) {
        if (v && typeof v === 'object' && 'fontSize' in v) (v as { fontSize: FontSize }).fontSize = 'sm';
      }
      localStorage.setItem(key, JSON.stringify(saved));
    }
    localStorage.setItem(resetKey, '1');
  } catch { /* storage unavailable — defaults are already Small */ }
}

export function loadDashboardConfig(): DashboardConfig {
  try {
    resetSavedFontSizesOnce(CONFIG_KEY, FONT_RESET_KEY);
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const saved = JSON.parse(raw);
    return {
      bishopricMeeting: { ...DEFAULT_CONFIG.bishopricMeeting, ...saved.bishopricMeeting },
      healthNeeds:      { ...DEFAULT_CONFIG.healthNeeds,      ...saved.healthNeeds      },
      supportNeeds:     { ...DEFAULT_CONFIG.supportNeeds,     ...saved.supportNeeds     },
      missionaries:     { ...DEFAULT_CONFIG.missionaries,     ...saved.missionaries     },
      tasks:            { ...DEFAULT_CONFIG.tasks,            ...saved.tasks            },
      callings:         { ...DEFAULT_CONFIG.callings,         ...saved.callings         },
      events:           { ...DEFAULT_CONFIG.events,           ...saved.events           },
      covenantPath:     { ...DEFAULT_CONFIG.covenantPath,     ...saved.covenantPath     },
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveDashboardConfig(config: DashboardConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}
