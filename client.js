window.__ModuleLoader__.load({
  id: 'dsh-window-controls',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'window-bounds';
    const API = '/window-bounds/api';
    const MIN_WIDTH = 520;
    const MIN_HEIGHT = 600;
    const POLL_MS = 1800;

    const EN = {
      navLabel: 'Window',
      title: 'Window controls',
      subtitle: 'Set the size and position of the DeepSeek Harness desktop window, and remember it for next time.',
      current: 'Now',
      screen: 'Screen',
      maximized: 'maximised',
      unavailable: 'No desktop window was found. Window controls only work inside the desktop app.',
      sectionBounds: 'Position and size',
      labelX: 'X',
      labelY: 'Y',
      labelWidth: 'Width',
      labelHeight: 'Height',
      apply: 'Apply',
      center: 'Centre',
      fill: 'Fill screen',
      unmaximise: 'Restore',
      boundsHint: `Minimum ${MIN_WIDTH} × ${MIN_HEIGHT}. Values outside the screen are pulled back on screen. "Centre" uses the width and height you entered.`,
      sectionPresets: 'Presets',
      presetCompact: 'Compact',
      presetStandard: 'Standard',
      presetLarge: 'Large',
      presetLeftHalf: 'Left half',
      presetRightHalf: 'Right half',
      presetWide: 'Wide (75%)',
      sectionMemory: 'Remember',
      restoreOnStart: 'Restore the last size when the desktop app starts',
      rememberManual: 'Remember size changes I make by hand',
      savedNever: 'Nothing saved yet.',
      savedAt: 'Saved',
      saveNow: 'Remember current',
      restoreSaved: 'Restore saved',
      resetDefault: 'Reset to default',
      applied: 'Window updated.',
      centered: 'Centred the window at the size you entered.',
      remembered: 'Saved as the remembered size.',
      restored: 'Restored the saved size.',
      reset: 'Window reset to the default size.',
      settingsSaved: 'Setting saved.',
      failed: 'That did not work:',
      working: 'Working…',
      of: 'of',
      bootState: 'Startup restore',
      launchAge: 'app launched',
      logFile: 'Diagnostics log',
      bootUnknown: 'unknown',
      bootWaiting: 'waiting for the window',
      'boot-placed': 'restored on start',
      'boot-already-placed': 'window was already at the saved size',
      'boot-restore-disabled': 'skipped (restore is switched off)',
      'boot-nothing-saved': 'skipped (nothing saved yet)',
      'boot-stale-launch': 'skipped (the app had been running already)',
      'boot-user-took-over': 'stopped (the window was moved by hand)',
      'boot-attempts-exhausted': 'gave up after several attempts',
      'boot-window-never-appeared': 'window never appeared',
      'boot-timeout': 'timed out',
      'boot-error': 'failed',
    };

    const ZH = {
      navLabel: '窗口',
      title: '窗口控制',
      subtitle: '设置 DeepSeek Harness 桌面窗口的大小与位置，并记住它，下次启动时自动恢复。',
      current: '当前',
      screen: '屏幕',
      maximized: '已最大化',
      unavailable: '没有找到桌面窗口。窗口控制只在桌面应用中可用。',
      sectionBounds: '位置与大小',
      labelX: 'X',
      labelY: 'Y',
      labelWidth: '宽度',
      labelHeight: '高度',
      apply: '应用',
      center: '居中',
      fill: '填满屏幕',
      unmaximise: '取消最大化',
      boundsHint: `最小 ${MIN_WIDTH} × ${MIN_HEIGHT}，超出屏幕的部分会自动收敛回屏幕内。「居中」按上方填写的宽高来摆放窗口。`,
      sectionPresets: '快速预设',
      presetCompact: '紧凑',
      presetStandard: '标准',
      presetLarge: '大',
      presetLeftHalf: '左半屏',
      presetRightHalf: '右半屏',
      presetWide: '宽屏 75%',
      sectionMemory: '记忆',
      restoreOnStart: '启动桌面应用时恢复上次的大小',
      rememberManual: '自动记住我手动调整后的窗口',
      savedNever: '还没有记忆过窗口大小。',
      savedAt: '已记忆',
      saveNow: '记住当前窗口',
      restoreSaved: '恢复记忆',
      resetDefault: '恢复默认',
      applied: '窗口已更新。',
      centered: '已按填写的尺寸把窗口居中。',
      remembered: '已记住当前窗口大小。',
      restored: '已恢复记忆的窗口大小。',
      reset: '窗口已恢复默认大小。',
      settingsSaved: '设置已保存。',
      failed: '操作失败：',
      working: '处理中…',
      of: '',
      bootState: '启动恢复',
      launchAge: '应用已启动',
      logFile: '诊断日志',
      bootUnknown: '未知',
      bootWaiting: '等待窗口出现',
      'boot-placed': '启动时已恢复',
      'boot-already-placed': '窗口本来就是记忆的尺寸',
      'boot-restore-disabled': '已跳过（启动恢复是关闭的）',
      'boot-nothing-saved': '已跳过（还没有记忆）',
      'boot-stale-launch': '已跳过（应用已运行一段时间，不是新启动）',
      'boot-user-took-over': '已停止（窗口被手动移动过）',
      'boot-attempts-exhausted': '多次尝试后放弃',
      'boot-window-never-appeared': '一直没等到窗口',
      'boot-timeout': '等待超时',
      'boot-error': '失败',
    };

    const DICTIONARIES = {
      en: EN,
      'en-US': EN,
      zh: ZH,
      'zh-CN': ZH,
      'zh-Hans': ZH,
      'zh-Hant': ZH,
      'zh-TW': ZH,
      'zh-HK': ZH,
    };

    const TOKENS = {
      text: 'var(--dsw-alias-label-primary)',
      muted: 'var(--dsw-alias-label-secondary)',
      border: 'var(--dsw-alias-border-l1)',
      borderStrong: 'var(--dsw-alias-border-l2)',
      surface: 'var(--dsw-alias-bg-layer-1)',
      inset: 'var(--dsw-alias-bg-layer-2)',
      accent: 'var(--dsw-alias-brand-primary)',
      danger: 'var(--dsw-alias-state-error-primary)',
      success: 'var(--dsw-alias-state-success-primary)',
      warn: 'var(--dsw-alias-state-warn-primary)',
    };

    const FONT = 'inherit';

    const styles = {
      page: {
        display: 'flex',
        flexDirection: 'column',
        gap: '18px',
        maxWidth: '760px',
        padding: '2px 0 28px',
        fontFamily: FONT,
        color: TOKENS.text,
      },
      header: { display: 'flex', flexDirection: 'column', gap: '6px' },
      title: { margin: 0, fontSize: '16px', fontWeight: 600, letterSpacing: '0.01em' },
      subtitle: { margin: 0, fontSize: '13px', lineHeight: 1.6, color: TOKENS.muted },
      status: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '6px 14px',
        marginTop: '2px',
        fontSize: '12px',
        color: TOKENS.muted,
      },
      statusValue: { color: TOKENS.text, fontWeight: 600, fontVariantNumeric: 'tabular-nums' },
      card: {
        border: `1px solid ${TOKENS.border}`,
        borderRadius: '12px',
        background: TOKENS.surface,
        padding: '14px 16px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      },
      cardTitle: {
        fontSize: '13px',
        fontWeight: 600,
        color: TOKENS.text,
        margin: 0,
      },
      row: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '10px' },
      field: { display: 'flex', flexDirection: 'column', gap: '5px', minWidth: 0 },
      fieldLabel: { fontSize: '11px', color: TOKENS.muted, letterSpacing: '0.02em' },
      input: {
        width: '96px',
        boxSizing: 'border-box',
        padding: '7px 9px',
        borderRadius: '8px',
        border: `1px solid ${TOKENS.border}`,
        background: TOKENS.inset,
        color: TOKENS.text,
        fontSize: '13px',
        fontVariantNumeric: 'tabular-nums',
        fontFamily: FONT,
        outline: 'none',
      },
      hint: { fontSize: '11px', lineHeight: 1.6, color: TOKENS.muted, margin: 0 },
      button: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '6px',
        padding: '7px 12px',
        borderRadius: '8px',
        border: `1px solid ${TOKENS.border}`,
        background: TOKENS.inset,
        color: TOKENS.text,
        fontSize: '12.5px',
        fontFamily: FONT,
        cursor: 'pointer',
        transition: 'background 120ms ease, border-color 120ms ease, opacity 120ms ease',
      },
      primaryButton: {
        border: `1px solid ${TOKENS.accent}`,
        background: TOKENS.accent,
        color: 'var(--dsw-alias-bg-base)',
        fontWeight: 600,
      },
      presets: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
        gap: '8px',
      },
      presetButton: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: '2px',
        padding: '9px 11px',
        borderRadius: '9px',
        border: `1px solid ${TOKENS.border}`,
        background: TOKENS.inset,
        color: TOKENS.text,
        fontFamily: FONT,
        cursor: 'pointer',
        textAlign: 'left',
      },
      presetName: { fontSize: '12.5px', fontWeight: 600 },
      presetSize: {
        fontSize: '11px',
        color: TOKENS.muted,
        fontVariantNumeric: 'tabular-nums',
      },
      toggleRow: {
        display: 'flex',
        alignItems: 'flex-start',
        gap: '10px',
        cursor: 'pointer',
        userSelect: 'none',
      },
      toggle: {
        flex: '0 0 auto',
        width: '34px',
        height: '20px',
        borderRadius: '999px',
        border: `1px solid ${TOKENS.borderStrong}`,
        background: TOKENS.inset,
        position: 'relative',
        transition: 'background 140ms ease, border-color 140ms ease',
        marginTop: '1px',
      },
      knob: {
        position: 'absolute',
        top: '2px',
        left: '2px',
        width: '14px',
        height: '14px',
        borderRadius: '999px',
        background: TOKENS.muted,
        transition: 'transform 140ms ease, background 140ms ease',
      },
      toggleText: { display: 'flex', flexDirection: 'column', gap: '2px' },
      toggleLabel: { fontSize: '12.5px', lineHeight: 1.5, color: TOKENS.text },
      notice: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        fontSize: '12px',
        lineHeight: 1.5,
        padding: '8px 10px',
        borderRadius: '8px',
        border: `1px solid ${TOKENS.border}`,
        background: TOKENS.inset,
        color: TOKENS.muted,
      },
      savedLine: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '4px 8px',
        fontSize: '12px',
        color: TOKENS.muted,
      },
      mono: { fontVariantNumeric: 'tabular-nums', color: TOKENS.text },
      divider: { height: '1px', background: TOKENS.border, border: 0, margin: 0 },
      diagnostics: { display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '4px' },
    };

    function bootReasonLabel(boot, tr) {
      if (!boot || !boot.state) return tr('bootUnknown');
      if (boot.state !== 'done') return tr('bootWaiting');
      const key = `boot-${boot.reason || 'unknown'}`;
      const text = tr(key);
      return text === key ? `${tr('bootUnknown')} (${boot.reason || 'unknown'})` : text;
    }

    function formatBounds(bounds) {
      if (!bounds) return '—';
      return `${bounds.width} × ${bounds.height} · (${bounds.x}, ${bounds.y})`;
    }

    function formatTime(iso) {
      if (!iso) return '';
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return '';
      const pad = (value) => String(value).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    async function request(path, body) {
      const init =
        body === undefined
          ? { cache: 'no-store' }
          : {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body),
              cache: 'no-store',
            };
      let response;
      try {
        response = await fetch(`${API}/${path}`, init);
      } catch (error) {
        throw new Error(error?.message ? String(error.message) : 'network error');
      }
      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      if (!response.ok || (data && data.ok === false)) {
        throw new Error((data && (data.error || data.message)) || `HTTP ${response.status}`);
      }
      return data ?? {};
    }

    function Card({ title, children }) {
      return h(
        'section',
        { style: styles.card },
        title ? h('h3', { style: styles.cardTitle }, title) : null,
        children,
      );
    }

    function NumberField({ label, value, min, max, onChange, onEnter, disabled }) {
      return h(
        'label',
        { style: styles.field },
        h('span', { style: styles.fieldLabel }, label),
        h('input', {
          type: 'number',
          value: Number.isFinite(value) ? String(value) : '',
          min,
          max,
          step: 1,
          disabled,
          style: styles.input,
          onChange: (event) => onChange(event.target.value),
          onKeyDown: (event) => {
            if (event.key !== 'Enter' || !onEnter) return;
            event.preventDefault();
            onEnter();
          },
          onFocus: (event) => event.target.select(),
        }),
      );
    }

    function Toggle({ checked, label, onChange, disabled }) {
      return h(
        'div',
        {
          role: 'switch',
          'aria-checked': checked,
          tabIndex: disabled ? -1 : 0,
          style: { ...styles.toggleRow, opacity: disabled ? 0.55 : 1 },
          onClick: () => {
            if (!disabled) onChange(!checked);
          },
          onKeyDown: (event) => {
            if (disabled) return;
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              onChange(!checked);
            }
          },
        },
        h(
          'span',
          {
            style: {
              ...styles.toggle,
              background: checked ? TOKENS.accent : TOKENS.inset,
              borderColor: checked ? TOKENS.accent : TOKENS.borderStrong,
            },
          },
          h('span', {
            style: {
              ...styles.knob,
              background: checked ? 'var(--dsw-alias-bg-base)' : TOKENS.muted,
              transform: checked ? 'translateX(14px)' : 'none',
            },
          }),
        ),
        h('span', { style: styles.toggleText }, h('span', { style: styles.toggleLabel }, label)),
      );
    }

    function Button({ children, onClick, variant, disabled, title }) {
      const base = variant === 'primary' ? { ...styles.button, ...styles.primaryButton } : styles.button;
      return h(
        'button',
        {
          type: 'button',
          title,
          disabled,
          style: { ...base, opacity: disabled ? 0.55 : 1, cursor: disabled ? 'default' : 'pointer' },
          onClick: onClick,
          onMouseEnter: (event) => {
            if (disabled) return;
            event.currentTarget.style.borderColor = TOKENS.accent;
          },
          onMouseLeave: (event) => {
            event.currentTarget.style.borderColor =
              variant === 'primary' ? TOKENS.accent : TOKENS.border;
          },
        },
        children,
      );
    }

    function useLocaleRevision(locale) {
      const [, bump] = React.useState(0);
      React.useEffect(() => {
        if (!locale || typeof locale.subscribe !== 'function') return undefined;
        return locale.subscribe(() => bump((value) => value + 1));
      }, [locale]);
    }

    function WindowBoundsSection({ tr, locale }) {
      useLocaleRevision(locale);

      const [remote, setRemote] = React.useState(null);
      const [draft, setDraft] = React.useState({ x: 312, y: 106, width: 1280, height: 820 });
      const [dirty, setDirty] = React.useState(false);
      const [busy, setBusy] = React.useState(null);
      const [notice, setNotice] = React.useState(null);
      const dirtyRef = React.useRef(false);
      const snapshotRef = React.useRef(null);

      React.useEffect(() => {
        dirtyRef.current = dirty;
      }, [dirty]);

      const adoptSnapshot = React.useCallback((snapshot) => {
        if (!snapshot || !snapshot.bounds) return;
        snapshotRef.current = snapshot;
        if (dirtyRef.current) return;
        setDraft({
          x: snapshot.bounds.x,
          y: snapshot.bounds.y,
          width: snapshot.bounds.width,
          height: snapshot.bounds.height,
        });
      }, []);

      React.useEffect(() => {
        let cancelled = false;
        let timer = null;
        const tick = async () => {
          try {
            const data = await request('state');
            if (cancelled) return;
            setRemote(data);
            adoptSnapshot(data.snapshot);
            if (data.snapshot) setNotice((current) => (current && current.tone === 'error' ? null : current));
          } catch (error) {
            if (cancelled) return;
            setNotice({ tone: 'error', text: `${tr('failed')} ${error.message}` });
          }
          if (!cancelled) timer = setTimeout(tick, POLL_MS);
        };
        void tick();
        return () => {
          cancelled = true;
          if (timer) clearTimeout(timer);
        };
      }, [adoptSnapshot]);

      const snapshot = remote && remote.snapshot ? remote.snapshot : null;
      const settings = (remote && remote.settings) || { restoreOnStart: true, rememberManual: true };
      const saved = remote ? remote.saved : null;
      const workArea = snapshot && snapshot.workArea ? snapshot.workArea : null;

      const run = React.useCallback(
        async (label, task, successKey) => {
          setBusy(label);
          setNotice(null);
          try {
            const data = await task();
            setRemote((current) => ({ ...(current || {}), ...data }));
            if (data && data.snapshot) {
              adoptSnapshot(data.snapshot);
              setDirty(false);
            }
            if (successKey) setNotice({ tone: 'success', text: tr(successKey) });
            return data;
          } catch (error) {
            setNotice({ tone: 'error', text: `${tr('failed')} ${error.message}` });
            return null;
          } finally {
            setBusy(null);
          }
        },
        [adoptSnapshot, tr],
      );

      const setField = (key) => (value) => {
        setDirty(true);
        setDraft((current) => ({ ...current, [key]: Number(value) }));
      };

      const applyDraft = () => {
        void run('apply', () => request('apply', draft), 'applied');
      };

      const centerDraft = () => {
        // Centre with the size currently typed in the form, so entering
        // 1600 × 900 and pressing "Centre" both resizes and repositions.
        const width = Number(draft.width);
        const height = Number(draft.height);
        const payload =
          Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0
            ? { width, height }
            : {};
        void run('center', () => request('center', payload), 'centered');
      };

      const runPreset = (preset) => {
        void run(preset, () => request('preset', { preset }), 'applied');
      };

      const toggleSetting = (key) => (value) => {
        void run(key, () => request('settings', { [key]: value }), 'settingsSaved');
      };

      const rememberNow = () => {
        void run('save', () => request('save', {}), 'remembered');
      };

      const restoreSaved = () => {
        void run('restore', () => request('restore', {}), 'restored');
      };

      const resetDefault = () => {
        void run('reset', () => request('reset', {}), 'reset');
      };

      const unmaximise = () => {
        void run('unmaximise', () => request('unmaximise', {}), 'applied');
      };

      const presetList = [
        ['compact', tr('presetCompact'), '1000 × 700'],
        ['standard', tr('presetStandard'), '1280 × 820'],
        ['large', tr('presetLarge'), '1440 × 900'],
        ['left-half', tr('presetLeftHalf'), workArea ? `${Math.round(workArea.width / 2)} × ${workArea.height}` : ''],
        ['right-half', tr('presetRightHalf'), workArea ? `${Math.round(workArea.width / 2)} × ${workArea.height}` : ''],
        ['screen-75', tr('presetWide'), workArea ? `${Math.round(workArea.width * 0.75)} × ${Math.round(workArea.height * 0.75)}` : ''],
      ];

      const statusBits = [];
      if (snapshot) {
        statusBits.push(
          h(
            'span',
            { key: 'now', style: styles.status },
            h('span', null, tr('current')),
            h('span', { style: styles.statusValue }, formatBounds(snapshot.bounds)),
            snapshot.maximized ? h('span', { style: { color: TOKENS.warn } }, `· ${tr('maximized')}`) : null,
          ),
        );
        if (workArea) {
          statusBits.push(
            h(
              'span',
              { key: 'screen', style: styles.status },
              h('span', null, tr('screen')),
              h('span', { style: styles.statusValue }, `${workArea.width} × ${workArea.height}`),
            ),
          );
        }
      }

      const savedLine = saved
        ? h(
            'div',
            { style: styles.savedLine },
            h('span', null, `${tr('savedAt')}:`),
            h('span', { style: styles.mono }, formatBounds(saved)),
            h('span', null, formatTime(saved.savedAt)),
          )
        : h('div', { style: styles.savedLine }, tr('savedNever'));

      const boot = (remote && remote.boot) || null;
      const diagnosticsLine = h(
        'div',
        { style: styles.diagnostics },
        boot
          ? h(
              'div',
              { style: styles.hint },
              `${tr('bootState')}: ${bootReasonLabel(boot, tr)}${boot.launchAgeMs != null ? ` · ${tr('launchAge')} ${Math.round(boot.launchAgeMs / 1000)}s` : ''}`,
            )
          : null,
        remote && remote.logFile
          ? h('div', { style: styles.hint }, `${tr('logFile')}: ${remote.logFile}`)
          : null,
      );

      return h(
        'div',
        { style: styles.page },
        h(
          'header',
          { style: styles.header },
          h('h2', { style: styles.title }, tr('title')),
          h('p', { style: styles.subtitle }, tr('subtitle')),
          snapshot ? h('div', { style: styles.status }, statusBits) : null,
          !snapshot && remote ? h('p', { style: { ...styles.hint, color: TOKENS.warn } }, tr('unavailable')) : null,
        ),

        h(
          Card,
          { title: tr('sectionBounds') },
          h(
            'div',
            { style: styles.row },
            h(NumberField, {
              label: tr('labelX'),
              value: draft.x,
              min: -2000,
              max: 4000,
              disabled: Boolean(busy),
              onChange: setField('x'),
              onEnter: applyDraft,
            }),
            h(NumberField, {
              label: tr('labelY'),
              value: draft.y,
              min: -2000,
              max: 4000,
              disabled: Boolean(busy),
              onChange: setField('y'),
              onEnter: applyDraft,
            }),
            h(NumberField, {
              label: tr('labelWidth'),
              value: draft.width,
              min: MIN_WIDTH,
              max: 8000,
              disabled: Boolean(busy),
              onChange: setField('width'),
              onEnter: applyDraft,
            }),
            h(NumberField, {
              label: tr('labelHeight'),
              value: draft.height,
              min: MIN_HEIGHT,
              max: 8000,
              disabled: Boolean(busy),
              onChange: setField('height'),
              onEnter: applyDraft,
            }),
          ),
          h('p', { style: styles.hint }, tr('boundsHint')),
          h(
            'div',
            { style: styles.row },
            h(
              Button,
              { variant: 'primary', onClick: applyDraft, disabled: Boolean(busy) },
              busy === 'apply' ? tr('working') : tr('apply'),
            ),
            h(
              Button,
              { onClick: centerDraft, disabled: Boolean(busy) },
              busy === 'center' ? tr('working') : tr('center'),
            ),
            h(
              Button,
              { onClick: () => runPreset('fill'), disabled: Boolean(busy) },
              tr('fill'),
            ),
            snapshot && snapshot.maximized
              ? h(
                  Button,
                  { onClick: unmaximise, disabled: Boolean(busy) },
                  tr('unmaximise'),
                )
              : null,
          ),
        ),

        h(
          Card,
          { title: tr('sectionPresets') },
          h(
            'div',
            { style: styles.presets },
            presetList.map(([preset, name, size]) =>
              h(
                'button',
                {
                  key: preset,
                  type: 'button',
                  style: { ...styles.presetButton, opacity: busy ? 0.55 : 1 },
                  disabled: Boolean(busy),
                  onClick: () => runPreset(preset),
                  onMouseEnter: (event) => {
                    event.currentTarget.style.borderColor = TOKENS.accent;
                  },
                  onMouseLeave: (event) => {
                    event.currentTarget.style.borderColor = TOKENS.border;
                  },
                },
                h('span', { style: styles.presetName }, name),
                size ? h('span', { style: styles.presetSize }, size) : null,
              ),
            ),
          ),
        ),

        h(
          Card,
          { title: tr('sectionMemory') },
          h(Toggle, {
            checked: settings.restoreOnStart !== false,
            label: tr('restoreOnStart'),
            disabled: Boolean(busy),
            onChange: toggleSetting('restoreOnStart'),
          }),
          h(Toggle, {
            checked: settings.rememberManual !== false,
            label: tr('rememberManual'),
            disabled: Boolean(busy),
            onChange: toggleSetting('rememberManual'),
          }),
          h('hr', { style: styles.divider }),
          savedLine,
          diagnosticsLine,
          h(
            'div',
            { style: styles.row },
            h(
              Button,
              { onClick: rememberNow, disabled: Boolean(busy) },
              busy === 'save' ? tr('working') : tr('saveNow'),
            ),
            h(
              Button,
              { onClick: restoreSaved, disabled: Boolean(busy) || !saved },
              busy === 'restore' ? tr('working') : tr('restoreSaved'),
            ),
            h(
              Button,
              { onClick: resetDefault, disabled: Boolean(busy) },
              busy === 'reset' ? tr('working') : tr('resetDefault'),
            ),
          ),
        ),

        notice
          ? h(
              'div',
              {
                style: {
                  ...styles.notice,
                  borderColor:
                    notice.tone === 'error'
                      ? TOKENS.danger
                      : notice.tone === 'success'
                        ? TOKENS.success
                        : TOKENS.border,
                  color: notice.tone === 'error' ? TOKENS.danger : TOKENS.muted,
                },
              },
              notice.text,
            )
          : null,
      );
    }

    function currentLocaleId(locale) {
      try {
        const snapshot = locale && typeof locale.getSnapshot === 'function' ? locale.getSnapshot() : null;
        if (snapshot && typeof snapshot.active === 'string') return snapshot.active;
        const info = locale && typeof locale.getLocale === 'function' ? locale.getLocale() : null;
        if (info && typeof info.active === 'string') return info.active;
      } catch {
        /* fall through to the document */
      }
      try {
        if (typeof document !== 'undefined' && document.documentElement && document.documentElement.lang) {
          return document.documentElement.lang;
        }
        if (typeof navigator !== 'undefined' && navigator.language) return navigator.language;
      } catch {
        /* fall through to English */
      }
      return 'en';
    }

    function createTranslator(locale) {
      let bound = null;
      try {
        if (locale && typeof locale.bind === 'function') bound = locale.bind(NS);
      } catch (error) {
        console.warn('[window-bounds] locale.bind failed, using the bundled dictionaries', error);
      }
      const tr = (key, params) => {
        const dictionary = /^zh([-_]|$)/i.test(currentLocaleId(locale)) ? ZH : EN;
        const local = dictionary[key];
        if (local !== undefined) return local;
        if (bound) {
          try {
            const served = bound(key, params);
            if (served !== key) return served;
          } catch {
            /* fall through to English */
          }
        }
        return EN[key] ?? key;
      };
      return { tr, bound };
    }

    function resolveLocale(ctx) {
      try {
        if (ctx.locale && typeof ctx.locale === 'object') return ctx.locale;
      } catch {
        /* older or restricted context */
      }
      try {
        return ctx.get('locale') ?? null;
      } catch {
        return null;
      }
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locale = resolveLocale(ctx);
        const { tr } = createTranslator(locale);

        if (locale && typeof locale.register === 'function') {
          let dispose = null;
          try {
            const result = locale.register(NS, DICTIONARIES);
            if (typeof result === 'function') dispose = result;
          } catch (error) {
            console.warn('[window-bounds] locale dictionaries were not registered', error);
            const disposers = [];
            for (const [tag, dictionary] of Object.entries(DICTIONARIES)) {
              try {
                disposers.push(locale.register(NS, tag, dictionary));
              } catch {
                /* a duplicate tag fails the whole loop item only */
              }
            }
            if (disposers.length > 0) {
              dispose = () => {
                for (const entry of disposers) {
                  try {
                    entry();
                  } catch {
                    /* already gone */
                  }
                }
              };
            }
          }
          if (dispose) ctx.effect(() => dispose, 'window-bounds: locale dictionaries');
        }

        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            {
              name: 'settings.section',
              id: 'window-bounds',
              order: 30,
              locale: NS,
              label: () => tr('navLabel'),
              inject: () => ({ tr, locale }),
            },
            WindowBoundsSection,
          ),
        );

        // The renderer is the last piece to come up during a cold start, so its
        // first tick is the most reliable "the page exists now" signal for the
        // Host-side boot restore.
        try {
          void fetch(`${API}/boot`, { method: 'POST' }).catch(() => {});
        } catch {
          /* the page may be served without fetch in tests */
        }
      },
    };
  },
});
