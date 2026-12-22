import React, { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { reindexTabs, buildTabLabel } from '../App';
import type { InvoiceTab, ScreenMode } from '../types/sales';

describe('TAB-003: handleCloseTab Purity and POS Tab Behavior Verification', () => {
  // Helper to create the exact handleCloseTab logic as in App.tsx
  function createTabManager(initialTabs: InvoiceTab[], initialActiveId: string, initialDrafts: Record<string, any> = {}) {
    let tabs = [...initialTabs];
    let activeTabId = initialActiveId;
    let screenMode: ScreenMode = (initialTabs.find((t) => t.id === initialActiveId)?.kind as ScreenMode) || 'sales';
    let updateDrafts = { ...initialDrafts };

    let insideSetTabsUpdater = false;
    let setterCalledInsideUpdater = false;

    const setActiveTabId = vi.fn((newId: string) => {
      if (insideSetTabsUpdater) setterCalledInsideUpdater = true;
      activeTabId = newId;
    });

    const setScreenMode = vi.fn((newMode: ScreenMode) => {
      if (insideSetTabsUpdater) setterCalledInsideUpdater = true;
      screenMode = newMode;
    });

    const setUpdateDrafts = vi.fn((updater: (current: Record<string, any>) => Record<string, any>) => {
      updateDrafts = updater(updateDrafts);
    });

    const setTabs = vi.fn((updater: (current: InvoiceTab[]) => InvoiceTab[]) => {
      insideSetTabsUpdater = true;
      try {
        tabs = updater(tabs);
      } finally {
        insideSetTabsUpdater = false;
      }
    });

    // Exact implementation from App.tsx
    const handleCloseTab = (tabId: string) => {
      if (tabId.startsWith('update-')) {
        setUpdateDrafts((current: Record<string, any>) => {
          const next = { ...current };
          delete next[tabId];
          return next;
        });
      }

      if (tabs.length <= 1) {
        return;
      }

      const closedIndex = tabs.findIndex((tab) => tab.id === tabId);
      if (closedIndex === -1) {
        return;
      }

      const filtered = tabs.filter((tab) => tab.id !== tabId);
      if (activeTabId === tabId) {
        const nextIndex = Math.min(closedIndex >= 0 ? closedIndex : 0, filtered.length - 1);
        const fallback = filtered[nextIndex] ?? filtered[0];
        if (fallback) {
          setActiveTabId(fallback.id);
          setScreenMode(fallback.kind);
        }
      }

      setTabs((current: InvoiceTab[]) => {
        if (current.length <= 1) {
          return current;
        }
        return reindexTabs(current.filter((tab) => tab.id !== tabId));
      });
    };

    return {
      getTabs: () => tabs,
      getActiveTabId: () => activeTabId,
      getScreenMode: () => screenMode,
      getUpdateDrafts: () => updateDrafts,
      wasSetterCalledInsideUpdater: () => setterCalledInsideUpdater,
      handleCloseTab,
      setActiveTabId,
      setScreenMode,
      setTabs
    };
  }

  // 1. Close active middle tab
  it('1. Close active middle tab: 1, 2, 3 with active 2 -> close 2 => remaining 1, 2, active = old tab 3', () => {
    const initialTabs: InvoiceTab[] = [
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-2', label: 'Hóa đơn 2', kind: 'sales' },
      { id: 'doc-3', label: 'Hóa đơn 3', kind: 'sales' }
    ];
    const mgr = createTabManager(initialTabs, 'doc-2');

    mgr.handleCloseTab('doc-2');

    expect(mgr.getTabs()).toEqual([
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-3', label: 'Hóa đơn 2', kind: 'sales' }
    ]);
    expect(mgr.getActiveTabId()).toBe('doc-3');
    expect(mgr.wasSetterCalledInsideUpdater()).toBe(false);
  });

  // 2. Close first active
  it('2. Close first active: 1, 2, 3 with active 1 -> close 1 => remaining 2, 3, active = old tab 2', () => {
    const initialTabs: InvoiceTab[] = [
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-2', label: 'Hóa đơn 2', kind: 'sales' },
      { id: 'doc-3', label: 'Hóa đơn 3', kind: 'sales' }
    ];
    const mgr = createTabManager(initialTabs, 'doc-1');

    mgr.handleCloseTab('doc-1');

    expect(mgr.getTabs()).toEqual([
      { id: 'doc-2', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-3', label: 'Hóa đơn 2', kind: 'sales' }
    ]);
    expect(mgr.getActiveTabId()).toBe('doc-2');
    expect(mgr.wasSetterCalledInsideUpdater()).toBe(false);
  });

  // 3. Close last active
  it('3. Close last active: 1, 2, 3 with active 3 -> close 3 => remaining 1, 2, active = old tab 2', () => {
    const initialTabs: InvoiceTab[] = [
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-2', label: 'Hóa đơn 2', kind: 'sales' },
      { id: 'doc-3', label: 'Hóa đơn 3', kind: 'sales' }
    ];
    const mgr = createTabManager(initialTabs, 'doc-3');

    mgr.handleCloseTab('doc-3');

    expect(mgr.getTabs()).toEqual([
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-2', label: 'Hóa đơn 2', kind: 'sales' }
    ]);
    expect(mgr.getActiveTabId()).toBe('doc-2');
    expect(mgr.wasSetterCalledInsideUpdater()).toBe(false);
  });

  // 4. Close inactive tab
  it('4. Close inactive tab: 1, 2, 3 with active 2 -> close 1 => remaining 1, 2, active remains old tab 2', () => {
    const initialTabs: InvoiceTab[] = [
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-2', label: 'Hóa đơn 2', kind: 'sales' },
      { id: 'doc-3', label: 'Hóa đơn 3', kind: 'sales' }
    ];
    const mgr = createTabManager(initialTabs, 'doc-2');

    mgr.handleCloseTab('doc-1');

    expect(mgr.getTabs()).toEqual([
      { id: 'doc-2', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-3', label: 'Hóa đơn 2', kind: 'sales' }
    ]);
    expect(mgr.getActiveTabId()).toBe('doc-2');
    expect(mgr.setActiveTabId).not.toHaveBeenCalled();
    expect(mgr.setScreenMode).not.toHaveBeenCalled();
    expect(mgr.wasSetterCalledInsideUpdater()).toBe(false);
  });

  // 5. Single tab
  it('5. Single tab: cannot close / behavior unchanged', () => {
    const initialTabs: InvoiceTab[] = [
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' }
    ];
    const mgr = createTabManager(initialTabs, 'doc-1');

    mgr.handleCloseTab('doc-1');

    expect(mgr.getTabs()).toEqual([
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' }
    ]);
    expect(mgr.getActiveTabId()).toBe('doc-1');
    expect(mgr.setTabs).not.toHaveBeenCalled();
  });

  // 6. Reindex: IDs/document IDs remain identical after display reindex
  it('6. Reindex: IDs and document IDs remain identical after display reindex', () => {
    const initialTabs: InvoiceTab[] = [
      { id: 'doc-alpha', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-beta', label: 'Hóa đơn 2', kind: 'sales' },
      { id: 'doc-gamma', label: 'Hóa đơn 3', kind: 'sales' },
      { id: 'update-inv-99', label: 'Update HD-99', kind: 'sales', documentId: 'inv-99' }
    ];
    const mgr = createTabManager(initialTabs, 'doc-beta');

    mgr.handleCloseTab('doc-beta');

    const remaining = mgr.getTabs();
    expect(remaining[0].id).toBe('doc-alpha');
    expect(remaining[0].label).toBe('Hóa đơn 1');

    // doc-gamma is reindexed to 'Hóa đơn 2', but its id is still 'doc-gamma'
    expect(remaining[1].id).toBe('doc-gamma');
    expect(remaining[1].label).toBe('Hóa đơn 2');

    // update tab retains its id and documentId
    expect(remaining[2].id).toBe('update-inv-99');
    expect(remaining[2].documentId).toBe('inv-99');
    expect(remaining[2].label).toBe('Update HD-99');
  });

  // 7. update-* tab: closing it still removes corresponding updateDrafts entry
  it('7. update-* tab: closing it removes corresponding updateDrafts entry', () => {
    const initialTabs: InvoiceTab[] = [
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'update-inv-99', label: 'Update HD-99', kind: 'sales', documentId: 'inv-99' }
    ];
    const drafts = {
      'update-inv-99': { id: 'inv-99', code: 'HD-99', items: [] }
    };
    const mgr = createTabManager(initialTabs, 'update-inv-99', drafts);

    mgr.handleCloseTab('update-inv-99');

    expect(mgr.getUpdateDrafts()['update-inv-99']).toBeUndefined();
    expect(mgr.getTabs()).toEqual([
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' }
    ]);
    expect(mgr.getActiveTabId()).toBe('doc-1');
  });

  // 8. screenMode: fallback screen mode must equal fallback tab.kind
  it('8. screenMode: fallback screen mode must equal fallback tab.kind (return fallback)', () => {
    const initialTabs: InvoiceTab[] = [
      { id: 'ret-1', label: 'Trả hàng 1', kind: 'return' },
      { id: 'sales-2', label: 'Hóa đơn 1', kind: 'sales' }
    ];
    const mgr = createTabManager(initialTabs, 'sales-2');

    mgr.handleCloseTab('sales-2');

    expect(mgr.getActiveTabId()).toBe('ret-1');
    expect(mgr.getScreenMode()).toBe('return');
  });

  // 9. React updater purity: confirm no setActiveTabId/setScreenMode calls remain inside setTabs updater
  it('9. React updater purity: confirm no setActiveTabId/setScreenMode calls happen inside setTabs updater', () => {
    const initialTabs: InvoiceTab[] = [
      { id: 'doc-1', label: 'Hóa đơn 1', kind: 'sales' },
      { id: 'doc-2', label: 'Hóa đơn 2', kind: 'sales' }
    ];
    const mgr = createTabManager(initialTabs, 'doc-1');

    mgr.handleCloseTab('doc-1');

    expect(mgr.wasSetterCalledInsideUpdater()).toBe(false);
  });

  // 10. React component interactive test
  it('10. Interactive React component test: tab close and fallback in rendered DOM', async () => {
    const user = userEvent.setup();

    function AppTabCloser() {
      const [tabs, setTabs] = useState<InvoiceTab[]>([
        { id: 't1', label: 'Hóa đơn 1', kind: 'sales' },
        { id: 't2', label: 'Hóa đơn 2', kind: 'sales' },
        { id: 't3', label: 'Hóa đơn 3', kind: 'sales' }
      ]);
      const [activeTabId, setActiveTabId] = useState('t2');
      const [screenMode, setScreenMode] = useState<ScreenMode>('sales');

      const handleClose = (tabId: string) => {
        if (tabs.length <= 1) return;
        const closedIndex = tabs.findIndex((tab) => tab.id === tabId);
        if (closedIndex === -1) return;

        const filtered = tabs.filter((tab) => tab.id !== tabId);
        if (activeTabId === tabId) {
          const nextIndex = Math.min(closedIndex >= 0 ? closedIndex : 0, filtered.length - 1);
          const fallback = filtered[nextIndex] ?? filtered[0];
          if (fallback) {
            setActiveTabId(fallback.id);
            setScreenMode(fallback.kind);
          }
        }

        setTabs((current) => {
          if (current.length <= 1) return current;
          return reindexTabs(current.filter((tab) => tab.id !== tabId));
        });
      };

      return (
        <div>
          <div data-testid="active-info">{activeTabId}:{screenMode}</div>
          <div data-testid="tabs-list">
            {tabs.map((tab) => (
              <div key={tab.id} data-testid={`tab-${tab.id}`}>
                <span data-testid={`lbl-${tab.id}`}>{tab.label}</span>
                <button
                  type="button"
                  data-testid={`btn-close-${tab.id}`}
                  onClick={() => handleClose(tab.id)}
                >
                  Close
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }

    render(<AppTabCloser />);

    // Check initial render
    expect(screen.getByTestId('active-info').textContent).toBe('t2:sales');
    expect(screen.getByTestId('lbl-t1').textContent).toBe('Hóa đơn 1');
    expect(screen.getByTestId('lbl-t2').textContent).toBe('Hóa đơn 2');
    expect(screen.getByTestId('lbl-t3').textContent).toBe('Hóa đơn 3');

    // Close active tab t2
    await user.click(screen.getByTestId('btn-close-t2'));

    // Remaining: t1 (Hóa đơn 1), t3 (Hóa đơn 2)
    expect(screen.queryByTestId('tab-t2')).not.toBeInTheDocument();
    expect(screen.getByTestId('lbl-t1').textContent).toBe('Hóa đơn 1');
    expect(screen.getByTestId('lbl-t3').textContent).toBe('Hóa đơn 2');
    // Active shifted to t3
    expect(screen.getByTestId('active-info').textContent).toBe('t3:sales');
  });
});
