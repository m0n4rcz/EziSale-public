import { readFileSync, writeFileSync } from 'fs';

(async () => {
  const loginRes = await fetch('http://localhost:3002/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin_cs01', pin: '6868' })
  });
  const { token } = await loginRes.json();
  const headers = { 'Authorization': `Bearer ${token}` };

  const [sup, pur, ret] = await Promise.all([
    fetch('http://localhost:3002/api/suppliers', { headers }).then(r => r.json()),
    fetch('http://localhost:3002/api/purchases/documents', { headers }).then(r => r.json()),
    fetch('http://localhost:3002/api/orders/purchase-returns', { headers }).then(r => r.json())
  ]);

  const dsPath = 'src/mocks/pos-core.dataset.json';
  const dataset = JSON.parse(readFileSync(dsPath, 'utf8'));
  dataset.suppliers = sup.items || [];
  dataset.purchaseDocuments = pur.items || [];
  dataset.purchaseReturnOrders = ret.items || [];

  writeFileSync(dsPath, JSON.stringify(dataset, null, 2), 'utf8');
  console.log('Successfully synced dataset:', dataset.suppliers.length, 'suppliers,', dataset.purchaseDocuments.length, 'purchases,', dataset.purchaseReturnOrders.length, 'returns');
})();
