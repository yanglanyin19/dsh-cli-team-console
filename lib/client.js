/**
 * Client half of the DSH CLI team console.
 *
 * Registers three surfaces, all of them the same framed console document served
 * by the Host half at `/cli-team-console/app`:
 *
 *  1. `sidebar.panellist` — a launcher in the left sidebar, beside Plugins and
 *     the plugin market. Selecting it opens the console as a main panel.
 *  2. `sidebar.right.pane.tab` — a right-sidebar tab type, so the console opens
 *     beside the conversation instead of replacing it.
 *  3. `plugins.tab` — a tab on the Plugins page, where the bundle is discovered.
 *
 * Why a framed document instead of a React re-implementation: the console is
 * ~300 KiB of purpose-built DOM and SVG canvas code (task flow graph, live
 * session panes, meeting board). Re-drawing it in React would be a rewrite of
 * the entire product surface, so the panel embeds the shipped document and
 * reports its own connection state around it. The document talks to the Host
 * over the plugin's same-origin JSON bridge, not MCP Apps.
 */

window.__ModuleLoader__.load({
  id: 'dsh-cli-team-console',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Route served by the Host half. */
    const APP_ROUTE = '/cli-team-console/app'

    /** Left-sidebar panel id, used as the panel launcher's list id. */
    const PANEL_ID = 'cli-team-console'

    /** Right-sidebar tab type identity. */
    const TAB_ID = 'dsh-cli-team-console'
    const TAB_KIND = 'cli-team-console'

    /**
     * Resolve the active locale's label.
     * @param {any} ctx - Client context.
     * @param {string} zh - Chinese label.
     * @param {string} en - English label.
     * @returns {string} the label for the active locale.
     */
    function label(ctx, zh, en) {
      try {
        const locale = ctx.get('locale')
        if (locale && typeof locale.getLocale === 'function') {
          const snapshot = locale.getLocale()
          const id = snapshot && typeof snapshot.id === 'string' ? snapshot.id : ''
          if (id.toLowerCase().startsWith('en')) return en
        }
      } catch { /* fall through to Chinese */ }
      return zh
    }

    /**
     * The framed console.
     *
     * `chrome` adds the slim status row and reload control. The row exists
     * because a framed document cannot report load failures on its own:
     * `onLoad` fires for an error page too, so failures surface through the
     * iframe request's `error` state and the control gives the user a way back.
     *
     * The wrapper is a flex column that fills its parent, and the iframe takes
     * the remaining height, so the console stretches with the window instead of
     * sitting at a fixed pixel height inside a scrollable slot.
     *
     * @param {{ chrome?: boolean, minHeight?: string }} props
     */
    function ConsoleFrame(props) {
      const chrome = props?.chrome !== false
      const minHeight = props?.minHeight || '100%'
      const [loaded, setLoaded] = React.useState(false)
      const [failed, setFailed] = React.useState(false)
      const [nonce, setNonce] = React.useState(0)

      const reload = React.useCallback(() => {
        setFailed(false)
        setLoaded(false)
        setNonce((value) => value + 1)
      }, [])

      const frame = h('iframe', {
        key: nonce,
        src: APP_ROUTE,
        title: 'CLI 团队控制台',
        onLoad: () => setLoaded(true),
        onError: () => setFailed(true),
        style: {
          display: 'block',
          width: '100%',
          height: '100%',
          minHeight: '320px',
          border: '0',
          borderRadius: '8px',
          background: 'var(--dsw-alias-bg-base)',
          colorScheme: 'light dark',
        },
      })

      if (!chrome) {
        return h('div', {
          style: {
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            height: '100%',
            minHeight,
            boxSizing: 'border-box',
          },
        }, h('div', { style: { flex: '1 1 auto', minHeight: 0 } }, frame))
      }

      const status = failed
        ? h('span', { style: { color: 'var(--dsw-alias-state-error-primary)' } }, '控制台文档加载失败')
        : h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } },
          loaded ? '已连接 CLI 团队控制台' : '正在加载控制台…')

      return h('div', {
        style: {
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          width: '100%',
          height: '100%',
          minHeight,
          padding: '12px',
          boxSizing: 'border-box',
          color: 'var(--dsw-alias-label-primary)',
          background: 'var(--dsw-alias-bg-base)',
        },
      },
        h('div', {
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            fontSize: '12px',
            flex: '0 0 auto',
          },
        },
          status,
          h('button', {
            type: 'button',
            onClick: reload,
            title: '重新加载控制台文档',
            style: {
              font: 'inherit',
              fontSize: '12px',
              padding: '4px 10px',
              cursor: 'pointer',
              color: 'var(--dsw-alias-label-primary)',
              background: 'var(--dsw-alias-bg-layer-1)',
              border: '1px solid var(--dsw-alias-border-l1)',
              borderRadius: '6px',
            },
          }, '重新加载'),
        ),
        h('div', { style: { flex: '1 1 auto', minHeight: 0 } }, frame),
      )
    }

    /** The console as a right-sidebar tab body. */
    function ConsoleTabBody() {
      return h(ConsoleFrame, { chrome: false, minHeight: '320px' })
    }

    /** The console as a left-sidebar panel launcher icon. */
    function PanelIcon(props) {
      // The owner passes the requested square edge and the selected state; the
      // glyph must follow `currentColor` so the rail's active and idle states
      // both apply. Ignoring `size`/`active` renders a fixed 18px mark that the
      // sidebar's own button then clips, so both are honoured here.
      const size = typeof props?.size === 'number' && props.size > 0 ? props.size : 18
      return h('svg', {
        viewBox: '0 0 20 20',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.6,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        style: { display: 'block', opacity: props?.active === false ? 0.92 : 1 },
      },
        h('rect', { x: 2.4, y: 3.6, width: 15.2, height: 12.8, rx: 2.6 }),
        h('path', { d: 'M6.2 8.2 8.6 10.4 6.2 12.6' }),
        h('path', { d: 'M10.6 12.6h3.4' }),
      )
    }

    /** Cube-shaped glyph for the right sidebar's guide card. */
    function GuideArtwork(props) {
      const size = typeof props?.size === 'number' && props.size > 0 ? props.size : 28
      return h('svg', {
        viewBox: '0 0 28 28',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.5,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        style: { display: 'block' },
      },
        h('rect', { x: 3, y: 6, width: 22, height: 16, rx: 3 }),
        h('path', { d: 'M8 12.5 11 15.5 8 18.5' }),
        h('path', { d: 'M14.5 18.5h5' }),
      )
    }

    return {
      // `sidebarRight` and `sidebarRightTabs` are declared here on purpose: a
      // `ctx.get()` in `apply` returns undefined while the service is still
      // loading, which silently skipped the whole right-sidebar registration.
      // Declaring them makes Cordis wait instead.
      inject: ['slots', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        const zhTitle = 'CLI 团队控制台'
        const title = () => label(ctx, zhTitle, 'CLI team console')

        // ── 1. left sidebar panel launcher + its main panel ───────────────
        // The launcher id must equal the `main` slot key: the sidebar resolves
        // a panel by id and `layout.selectPanel` refuses an id with no `main`
        // registration, so both halves are required for the launcher to open.
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          label: title,
        }, PanelIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, () => h(ConsoleFrame, { chrome: true, minHeight: '100%' })))

        // ── 2. right sidebar tab type + its guide card ────────────────────
        // `guide` is what puts a card on the right sidebar's start page: a tab
        // type with no guide entry registers but has no way to be opened, which
        // is why the console never appeared there. Picking the card opens the
        // tab and the body below draws it.
        const openInRightbar = () => {
          try {
            ctx.sidebarRight.openTab(TAB_KIND, {})
            return true
          } catch { /* the controller refuses without a live Session */ }
          return false
        }

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          title: () => title(),
          guide: [{
            id: 'open',
            order: 40,
            title: () => title(),
            description: () => label(ctx, '查看并派发 CLI 团队任务', 'View and dispatch CLI team tasks'),
            icon: GuideArtwork,
          }],
        }), 'cli-team-console.tabType')

        ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
        }, ConsoleTabBody))

        // ── 3. Conversation View tab (beside 对话 / 轨迹 / 上下文) ─────────
        // A View is the Session's own content area: its tab sits in the header's
        // View row and selecting it replaces the transcript in place, so the
        // console fills the conversation column and stretches with the window.
        // Registering the View is what creates that tab — no separate header
        // button is needed, and `conversation.session.header.actions` cannot
        // select a View anyway because its owner props are empty.
        ctx.slots.inject('conversation.view', () => ctx.slots.register({
          name: 'conversation.view',
          id: PANEL_ID,
          order: 40,
          label: title,
        }, () => h(ConsoleFrame, { chrome: false, minHeight: '100%' })))

        // ── 4. Plugins page tab ───────────────────────────────────────────
        // DSH 0.2.3 replaced the old `settings.plugins.tab` page slot with the
        // Plugins page's own `plugins.tab` list slot.
        ctx.slots.inject('plugins.tab', () => ctx.slots.register({
          name: 'plugins.tab',
          id: PANEL_ID,
          order: 70,
          label: title,
        }, () => h(ConsoleFrame, { chrome: true, minHeight: '520px' })))

        // Expose the opener so a panel activation or another surface can reach
        // the right-sidebar tab without duplicating the controller lookup.
        ctx.provide?.('cliTeamConsole', { openInRightbar })
      },
    }
  },
})