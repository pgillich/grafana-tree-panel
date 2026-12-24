import { test, expect } from '@grafana/plugin-e2e';

test('should display "No data" in case panel data is empty', async ({
  gotoPanelEditPage,
  readProvisionedDashboard,
}) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  const panelEditPage = await gotoPanelEditPage({ dashboard, id: '2' });
  await expect(panelEditPage.panel.locator).toContainText('No data');
});

test('should display the tree built from the data', async ({ gotoPanelEditPage, readProvisionedDashboard }) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  const panelEditPage = await gotoPanelEditPage({ dashboard, id: '1' });
  const panel = panelEditPage.panel.locator;
  await expect(panel.getByRole('tree')).toBeVisible();
  await expect(panel.getByText('Pods (3)')).toBeVisible();
  await expect(panel.getByText('default (2)')).toBeVisible();
  await expect(panel.getByText('redis-1 (Pending)')).toBeVisible();
});

test('should collapse a tree level on click', async ({ gotoPanelEditPage, readProvisionedDashboard }) => {
  const dashboard = await readProvisionedDashboard({ fileName: 'dashboard.json' });
  const panelEditPage = await gotoPanelEditPage({ dashboard, id: '1' });
  const panel = panelEditPage.panel.locator;
  await panel.getByText('monitoring (1)').click();
  await expect(panel.getByText('grafana (1)')).toBeHidden();
});
